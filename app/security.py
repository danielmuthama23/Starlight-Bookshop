"""Passwords, sign-in cookies, roles and rate limits."""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from .config import settings
from .db import User, get_db

COOKIE = "starlight_session"
LIFETIME = timedelta(days=7)
_hasher = PasswordHasher()
_DUMMY_HASH = _hasher.hash("a password nobody uses")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def password_matches(stored: str | None, password: str) -> bool:
    try:  # always do the work, so response time does not reveal which emails exist
        _hasher.verify(stored or _DUMMY_HASH, password)
    except (Argon2Error, InvalidHashError):
        return False
    return stored is not None


def sign_in(response: Response, user: User) -> None:
    now = datetime.now(timezone.utc)
    token = jwt.encode({"sub": str(user.id), "ver": user.token_version, "iat": now, "exp": now + LIFETIME},
                       settings.secret_key, algorithm="HS256")
    response.set_cookie(COOKIE, token, max_age=int(LIFETIME.total_seconds()), httponly=True,
                        samesite="lax", secure=settings.public_url.startswith("https://"), path="/")


def optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    try:
        claims = jwt.decode(token, settings.secret_key, algorithms=["HS256"],
                            options={"require": ["sub", "exp"]})
        user = db.get(User, int(claims["sub"]))
    except (jwt.PyJWTError, ValueError):
        return None
    return user if user and user.token_version == claims.get("ver") else None


def current_user(user: User | None = Depends(optional_user)) -> User:
    if not user:
        raise HTTPException(401, "Please sign in.")
    return user


def owner(user: User = Depends(current_user)) -> User:
    if user.role != "owner":
        raise HTTPException(403, "This area is for the shop owner.")
    return user


_hits: dict[str, deque] = defaultdict(deque)
_hits_lock = threading.Lock()


def limit(request: Request, bucket: str, count: int, seconds: int) -> None:
    """Sliding-window limit per client address (in memory, for a single app process)."""
    client = request.client.host if request.client else "unknown"
    key, now = f"{bucket}:{client}", time.monotonic()
    with _hits_lock:
        window = _hits[key]
        while window and now - window[0] > seconds:
            window.popleft()
        if len(window) >= count:
            raise HTTPException(429, "Too many tries. Please wait a little and try again.")
        window.append(now)
        if len(_hits) > 20000:
            _hits.clear()
