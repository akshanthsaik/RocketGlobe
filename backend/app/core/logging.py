import logging

from app.core.config import settings

LOG_FORMAT = "%(asctime)s - %(name)s - %(levelname)s - %(message)s"


def configure_logging() -> None:
    logging.basicConfig(level=logging.INFO, format=LOG_FORMAT)


def log_effective_config(logger: logging.Logger) -> None:
    """Log the LL2 settings actually in effect; env vars override .env and code defaults."""
    ll2 = {
        name.removeprefix("LL2_").lower(): value
        for name, value in settings.model_dump().items()
        if name.startswith("LL2_") and name != "LL2_API_KEY"
    }
    logger.info("LL2 config: %s", ll2)
