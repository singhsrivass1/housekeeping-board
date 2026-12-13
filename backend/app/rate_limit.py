"""A small in-memory rate limit for guest requests: at most LIMIT per client IP per minute.

It lives in this process's memory, so it resets on restart; fine for one small instance.
"""

import threading
import time

from fastapi import HTTPException, Request

LIMIT = 10
WINDOW_SECONDS = 60

recent_requests: dict[str, list[float]] = {}  # client IP -> times of its requests in the last minute
_lock = threading.Lock()  # requests are handled on several threads at once


def client_ip(request: Request) -> str:
    # Render sits behind a proxy, so the client's address is the first entry of X-Forwarded-For.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def limit_guest_requests(request: Request) -> None:
    """FastAPI dependency: refuse a client's request once it has made LIMIT in the last minute."""
    ip = client_ip(request)
    now = time.monotonic()
    with _lock:
        recent = [t for t in recent_requests.get(ip, []) if now - t < WINDOW_SECONDS]
        if len(recent) >= LIMIT:
            recent_requests[ip] = recent
            raise HTTPException(
                status_code=429,
                detail="Too many requests, try again in a minute.",
                headers={"Retry-After": str(WINDOW_SECONDS)},
            )
        recent.append(now)
        recent_requests[ip] = recent
