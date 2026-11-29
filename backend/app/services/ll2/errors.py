class LL2RateLimitError(Exception):
    """LL2 asked for a wait longer than the client's max_wait_seconds, so the request was abandoned."""

    def __init__(self, wait_seconds: float, max_wait_seconds: int, url: str):
        self.wait_seconds = wait_seconds
        self.max_wait_seconds = max_wait_seconds
        self.url = url
        super().__init__(
            f"LL2 rate limit window too long ({wait_seconds:.1f}s) for {url}; max allowed wait is {max_wait_seconds}s"
        )
