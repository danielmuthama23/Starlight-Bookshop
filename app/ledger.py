"""Tamper-evident record book.

Every sale, payment and stock change is appended to a SHA-256 hash chain in the same
database transaction as the change itself. When Hedera credentials are configured, each
entry's hash (never any customer data) is also published to a Hedera Consensus Service
topic, which gives an independent, timestamped copy the shop cannot quietly rewrite.
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import threading

import httpx2 as httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import Book, LedgerEntry, Order, SessionLocal, utcnow, write_lock

log = logging.getLogger("bookshop.ledger")
GENESIS = "0" * 64


def canonical(value) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def entry_hash(prev_hash: str, kind: str, ref: str, payload: str, created_at: str) -> str:
    return hashlib.sha256(canonical([prev_hash, kind, ref, payload, created_at]).encode()).hexdigest()


def append(db: Session, kind: str, ref: str, payload: dict) -> LedgerEntry:
    """Call inside db.writing() so the entry commits with the change it describes."""
    last = db.scalar(select(LedgerEntry).order_by(LedgerEntry.seq.desc()).limit(1))
    prev = last.hash if last else GENESIS
    body = canonical(payload)
    created = utcnow().isoformat() + "Z"
    entry = LedgerEntry(seq=(last.seq + 1) if last else 1, kind=kind, ref=ref, payload=body,
                        created_at=created, prev_hash=prev,
                        hash=entry_hash(prev, kind, ref, body, created))
    db.add(entry)
    db.flush()
    return entry


def order_snapshot(order: Order) -> dict:
    """The facts about an order that must never change without a new record."""
    return {
        "number": order.number,
        "status": order.status,
        "payment_status": order.payment_status,
        "payment_method": order.payment_method,
        "total": order.total,
        "items": sorted([[i.book_id, i.qty, i.unit_price] for i in order.items]),
    }


def book_snapshot(book: Book) -> dict:
    return {"book_id": book.id, "price": book.price, "stock": book.stock}


def verify(db: Session) -> dict:
    """Recompute the chain, then check that today's orders and stock match what was recorded."""
    problems: list[str] = []
    latest_orders: dict[str, dict] = {}
    latest_books: dict[str, dict] = {}
    prev, expected_seq, count = GENESIS, 1, 0

    for entry in db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq)):
        count += 1
        if entry.seq != expected_seq:
            problems.append(f"Record {expected_seq} is missing.")
        if entry.prev_hash != prev:
            problems.append(f"Record {entry.seq} does not link to the one before it.")
        if entry_hash(entry.prev_hash, entry.kind, entry.ref, entry.payload, entry.created_at) != entry.hash:
            problems.append(f"Record {entry.seq} was edited after it was written.")
        prev, expected_seq = entry.hash, entry.seq + 1
        try:
            data = json.loads(entry.payload)
        except ValueError:
            problems.append(f"Record {entry.seq} is unreadable.")
            continue
        if entry.kind.startswith("order."):
            latest_orders[data["order"]["number"]] = data["order"]
        for snap in data.get("books", []):
            latest_books[snap["book_id"]] = snap

    seen = set()
    for order in db.scalars(select(Order)):
        seen.add(order.number)
        recorded = latest_orders.get(order.number)
        if recorded is None:
            problems.append(f"Order {order.number} has no record.")
        elif canonical(recorded) != canonical(order_snapshot(order)):
            problems.append(f"Order {order.number} differs from its record.")
    for number in sorted(set(latest_orders) - seen):
        problems.append(f"Order {number} is recorded but missing from the orders table.")

    books = {b.id: b for b in db.scalars(select(Book))}
    for book_id, book in books.items():
        recorded = latest_books.get(book_id)
        if recorded is None:
            problems.append(f"Book '{book.title}' has no stock record.")
        elif canonical(recorded) != canonical(book_snapshot(book)):
            problems.append(f"Stock or price of '{book.title}' differs from its record.")
    for book_id in sorted(set(latest_books) - set(books)):
        problems.append(f"Book '{book_id}' is recorded but missing from the catalogue.")

    return {"ok": not problems, "entries": count, "head": prev, "problems": problems[:50]}


# ---------------------------------------------------------------- Hedera anchoring

def anchor_message(entry: LedgerEntry) -> str:
    return canonical({"app": "starlight-bookshop", "seq": entry.seq, "hash": entry.hash})


