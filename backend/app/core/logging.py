import logging

from app.core.config import settings

LOG_FORMAT = "%(asctime)s - %(name)s - %(levelname)s - %(message)s"


def configure_logging() -> None:
    logging.basicConfig(level=logging.INFO, format=LOG_FORMAT)


def log_effective_config(logger: logging.Logger) -> None:
    """Log the LL2 settings actually in effect; env vars override .env and code defaults."""
    logger.info(
        "LL2 config: page_limit=%s min_interval=%ss retries=%s max_wait=%ss max_duration=%ss launches_min_interval=%ss launches_retries=%s launches_max_wait=%ss launches_max_duration=%ss static_min_interval=%ss lookback_hours=%s launches_window_days=%s partial_on_rate_limit=%s",
        settings.LL2_SYNC_PAGE_LIMIT,
        settings.LL2_MIN_REQUEST_INTERVAL,
        settings.LL2_MAX_RETRIES,
        settings.LL2_MAX_WAIT_SECONDS,
        settings.LL2_MAX_REQUEST_DURATION,
        settings.LL2_LAUNCHES_MIN_REQUEST_INTERVAL,
        settings.LL2_LAUNCHES_MAX_RETRIES,
        settings.LL2_LAUNCHES_MAX_WAIT_SECONDS,
        settings.LL2_LAUNCHES_MAX_REQUEST_DURATION,
        settings.LL2_STATIC_RESOURCES_MIN_INTERVAL,
        settings.LL2_EXISTING_DATA_LOOKBACK_HOURS,
        settings.LL2_LAUNCHES_SYNC_WINDOW_DAYS,
        settings.LL2_ALLOW_PARTIAL_SYNC_ON_RATE_LIMIT,
    )
