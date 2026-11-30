"""A scripted stand-in for LL2 behind httpx.MockTransport.

Tests queue the pages LL2 would return and assert on the requests the sync
made. It does not reimplement LL2's filtering; it only adds the two things
the sync must react to: `next` links and a quota answered with 429s.
"""

from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass, field
from typing import Any, Optional

import httpx

from app.services.ll2 import LL2Client

BASE_URL = "https://ll2.test/2.3.0"


@dataclass
class Request:
    endpoint: str
    params: dict[str, str]


@dataclass
class FakeLL2:
    quota: int = 15
    used: int = 0
    retry_after: int = 3600
    throttle_status: int = 200
    requests: list[Request] = field(default_factory=list)
    _pages: dict[str, deque] = field(default_factory=lambda: defaultdict(deque))
    _served: dict[str, int] = field(default_factory=lambda: defaultdict(int))

    def queue(self, endpoint: str, results: list[dict], more: Optional[bool] = None) -> None:
        """Queue one page. `more` sets whether it carries a `next` link
        (default: whether another page is queued after it)."""
        self._pages[endpoint].append((results, more))

    def fail_next(self, endpoint: str, outcome: Any) -> None:
        """Answer the next request with a status code, or raise an exception."""
        self._pages[endpoint].appendleft(outcome)

    def requests_to(self, endpoint: str) -> list[dict[str, str]]:
        return [r.params for r in self.requests if r.endpoint == endpoint]

    def client(self, **overrides: Any) -> LL2Client:
        options = {"base_url": BASE_URL, "min_request_interval": 0, "base_backoff": 0, "max_backoff": 0, **overrides}
        client = LL2Client(**options)
        client.client = httpx.AsyncClient(transport=httpx.MockTransport(self._handle), headers=client.client.headers)
        return client

    def _handle(self, request: httpx.Request) -> httpx.Response:
        endpoint = request.url.path.rstrip("/").rsplit("/", 1)[-1]
        if endpoint == "api-throttle":
            spent = self.used >= self.quota
            return httpx.Response(
                self.throttle_status,
                json={
                    "your_request_limit": self.quota,
                    "current_use": self.used,
                    "next_use_secs": self.retry_after if spent else 0,
                },
            )

        self.requests.append(Request(endpoint, dict(request.url.params)))
        pages = self._pages[endpoint]

        if pages and not isinstance(pages[0], tuple):
            outcome = pages.popleft()
            if isinstance(outcome, Exception):
                raise outcome
            return httpx.Response(outcome, json={})

        if self.used >= self.quota:
            return httpx.Response(429, headers={"Retry-After": str(self.retry_after)}, json={})
        self.used += 1

        results, more = pages.popleft() if pages else ([], False)
        has_next = bool(pages) if more is None else more
        self._served[endpoint] += len(results)
        queued = sum(len(page[0]) for page in pages if isinstance(page, tuple))
        return httpx.Response(
            200,
            json={
                "count": self._served[endpoint] + queued,
                "next": f"{BASE_URL}/{endpoint}/?offset=next" if has_next else None,
                "results": results,
            },
        )
