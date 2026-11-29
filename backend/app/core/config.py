from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # extra="ignore": the cwd-relative .env or inherited env can carry the frontend's VITE_* vars.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "sqlite:///./rocketglobe.db"
    LL2_BASE_URL: str = "https://ll.thespacedevs.com/2.3.0"
    # Optional Patreon-tier key; raises the anonymous 15 requests/hour limit.
    LL2_API_KEY: str = ""
    # LL2 serves at most 100 rows per page; the client clamps anything larger.
    LL2_SYNC_PAGE_LIMIT: int = 100
    LL2_MIN_REQUEST_INTERVAL: float = 2.0
    LL2_BASE_BACKOFF: float = 1.0
    LL2_MAX_BACKOFF: float = 60.0
    LL2_MAX_RETRIES: int = 8
    LL2_MAX_WAIT_SECONDS: int = 120
    LL2_MAX_REQUEST_DURATION: int = 300
    LL2_LAUNCHES_MIN_REQUEST_INTERVAL: float = 2.5
    LL2_LAUNCHES_MAX_RETRIES: int = 20
    LL2_LAUNCHES_MAX_WAIT_SECONDS: int = 300
    LL2_LAUNCHES_MAX_REQUEST_DURATION: int = 1800
    # Agencies, pads and rocket configs have no incremental filter, so a refresh
    # re-reads them in full (~13 requests); launches carry what changes in between.
    LL2_STATIC_RESOURCES_MIN_INTERVAL: int = 604800
    LL2_EXISTING_DATA_LOOKBACK_HOURS: int = 24
    # Bounds a live launches crawl by NET: the full collection is ~82 pages against an
    # anonymous quota of ~15 requests/hour, and the globe only renders recent/upcoming launches.
    LL2_LAUNCHES_SYNC_WINDOW_DAYS: int = 90
    LL2_ALLOW_PARTIAL_SYNC_ON_RATE_LIMIT: bool = True
    SQL_ECHO: bool = False
    API_HOST: str = "127.0.0.1"
    API_PORT: int = 8000
    ADMIN_TOKEN: str = ""
    SYNC_SUBPROCESS_INHERIT_STDERR: bool = False


settings = Settings()
