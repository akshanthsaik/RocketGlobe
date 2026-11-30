import asyncio
import email.utils
import logging
import random
import re
import time
from typing import Any, Dict, Optional

import httpx

from app.core.config import settings

from .errors import LL2BudgetExhausted, LL2RateLimitError

logger = logging.getLogger(__name__)

# LL2 silently caps larger page sizes, so asking for more only hides the real size.
MAX_PAGE_SIZE = 100


def _headers() -> Dict[str, str]:
    headers = {"User-Agent": "RocketGlobe desktop app (launch tracker)"}
    if settings.LL2_API_KEY:
        headers["Authorization"] = f"Token {settings.LL2_API_KEY}"
    return headers


class LL2Client:
    """Launch Library 2 API client with request spacing, retry and backoff."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        min_request_interval: Optional[float] = None,
        base_backoff: Optional[float] = None,
        max_backoff: Optional[float] = None,
        jitter_factor: float = 0.1,
        max_retries: Optional[int] = None,
        max_wait_seconds: Optional[int] = None,
        max_request_duration: Optional[int] = None,
    ):
        raw_base_url = (base_url or settings.LL2_BASE_URL).rstrip("/")
        if raw_base_url.endswith("/2.3.0"):
            self.base_url = raw_base_url
        else:
            self.base_url = f"{raw_base_url}/2.3.0"
        self.client = httpx.AsyncClient(timeout=30.0, follow_redirects=True, headers=_headers())
        self._last_request_time = 0.0
        self._min_request_interval = (
            min_request_interval if min_request_interval is not None else settings.LL2_MIN_REQUEST_INTERVAL
        )
        self._base_min_request_interval = self._min_request_interval
        self.base_backoff = base_backoff if base_backoff is not None else settings.LL2_BASE_BACKOFF
        self.max_backoff = max_backoff if max_backoff is not None else settings.LL2_MAX_BACKOFF
        self.jitter_factor = jitter_factor
        self.max_retries = max_retries if max_retries is not None else settings.LL2_MAX_RETRIES
        self.max_wait_seconds = max_wait_seconds if max_wait_seconds is not None else settings.LL2_MAX_WAIT_SECONDS
        self.max_request_duration = (
            max_request_duration if max_request_duration is not None else settings.LL2_MAX_REQUEST_DURATION
        )
        # Requests this client may still send, retries included; None means unlimited.
        self.max_requests: Optional[int] = None
        self.requests_made = 0

    @property
    def min_request_interval(self) -> float:
        """Current spacing between requests; widens on 429s and decays back on success."""
        return self._min_request_interval

    @min_request_interval.setter
    def min_request_interval(self, value: float) -> None:
        self._min_request_interval = value

    @property
    def base_min_request_interval(self) -> float:
        """Floor that `min_request_interval` decays back down to after a rate limit."""
        return self._base_min_request_interval

    @base_min_request_interval.setter
    def base_min_request_interval(self, value: float) -> None:
        self._base_min_request_interval = value

    async def _rate_limit(self):
        current_time = asyncio.get_running_loop().time()
        time_since_last = current_time - self._last_request_time

        if time_since_last < self._min_request_interval:
            await asyncio.sleep(self._min_request_interval - time_since_last)

        self._last_request_time = asyncio.get_running_loop().time()

    def _backoff(self, attempt: int) -> float:
        return min(self.base_backoff * (2**attempt), self.max_backoff)

    def _rate_limit_wait(self, response: httpx.Response, attempt: int) -> float:
        """Seconds a 429 asks us to wait: Retry-After, then *RateLimit-Reset, then LL2's body text, then backoff."""
        wait_time = None

        ra = response.headers.get("Retry-After")
        if ra:
            try:
                wait_time = float(ra)
            except ValueError:
                try:
                    parsed = email.utils.parsedate_to_datetime(ra)
                    wait_time = max(0, (parsed.timestamp() - time.time()))
                except Exception:
                    wait_time = None

        if wait_time is None:
            rr = response.headers.get("X-RateLimit-Reset") or response.headers.get("RateLimit-Reset")
            if rr:
                try:
                    reset = float(rr)
                    wait_time = max(0, reset - time.time())
                except Exception:
                    wait_time = None

        if wait_time is None:
            try:
                text = response.text or ""
                m = re.search(r"Expected available in\s*(\d+)\s*seconds", text)
                if m:
                    wait_time = float(m.group(1))
            except Exception:
                wait_time = None

        if wait_time is None:
            wait_time = self._backoff(attempt)
        return wait_time

    async def _sleep_before_retry(
        self,
        url: str,
        request_started: float,
        wait_time: float,
        reason: str,
        widen_interval: bool = False,
    ) -> None:
        """Sleep `wait_time` plus jitter, clipped to what is left of max_request_duration."""
        jitter = random.uniform(0, self.jitter_factor * wait_time)
        total_sleep = wait_time + jitter

        if widen_interval:
            self._min_request_interval = max(self._min_request_interval, min(total_sleep, 30.0))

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

    async def _request(
        self,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
        retries: Optional[int] = None,
    ) -> Dict[str, Any]:
        """GET `endpoint`, retrying 429s, 5xx and network errors within the retry and duration budgets.

        A 429 asking for longer than `max_wait_seconds` fails fast with LL2RateLimitError.
        """
        if not endpoint.endswith("/"):
            endpoint = endpoint + "/"

        url = f"{self.base_url}/{endpoint}"
        retries = retries or self.max_retries
        request_started = asyncio.get_running_loop().time()

        for attempt in range(retries):
            if self.max_requests is not None and self.requests_made >= self.max_requests:
                raise LL2BudgetExhausted(f"Request budget of {self.max_requests} spent before {url}")
            await self._rate_limit()
            self.requests_made += 1

            try:
                logger.info("Requesting: %s (attempt %s/%s)", url, attempt + 1, retries)
                response = await self.client.get(url, params=params)
                response.raise_for_status()

                self._min_request_interval = max(
                    self._base_min_request_interval,
                    self._min_request_interval * 0.8,
                )
                return response.json()

            except httpx.HTTPStatusError as e:
                status = e.response.status_code
                logger.error("HTTP %s: %s", status, url)
                logger.debug("Response headers: %s", e.response.headers)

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

            except Exception as e:
                logger.error("Unexpected error: %s: %s", type(e).__name__, e)
                raise

        elapsed = asyncio.get_running_loop().time() - request_started
        raise Exception(f"Failed after {retries} retries for {url} ({elapsed:.1f}s elapsed)")

    async def _list(self, endpoint: str, limit: int, offset: int, params: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        """One page of `endpoint`; keys in `params` (filters, or limit/offset themselves) override the defaults."""
        query = {"limit": limit, "offset": offset}
        if params:
            query.update(params)
        query["limit"] = min(int(query["limit"]), MAX_PAGE_SIZE)
        return await self._request(endpoint, params=query)

    async def get_throttle(self) -> Dict[str, Any]:
        """Remaining quota. LL2 does not count this call against it, so it skips
        request spacing and retries."""
        response = await self.client.get(f"{self.base_url}/api-throttle/")
        response.raise_for_status()
        return response.json()

    async def get_agencies(
        self, limit: int = 1000, offset: int = 0, params: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        return await self._list("agencies", limit, offset, params)

    async def get_pads(
        self, limit: int = 1000, offset: int = 0, params: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        return await self._list("pads", limit, offset, params)

    async def get_rockets(
        self, limit: int = 1000, offset: int = 0, params: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        return await self._list("launcher_configurations", limit, offset, params)

    async def get_launches(
        self, limit: int = 10000, offset: int = 0, params: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        return await self._list("launches", limit, offset, params)

    async def close(self):
        await self.client.aclose()
