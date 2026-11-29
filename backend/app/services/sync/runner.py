import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.services.ll2 import LL2Client, LL2RateLimitError
from app.services.sync.crawl import (
    _should_skip_static_resource,
    _touch_sync_run,
    sync_agencies,
    sync_launches,
    sync_pads,
    sync_rockets,
)
from app.services.sync.lock import acquire_sync_lock, release_sync_lock
from app.services.sync.runs import (
    complete_sync_run,
    fail_sync_run,
    get_launch_rate_limit_cooldown_seconds,
    update_sync_run,
)
from app.services.sync.state import set_last_sync

logger = logging.getLogger(__name__)

# Order matters: pads, rockets and launches resolve FKs against rows synced before them.
SYNC_STEPS = (
    ("agencies", sync_agencies),
    ("pads", sync_pads),
    ("rockets", sync_rockets),
    ("launches", sync_launches),
)


async def sync_all(db: Session, run_id: Optional[str] = None) -> dict:
    """Sync every LL2 resource under the DB-level `sync_all` lock, recording progress on `run_id`."""
    logger.info("Starting full sync from Launch Library 2...")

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
    results = {"agencies": 0, "pads": 0, "rockets": 0, "launches": 0}
    skipped_resources = []
    rate_limited_resources = {}
    total = len(SYNC_STEPS)

    def stats() -> dict:
        # Fresh copies each time, so a stored SyncRun.stats never aliases the lists mutated below.
        return {**results, "_skipped": skipped_resources.copy(), "_rate_limited": rate_limited_resources.copy()}

    _touch_sync_run(
        db,
        run_id,
        current_resource="agencies",
        message="Sync started",
        progress_done=0,
        progress_total=total,
        stats=stats(),
    )
    if run_id:
        update_sync_run(db, run_id, status="running", is_active=True)

    try:
        for index, (resource_name, sync_fn) in enumerate(SYNC_STEPS, start=1):
            if _should_skip_static_resource(db, resource_name):
                skipped_resources.append(resource_name)
                _touch_sync_run(
                    db,
                    run_id,
                    current_resource=resource_name,
                    message=f"Skipping {resource_name}: synced recently",
                    progress_done=index,
                    progress_total=total,
                    stats=stats(),
                )
                logger.info(
                    "Skipping %s sync because last sync is within %ss",
                    resource_name,
                    settings.LL2_STATIC_RESOURCES_MIN_INTERVAL,
                )
                continue

            if resource_name == "launches":
                remaining_rate_limit = get_launch_rate_limit_cooldown_seconds(db, exclude_run_id=run_id)
                if remaining_rate_limit:
                    skipped_resources.append("launches:rate_limit_cooldown")
                    rate_limited_resources["launches"] = remaining_rate_limit
                    _touch_sync_run(
                        db,
                        run_id,
                        current_resource=resource_name,
                        message=(f"Skipping launches: LL2 cooldown active ({remaining_rate_limit}s remaining)"),
                        progress_done=index,
                        progress_total=total,
                        stats=stats(),
                    )
                    logger.info(
                        "Skipping launches sync due recent LL2 cooldown (%ss remaining)",
                        remaining_rate_limit,
                    )
                    continue

            _touch_sync_run(
                db,
                run_id,
                current_resource=resource_name,
                message=f"Syncing {resource_name} ({index}/{total})",
                progress_done=index - 1,
                progress_total=total,
                stats=stats(),
            )

            try:
                results[resource_name] = await sync_fn(client, db, run_id=run_id)
            except LL2RateLimitError as rate_limit_error:
                if not settings.LL2_ALLOW_PARTIAL_SYNC_ON_RATE_LIMIT:
                    raise

                skipped_resources.append(f"{resource_name}:rate_limited")
                # The real LL2 wait, not max_wait_seconds: that cap only decided to fail fast.
                rate_limited_resources[resource_name] = int(max(1, round(rate_limit_error.wait_seconds)))
                logger.warning(
                    "Skipping %s due LL2 rate limit window %.1fs (max allowed %ss)",
                    resource_name,
                    rate_limit_error.wait_seconds,
                    rate_limit_error.max_wait_seconds,
                )

                if resource_name == "launches":
                    # A short baseline keeps the next run from requesting a huge delta while throttled.
                    fallback = datetime.now(timezone.utc) - timedelta(hours=1)
                    set_last_sync(db, "launches", fallback)

                _touch_sync_run(
                    db,
                    run_id,
                    current_resource=resource_name,
                    message=(
                        f"Skipped {resource_name}: LL2 rate-limited ({rate_limit_error.wait_seconds:.0f}s window)"
                    ),
                    progress_done=index,
                    progress_total=total,
                    stats=stats(),
                )
                continue

            _touch_sync_run(
                db,
                run_id,
                current_resource=resource_name,
                message=f"Finished {resource_name} ({index}/{total})",
                progress_done=index,
                progress_total=total,
                stats=stats(),
            )

        logger.info("Full sync complete")
        if run_id:
            had_rate_limit_skip = bool(rate_limited_resources)
            completion_status = "partial" if had_rate_limit_skip else "success"
            if had_rate_limit_skip:
                completion_message = "Sync completed with rate-limit skips"
            elif skipped_resources:
                completion_message = "Sync completed with skips"
            else:
                completion_message = "Sync completed successfully"
            complete_sync_run(
                db,
                run_id,
                status=completion_status,
                message=completion_message,
                stats=stats(),
            )

        return results

    except Exception as e:
        logger.error("Sync failed: %s", e)
        if run_id:
            fail_sync_run(db, run_id, f"{type(e).__name__}: {e}")
        raise

    finally:
        release_sync_lock(db, "sync_all", owner)
        await client.close()
