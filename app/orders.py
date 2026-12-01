"""Order rules. Prices and stock are always decided here, never by the browser."""
from __future__ import annotations

import hashlib
import secrets

from sqlalchemy import select, update

from . import ledger
from .config import settings
from .db import Book, Order, OrderItem, SessionLocal, utcnow, writing
from .payments import Daraja, PaymentError, normalise_phone

MAX_COPIES = 10
MAX_TITLES = 30


class OrderError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def payment_methods() -> list[str]:
    methods = ["pay_at_shop"]
    if settings.mpesa_enabled:
        methods.append("mpesa")
    if settings.allow_demo_payments:
        methods.append("demo")
    return methods


def _record(db, order: Order, kind: str, books: list[Book] | None = None, **extra) -> None:
    ledger.append(db, kind, order.number, {
        "order": ledger.order_snapshot(order),
        "books": [ledger.book_snapshot(b) for b in books or []],
        **extra,
    })


def _restock(db, order: Order) -> list[Book]:
    books = []
    for item in order.items:
        db.execute(update(Book).where(Book.id == item.book_id).values(stock=Book.stock + item.qty))
        book = db.get(Book, item.book_id)
        db.refresh(book)
        books.append(book)
    return books


def _mark_paid(order: Order) -> None:
    order.status, order.payment_status, order.paid_at = "paid", "paid", utcnow()


def create_order(user_id: int, items: list[tuple[str, int]], payment_method: str,
                 delivery_method: str, phone: str, address: str, idempotency_key: str,
                 gateway: Daraja | None = None) -> Order:
    if payment_method not in payment_methods():
        raise OrderError("That way of paying is not available.")
    if delivery_method not in {"pickup", "delivery"}:
        raise OrderError("Choose pick-up or delivery.")
    if delivery_method == "delivery":
        if payment_method == "pay_at_shop":
            raise OrderError("Delivery orders need to be paid for online.")
        if len(address.strip()) < 8 or not phone.strip():
            raise OrderError("Delivery needs an address and a phone number.")

    wanted: dict[str, int] = {}
    for book_id, qty in items:
        wanted[book_id] = wanted.get(book_id, 0) + qty
    if not wanted or len(wanted) > MAX_TITLES:
        raise OrderError("Your basket is empty or too large.")
    if any(q < 1 or q > MAX_COPIES for q in wanted.values()):
        raise OrderError(f"You can order 1 to {MAX_COPIES} copies of each book.")

    if payment_method == "mpesa":
        try:
            phone = normalise_phone(phone)
        except PaymentError as exc:
            raise OrderError(str(exc)) from exc

    fingerprint = hashlib.sha256(ledger.canonical(
        [sorted(wanted.items()), payment_method, delivery_method, phone, address]).encode()).hexdigest()

    with writing() as db:
        existing = db.scalar(select(Order).where(Order.user_id == user_id,
                                                 Order.idempotency_key == idempotency_key))
        if existing:  # double click or network retry
            if existing.request_hash != fingerprint:
                raise OrderError("This checkout was already used for a different basket.", 409)
            return existing

        lines, books, total = [], [], 0
        for book_id, qty in sorted(wanted.items()):
            book = db.get(Book, book_id)
            if not book or not book.active:
                raise OrderError("One of these books is no longer sold.", 409)
            taken = db.execute(update(Book).where(Book.id == book_id, Book.stock >= qty)
                               .values(stock=Book.stock - qty))
            if taken.rowcount != 1:
                db.refresh(book)
                raise OrderError(f"Only {book.stock} left of '{book.title}'.", 409)
            db.refresh(book)
            books.append(book)
            lines.append(OrderItem(book_id=book.id, title=book.title, qty=qty, unit_price=book.price))
            total += book.price * qty

        order = Order(
            number="SL-" + secrets.token_hex(4).upper(), user_id=user_id, total=total,
            status="reserved" if payment_method == "pay_at_shop" else "awaiting_payment",
            payment_method=payment_method,
            payment_status="unpaid" if payment_method == "pay_at_shop" else "pending",
            delivery_method=delivery_method, address=address.strip(), phone=phone.strip(),
            idempotency_key=idempotency_key, request_hash=fingerprint, items=lines)
        db.add(order)
        db.flush()
        _record(db, order, "order.created", books)
        if payment_method == "demo":
            _mark_paid(order)
            _record(db, order, "order.paid", note="demo payment, no money moved")
        order_id = order.id

    if payment_method == "mpesa":
        try:
            checkout = (gateway or Daraja()).stk_push(phone, total, order.number)
        except PaymentError as exc:
            cancel_order(order_id, reason="M-Pesa request failed")
            raise OrderError(str(exc), 502) from exc
        with writing() as db:
            db.get(Order, order_id).mpesa_checkout_id = checkout

    with SessionLocal() as db:
        return db.get(Order, order_id)


