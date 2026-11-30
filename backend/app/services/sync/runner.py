import logging
import math
import os
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Agency, Pad, Rocket
from app.services.ll2 import LL2BudgetExhausted, LL2Client, LL2RateLimitError
from app.services.sync.crawl import (
    _should_skip_static_resource,
    _touch_sync_run,
    sync_agencies,
    sync_launches,
    sync_pads,
    sync_rockets,
)
from app.services.sync.lock import acquire_sync_lock, release_sync_lock
from app.services.sync.runs import complete_sync_run, fail_sync_run, update_sync_run

logger = logging.getLogger(__name__)

# Launches first: they are what changes, and each run upserts the pads, rocket
# configs and agencies they reference. Agencies precede rockets, whose
# manufacturers resolve against them.
SYNC_STEPS = (
    ("launches", sync_launches),
    ("agencies", sync_agencies),
    ("pads", sync_pads),
    ("rockets", sync_rockets),
)

STATIC_MODELS = {"agencies": Agency, "pads": Pad, "rockets": Rocket}

# Requests left unspent so the app is never the reason the quota hits zero.
QUOTA_RESERVE = 1


async def _request_budget(client: LL2Client) -> tuple[Optional[int], int]:
    """
    Requests this run may spend, and seconds until LL2 frees more. The throttle
    endpoint does not count against the quota. (None, 0) when it cannot be read,
    in which case the run relies on LL2's own 429s.
    """
    try:
        throttle = await client.get_throttle()
    except Exception as error:
        logger.warning("Could not read the LL2 throttle, syncing without a local budget: %s", error)
        return None, 0

    limit = int(throttle.get("your_request_limit") or 0)
    used = int(throttle.get("current_use") or 0)
    wait = int(throttle.get("next_use_secs") or 0)
    return max(0, limit - used - QUOTA_RESERVE), wait


def _estimated_pages(db: Session, resource: str) -> int:
    """A full static read costs one request per page of what is stored, plus one for growth."""
    rows = db.query(STATIC_MODELS[resource]).count()
    return math.ceil((rows + 1) / settings.LL2_SYNC_PAGE_LIMIT)


async def sync_all(db: Session, run_id: Optional[str] = None) -> dict:
    """Sync LL2 under the DB-level `sync_all` lock, recording progress on `run_id`."""
    logger.info("Starting sync from Launch Library 2...")

    owner = f"sync_all:pid:{os.getpid()}"
    if not acquire_sync_lock(db, "sync_all", owner):
        logger.warning("Another sync is currently running. Aborting this run.")
        if run_id:
            update_sync_run(
                db,
                run_id,
                status="blocked",
                is_active=False,
                message="Sync blocked: another sync already holds the lock",
                error="sync_lock_conflict",
                finished_at=datetime.now(timezone.utc),
            )
        return {"error": "locked"}

    client = LL2Client()
    results = {name: 0 for name, _ in SYNC_STEPS}
    skipped: list[str] = []
    rate_limited: dict[str, int] = {}
    total = len(SYNC_STEPS)

    def stats() -> dict:
        # Fresh copies, so a stored SyncRun.stats never aliases the lists mutated below.
        return {**results, "_skipped": skipped.copy(), "_rate_limited": rate_limited.copy()}

    def progress(resource: str, message: str, done: int) -> None:
        _touch_sync_run(
            db,
            run_id,
            current_resource=resource,
            message=message,
            progress_done=done,
            progress_total=total,
            stats=stats(),
        )

    progress(SYNC_STEPS[0][0], "Sync started", 0)
    if run_id:
        update_sync_run(db, run_id, status="running", is_active=True)

    try:
        budget, wait = await _request_budget(client)
        if budget is not None:
            logger.info("LL2 request budget for this run: %s", budget)
            client.max_requests = budget

        for index, (name, sync_fn) in enumerate(SYNC_STEPS, start=1):
            if budget == 0:
                if wait:
                    rate_limited[name] = wait
                else:
                    skipped.append(f"{name}:budget")
                progress(name, "LL2 quota spent; the next sync continues from here", index)
                break

            if name in STATIC_MODELS:
                if _should_skip_static_resource(db, name):
                    skipped.append(name)
                    progress(name, f"Skipping {name}: refreshed recently", index)
                    continue
                remaining = None if budget is None else budget - client.requests_made
                if remaining is not None and remaining < _estimated_pages(db, name):
                    skipped.append(f"{name}:budget")
                    progress(name, f"Skipping {name}: not enough LL2 quota left for a full read", index)
                    continue

            progress(name, f"Syncing {name} ({index}/{total})", index - 1)
            try:
                results[name] = await sync_fn(client, db, run_id=run_id)
            except LL2RateLimitError as error:
                if not settings.LL2_ALLOW_PARTIAL_SYNC_ON_RATE_LIMIT:
                    raise
                # The real LL2 wait, not max_wait_seconds, which only decided to fail fast.
                rate_limited[name] = int(max(1, round(error.wait_seconds)))
                logger.warning("LL2 rate limited %s for %.0fs; stopping this run", name, error.wait_seconds)
                progress(name, f"Stopped at {name}: LL2 rate-limited ({error.wait_seconds:.0f}s)", index)
                break
            except LL2BudgetExhausted:
                skipped.append(f"{name}:budget")
                logger.info("Request budget spent during %s; the next sync resumes from its bookmark", name)
                progress(name, f"Stopped at {name}: LL2 quota spent; the next sync continues from here", index)
                break

            progress(name, f"Finished {name} ({index}/{total})", index)

        out_of_quota = bool(rate_limited) or any(entry.endswith(":budget") for entry in skipped)
        logger.info("Sync complete (rate_limited=%s, skipped=%s)", rate_limited, skipped)
        if run_id:
            complete_sync_run(
                db,
                run_id,
                status="partial" if out_of_quota else "success",
                message=(
                    "Sync stopped at the LL2 quota; the next sync continues"
                    if out_of_quota
                    else ("Sync completed with skips" if skipped else "Sync completed successfully")
                ),
                stats=stats(),
            )
        return results

    except Exception as error:
        logger.error("Sync failed: %s", error)
        if run_id:
            fail_sync_run(db, run_id, f"{type(error).__name__}: {error}")
        raise

    finally:
        release_sync_lock(db, "sync_all", owner)
        await client.close()
