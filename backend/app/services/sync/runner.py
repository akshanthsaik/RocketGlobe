import logging
import math
import os
from typing import Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.services.ll2 import LL2BudgetExhausted, LL2Client, LL2RateLimitError
from app.services.sync.crawl import crawl
from app.services.sync.resources import AGENCIES, LAUNCHES, PADS, ROCKETS
from app.services.sync.runs import finish_sync_run, update_sync_run
from app.services.sync.state import acquire_sync_lock, is_fresh, release_sync_lock

logger = logging.getLogger(__name__)

# Launches first: they are what changes, and each run upserts the pads, rocket
# configs and agencies they reference. Agencies precede rockets, whose
# manufacturers resolve against them.
SYNC_STEPS = (LAUNCHES, AGENCIES, PADS, ROCKETS)
STATIC_RESOURCES = tuple(spec.name for spec in SYNC_STEPS if spec is not LAUNCHES)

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


async def sync_all(db: Session, run_id: str) -> dict:
    """Sync LL2 under the DB-level sync lock, recording progress on `run_id`.

    An unexpected error propagates; the worker records it on the run."""
    logger.info("Starting sync from Launch Library 2...")

    owner = f"sync_all:pid:{os.getpid()}"
    if not acquire_sync_lock(db, owner):
        logger.warning("Another sync is currently running. Aborting this run.")
        finish_sync_run(
            db, run_id, "blocked", "Sync blocked: another sync already holds the lock", error="sync_lock_conflict"
        )
        return {"error": "locked"}

    client = LL2Client()
    results = {spec.name: 0 for spec in SYNC_STEPS}
    skipped: list[str] = []
    rate_limited: dict[str, int] = {}
    total = len(SYNC_STEPS)

    def stats() -> dict:
        # Fresh copies, so a stored SyncRun.stats never aliases the lists mutated below.
        return {**results, "_skipped": skipped.copy(), "_rate_limited": rate_limited.copy()}

    def progress(resource: str, message: str, done: int, **extra) -> None:
        update_sync_run(
            db,
            run_id,
            current_resource=resource,
            message=message,
            progress_done=done,
            progress_total=total,
            stats=stats(),
            **extra,
        )

    progress(SYNC_STEPS[0].name, "Sync started", 0, status="running")

    try:
        budget, wait = await _request_budget(client)
        if budget is not None:
            logger.info("LL2 request budget for this run: %s", budget)
            client.max_requests = budget

        for index, spec in enumerate(SYNC_STEPS, start=1):
            name = spec.name
            if budget == 0:
                if wait:
                    rate_limited[name] = wait
                else:
                    skipped.append(f"{name}:budget")
                progress(name, "LL2 quota spent; the next sync continues from here", index)
                break

            if name in STATIC_RESOURCES:
                if is_fresh(db, name):
                    skipped.append(name)
                    progress(name, f"Skipping {name}: refreshed recently", index)
                    continue
                # A full read costs one request per page of what is stored, plus one for growth.
                pages = math.ceil((db.query(spec.model).count() + 1) / settings.LL2_SYNC_PAGE_LIMIT)
                if budget is not None and budget - client.requests_made < pages:
                    skipped.append(f"{name}:budget")
                    progress(name, f"Skipping {name}: not enough LL2 quota left for a full read", index)
                    continue

            progress(name, f"Syncing {name} ({index}/{total})", index - 1)
            try:
                results[name] = await crawl(spec, client, db, run_id=run_id)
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
        if out_of_quota:
            message = "Sync stopped at the LL2 quota; the next sync continues"
        else:
            message = "Sync completed with skips" if skipped else "Sync completed successfully"
        finish_sync_run(db, run_id, "partial" if out_of_quota else "success", message, stats=stats())
        return results

    finally:
        release_sync_lock(db, owner)
        await client.close()