def cancel_order(order_id: int, reason: str = "cancelled") -> Order:
    with writing() as db:
        order = db.get(Order, order_id)
        if not order:
            raise OrderError("Order not found.", 404)
        if order.status in {"cancelled", "completed"}:
            raise OrderError("This order can no longer be cancelled.", 409)
        order.payment_status = "refund_due" if order.payment_status == "paid" else "unpaid"
        order.status = "cancelled"
        books = _restock(db, order)
        _record(db, order, "order.cancelled", books, note=reason)
    return order


def owner_action(order_id: int, action: str, actor: str) -> Order:
    if action == "cancel":
        return cancel_order(order_id, reason=f"cancelled by {actor}")
    with writing() as db:
        order = db.get(Order, order_id)
        if not order:
            raise OrderError("Order not found.", 404)
        if action == "mark_paid" and order.status in {"reserved", "awaiting_payment"}:
            if order.payment_method != "pay_at_shop":
                order.payment_method = "pay_at_shop"
            _mark_paid(order)
            _record(db, order, "order.paid", by=actor)
        elif action == "complete" and order.status == "paid":
            order.status = "completed"
            _record(db, order, "order.completed", by=actor)
        elif action == "mark_refunded" and order.payment_status == "refund_due":
            order.payment_status = "refunded"
            _record(db, order, "order.refunded", by=actor)
        else:
            raise OrderError("That action does not fit this order's current state.", 409)
    return order


def settle_mpesa(checkout_id: str, result_code: int, amount: int | None, receipt: str,
                 gateway: Daraja | None = None) -> str:
    """Apply a payment result. The callback is only a hint: Safaricom is asked to confirm."""
    with SessionLocal() as db:
        order = db.scalar(select(Order).where(Order.mpesa_checkout_id == checkout_id))
    if not order:
        return "unknown"
    if order.payment_status in {"paid", "refund_due", "refunded"}:
        return "already settled"
    confirmed = (gateway or Daraja()).stk_query(checkout_id)

    if confirmed == "failed" and result_code != 0:
        if order.status == "awaiting_payment":
            cancel_order(order.id, reason="M-Pesa payment was not completed")
        return "failed"
    if confirmed != "paid":
        return "pending"
    if amount is not None and amount != order.total:
        with writing() as db:
            current = db.get(Order, order.id)
            _record(db, current, "payment.mismatch", received=amount)
        return "amount mismatch"

    with writing() as db:
        current = db.get(Order, order.id)
        if current.payment_status in {"paid", "refund_due", "refunded"}:
            return "already settled"
        current.mpesa_receipt = receipt[:40]
        if current.status == "cancelled":  # money arrived after cancellation
            current.payment_status = "refund_due"
            _record(db, current, "payment.after_cancel", receipt=receipt)
            return "refund due"
        _mark_paid(current)
        _record(db, current, "order.paid", receipt=receipt)
    return "paid"
