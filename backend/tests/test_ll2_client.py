import asyncio

import httpx
import pytest

from app.services.ll2 import LL2BudgetExhausted, LL2RateLimitError


async def _fetch(client, **params):
    try:
        return await client.get_page("agencies", params)
    finally:
        await client.close()


def test_page_size_is_clamped_to_ll2_maximum(ll2):
    asyncio.run(_fetch(ll2.client(), limit=500))
    assert ll2.requests_to("agencies")[0]["limit"] == "100"


def test_budget_stops_before_sending_and_throttle_is_free(ll2):
    async def go():
        client = ll2.client()
        client.max_requests = 1
        try:
            await client.get_throttle()
            await client.get_page("agencies", {})
            with pytest.raises(LL2BudgetExhausted):
                await client.get_page("pads", {})
        finally:
            await client.close()

    asyncio.run(go())
    assert [r.endpoint for r in ll2.requests] == ["agencies"]


def test_long_rate_limit_fails_fast_reporting_the_real_wait(ll2):
    ll2.quota, ll2.retry_after = 0, 3500
    with pytest.raises(LL2RateLimitError) as raised:
        asyncio.run(_fetch(ll2.client(max_wait_seconds=120)))
    assert raised.value.wait_seconds == 3500
    assert len(ll2.requests) == 1


@pytest.mark.parametrize(
    "failure, retried",
    [(429, True), (503, True), (httpx.ConnectError("refused"), True), (404, False)],
)
def test_retries_transient_failures_only(ll2, failure, retried):
    ll2.fail_next("agencies", failure)
    if retried:
        asyncio.run(_fetch(ll2.client()))
    else:
        with pytest.raises(httpx.HTTPStatusError):
            asyncio.run(_fetch(ll2.client()))
    assert len(ll2.requests) == (2 if retried else 1)
