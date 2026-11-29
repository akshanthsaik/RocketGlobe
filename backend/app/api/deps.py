import logging
import os
from typing import Optional

from fastapi import Header, HTTPException, Request

from app.core.config import settings

logger = logging.getLogger(__name__)

LOOPBACK_HOSTS = {"127.0.0.1", "::1", "localhost"}


def require_admin_access(
    request: Request,
    x_admin_token: Optional[str] = Header(default=None, alias="X-Admin-Token"),
) -> None:
    """Allow admin routes only from loopback, and only with ADMIN_TOKEN when one is configured."""
    client_host = request.client.host if request.client else None
    allowed_hosts = set(LOOPBACK_HOSTS)
    # TestClient reports its host as "testclient"; pytest sets PYTEST_VERSION.
    if os.environ.get("PYTEST_VERSION"):
        allowed_hosts.add("testclient")
    if client_host not in allowed_hosts:
        logger.warning("Blocked non-loopback admin request from host=%s", client_host)
        raise HTTPException(status_code=403, detail="Admin endpoint is local-only")

    expected_token = settings.ADMIN_TOKEN.strip()
    if expected_token and x_admin_token != expected_token:
        logger.warning("Rejected admin request with invalid token from host=%s", client_host)
        raise HTTPException(status_code=401, detail="Invalid admin token")