def hedera_key():
    """Read the operator key. A raw 64-character key does not say which kind it is, so we are told."""
    from hiero_sdk_python import PrivateKey

    raw = settings.hedera_operator_key.removeprefix("0x")
    if len(raw) > 64:  # DER encoding carries its own type
        return PrivateKey.from_string_der(raw)
    if settings.hedera_key_type == "ed25519":
        return PrivateKey.from_string_ed25519(raw)
    return PrivateKey.from_string_ecdsa(raw)


class HederaPublisher:
    """Thin wrapper over the Hiero (Hedera) Python SDK."""

    def __init__(self) -> None:
        from hiero_sdk_python import AccountId, Client, TopicId

        if settings.hedera_network == "mainnet":
            self.client = Client.for_mainnet()
        else:
            self.client = Client.for_testnet()
        self.client.set_operator(AccountId.from_string(settings.hedera_operator_id), hedera_key())
        self.topic = TopicId.from_string(settings.hedera_topic_id)

    def publish(self, message: str) -> int:
        from hiero_sdk_python import ResponseCode, TopicMessageSubmitTransaction

        receipt = TopicMessageSubmitTransaction(topic_id=self.topic, message=message).execute(
            self.client, timeout=30)
        if receipt.status != ResponseCode.SUCCESS:
            raise RuntimeError(f"Hedera returned status {ResponseCode(receipt.status).name}")
        return int(receipt.topic_sequence_number)


def anchor_pending(publisher, limit: int = 25) -> int:
    """Publish unanchored hashes, oldest first. Stops at the first failure and retries later."""
    done = 0
    with SessionLocal() as db:
        rows = db.scalars(select(LedgerEntry).where(LedgerEntry.anchor_status != "anchored")
                          .order_by(LedgerEntry.seq).limit(limit)).all()
    for row in rows:
        try:
            sequence, status, error = publisher.publish(anchor_message(row)), "anchored", ""
        except Exception as exc:  # network, fees, bad key: keep the sale, retry later
            log.warning("Hedera anchoring failed for record %s: %s", row.seq, exc)
            sequence, status, error = None, "failed", str(exc)[:300]
        with write_lock, SessionLocal() as db, db.begin():
            entry = db.get(LedgerEntry, row.seq)
            entry.anchor_status, entry.anchor_error = status, error
            if status == "anchored":
                entry.hedera_topic, entry.hedera_sequence = settings.hedera_topic_id, sequence
        if status != "anchored":
            break
        done += 1
    return done


def mirror_url(topic: str, sequence: int) -> str:
    network = "mainnet-public" if settings.hedera_network == "mainnet" else "testnet"
    return f"https://{network}.mirrornode.hedera.com/api/v1/topics/{topic}/messages/{sequence}"


def check_anchor(entry: LedgerEntry, client: httpx.Client | None = None) -> dict:
    """Compare a local record with the copy held by the public Hedera mirror node."""
    if entry.anchor_status != "anchored" or entry.hedera_sequence is None:
        return {"checked": False, "message": "This record is not on Hedera yet."}
    url = mirror_url(entry.hedera_topic, entry.hedera_sequence)
    try:
        response = (client or httpx).get(url, timeout=15)
        response.raise_for_status()
        remote = base64.b64decode(response.json()["message"]).decode()
    except Exception as exc:
        return {"checked": False, "message": f"Could not reach the Hedera mirror node: {exc}", "url": url}
    expected = anchor_message(entry)
    recomputed = entry_hash(entry.prev_hash, entry.kind, entry.ref, entry.payload, entry.created_at)
    match = remote == expected and recomputed == entry.hash
    return {"checked": True, "match": match, "url": url,
            "message": "Matches the copy on Hedera." if match else "Does NOT match the copy on Hedera."}


def start_anchor_worker(stop: threading.Event, interval: float = 10.0) -> threading.Thread | None:
    if not settings.hedera_enabled:
        return None

    def run() -> None:
        publisher = None
        while not stop.wait(interval):
            try:
                publisher = publisher or HederaPublisher()
                anchor_pending(publisher)
            except Exception:
                log.exception("Hedera worker error; will retry")
                publisher = None

    thread = threading.Thread(target=run, name="hedera-anchor", daemon=True)
    thread.start()
    return thread
