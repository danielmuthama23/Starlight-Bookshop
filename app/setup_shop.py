"""First-run setup: starter catalogue and the owner account."""
from __future__ import annotations

import logging
import os

from sqlalchemy import func, select

from . import ledger, security
from .catalog_seed import seed_rows
from .db import Book, User, writing

log = logging.getLogger("bookshop.setup")


def seed_catalogue() -> int:
    with writing() as db:
        if db.scalar(select(func.count()).select_from(Book)):
            return 0
        books = [Book(**row) for row in seed_rows()]
        db.add_all(books)
        db.flush()
        ledger.append(db, "catalogue.opened", "seed",
                      {"books": [ledger.book_snapshot(b) for b in books]})
        return len(books)


def save_owner(email: str, password: str, name: str = "Shop owner") -> str:
    """Create the owner account, or reset its password. Never promotes a customer silently."""
    email = email.strip().lower()
    if "@" not in email or len(password) < 12:
        raise ValueError("Use a valid email and a password of at least 12 characters.")
    with writing() as db:
        user = db.scalar(select(User).where(User.email == email))
        if user and user.role != "owner":
            raise ValueError("That email belongs to a customer account. Use a different email.")
        if user:
            user.password_hash = security.hash_password(password)
            user.token_version += 1
            return "updated"
        db.add(User(email=email, name=name, role="owner", password_hash=security.hash_password(password)))
        return "created"


def owner_from_environment() -> None:
    """For hosted deployments: create the owner once from environment variables."""
    email, password = os.environ.get("BOOKSHOP_OWNER_EMAIL"), os.environ.get("BOOKSHOP_OWNER_PASSWORD")
    if not (email and password):
        return
    with writing() as db:
        if db.scalar(select(User).where(User.role == "owner")):
            return
    try:
        save_owner(email, password)
        log.info("Owner account created from environment variables.")
    except ValueError as exc:
        log.error("Owner account not created: %s", exc)
