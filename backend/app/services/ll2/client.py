import asyncio
import email.utils
import logging
import random
import re
import time
from typing import Any, Optional

import httpx

from app.core.config import settings

from .errors import LL2BudgetExhausted, LL2RateLimitError

logger = logging.getLogger(__name__)

# LL2 silently caps larger page sizes, so asking for more only hides the real size.
MAX_PAGE_SIZE = 100
JITTER_FACTOR = 0.1


def _headers() -> dict[str, str]:
    headers = {"User-Agent": "RocketGlobe desktop app (launch tracker)"}
    if settings.LL2_API_KEY:
        headers["Authorization"] = f"Token {settings.LL2_API_KEY}"
    return headers


class LL2Client:
    """Launch Library 2 API client with request spacing, retry and backoff."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        max_retries: Optional[int] = None,
        max_wait_seconds: Optional[int] = None,
        max_request_duration: Optional[int] = None,
    ):
        base_url = (base_url or settings.LL2_BASE_URL).rstrip("/")
        self.base_url = base_url if base_url.endswith("/2.3.0") else f"{base_url}/2.3.0"
        self.client = httpx.AsyncClient(timeout=30.0, follow_redirects=True, headers=_headers())
        self._last_request_time = 0.0
        # Current spacing between requests; widens on 429s and decays back to the base on success.
        self.min_request_interval = settings.LL2_MIN_REQUEST_INTERVAL
        self.base_min_request_interval = self.min_request_interval
        self.base_backoff = settings.LL2_BASE_BACKOFF
        self.max_backoff = settings.LL2_MAX_BACKOFF
        self.max_retries = settings.LL2_MAX_RETRIES if max_retries is None else max_retries
        self.max_wait_seconds = settings.LL2_MAX_WAIT_SECONDS if max_wait_seconds is None else max_wait_seconds
        self.max_request_duration = (
            settings.LL2_MAX_REQUEST_DURATION if max_request_duration is None else max_request_duration
        )
        # Requests this client may still send, retries included; None means unlimited.
        self.max_requests: Optional[int] = None
        self.requests_made = 0

    async def _space_requests(self) -> None:
        loop = asyncio.get_running_loop()
        time_since_last = loop.time() - self._last_request_time
        if time_since_last < self.min_request_interval:
            await asyncio.sleep(self.min_request_interval - time_since_last)
        self._last_request_time = loop.time()

    def _backoff(self, attempt: int) -> float:
        return min(self.base_backoff * (2**attempt), self.max_backoff)

    def _rate_limit_wait(self, response: httpx.Response, attempt: int) -> float:
        """Seconds a 429 asks us to wait: Retry-After, then *RateLimit-Reset, then LL2's body text, then backoff."""
        retry_after = response.headers.get("Retry-After")
        if retry_after:
            try:
                return float(retry_after)
            except ValueError:
                try:
                    return max(0.0, email.utils.parsedate_to_datetime(retry_after).timestamp() - time.time())
                except (TypeError, ValueError):
                    pass

        reset = response.headers.get("X-RateLimit-Reset") or response.headers.get("RateLimit-Reset")
        if reset:
            try:
                return max(0.0, float(reset) - time.time())
            except ValueError:
                pass

        match = re.search(r"Expected available in\s*(\d+)\s*seconds", response.text or "")
        return float(match.group(1)) if match else self._backoff(attempt)

    async def _sleep_before_retry(
        self, url: str, request_started: float, wait_time: float, reason: str, widen_interval: bool = False
    ) -> None:
        """Sleep `wait_time` plus jitter, clipped to what is left of max_request_duration."""
        jitter = random.uniform(0, JITTER_FACTOR * wait_time)
        total_sleep = wait_time + jitter
        if widen_interval:
            self.min_request_interval = max(self.min_request_interval, min(total_sleep, 30.0))

        elapsed = asyncio.get_running_loop().time() - request_started
        remaining = self.max_request_duration - elapsed
        if remaining <= 0:
            raise TimeoutError(f"Retry budget exceeded for {url} after {elapsed:.1f}s")
        effective_sleep = min(total_sleep, remaining)
        logger.warning(
            "%s. Sleeping %.1fs (wait %.1fs + jitter %.2fs, remaining budget %.1fs)",
            reason,
            effective_sleep,
            wait_time,
            jitter,
            remaining,
        )
        await asyncio.sleep(effective_sleep)

    async def get_page(self, endpoint: str, params: dict[str, Any]) -> dict[str, Any]:
        """GET one page of `endpoint`, retrying 429s, 5xx and network errors within the retry and duration budgets.

        A 429 asking for longer than `max_wait_seconds` fails fast with LL2RateLimitError.
        """
        url = f"{self.base_url}/{endpoint}/"
        params = {**params, "limit": min(int(params.get("limit", MAX_PAGE_SIZE)), MAX_PAGE_SIZE)}
        retries = self.max_retries
        request_started = asyncio.get_running_loop().time()

        for attempt in range(retries):
            if self.max_requests is not None and self.requests_made >= self.max_requests:
                raise LL2BudgetExhausted(f"Request budget of {self.max_requests} spent before {url}")
            await self._space_requests()
            self.requests_made += 1

            try:
                logger.info("Requesting: %s (attempt %s/%s)", url, attempt + 1, retries)
                response = await self.client.get(url, params=params)
                response.raise_for_status()
                self.min_request_interval = max(self.base_min_request_interval, self.min_request_interval * 0.8)
                return response.json()

            except httpx.HTTPStatusError as e:
                status = e.response.status_code
                logger.error("HTTP %s: %s", status, url)

                if status == 429:
                    wait_time = self._rate_limit_wait(e.response, attempt)
                    if wait_time > self.max_wait_seconds:
                        logger.warning(
                            "Rate limited for %.1fs which exceeds max wait %ss; aborting request",
                            wait_time,
                            self.max_wait_seconds,
                        )
                        raise LL2RateLimitError(wait_time, self.max_wait_seconds, url)
                    await self._sleep_before_retry(
                        url, request_started, wait_time, "Rate limited (429)", widen_interval=True
                    )
                    continue

                if 500 <= status < 600 and attempt < retries - 1:
                    await self._sleep_before_retry(
                        url, request_started, self._backoff(attempt), f"Server error {status}"
                    )
                    continue
                raise

            except httpx.RequestError as e:
                logger.error("Request error: %s: %s", type(e).__name__, e)
                if attempt < retries - 1:
                    await self._sleep_before_retry(url, request_started, self._backoff(attempt), "Network error")
                    continue
                raise

        elapsed = asyncio.get_running_loop().time() - request_started
        raise Exception(f"Failed after {retries} retries for {url} ({elapsed:.1f}s elapsed)")

    async def get_throttle(self) -> dict[str, Any]:
        """Remaining quota. LL2 does not count this call against it, so it skips
        request spacing and retries."""
        response = await self.client.get(f"{self.base_url}/api-throttle/")
        response.raise_for_status()
        return response.json()

    async def close(self) -> None:
        await self.client.aclose()
