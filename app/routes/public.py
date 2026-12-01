"""Routes used by the kids' room and the shop."""
from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import librarian, orders, security
from ..catalog_seed import GENRES
from ..config import settings
from ..db import Activity, Book, Feedback, Order, User, get_db, writing
from ..schemas import Checkout, Events, Login, NewFeedback, Question, Register

router = APIRouter(prefix="/api")


def book_json(b: Book) -> dict:
    return {"id": b.id, "title": b.title, "author": b.author, "genre": b.genre, "age_min": b.age_min,
            "age_max": b.age_max, "price": b.price, "stock": b.stock, "summary": b.summary, "why": b.why,
            "question": b.question, "sample": b.sample}


def user_json(u: User) -> dict:
    return {"name": u.name, "email": u.email, "role": u.role}


def order_json(o: Order) -> dict:
    return {"id": o.id, "number": o.number, "status": o.status, "payment_status": o.payment_status,
            "payment_method": o.payment_method, "delivery_method": o.delivery_method, "total": o.total,
            "created_at": o.created_at.isoformat() + "Z", "mpesa_receipt": o.mpesa_receipt,
            "items": [{"book_id": i.book_id, "title": i.title, "qty": i.qty, "unit_price": i.unit_price}
                      for i in o.items]}


@router.get("/health")
def health():
    return {"ok": True}


@router.get("/catalog")
def catalog(db: Session = Depends(get_db)):
    books = db.scalars(select(Book).where(Book.active).order_by(Book.genre, Book.title)).all()
    return {"shop": settings.shop_name, "currency": settings.currency, "genres": GENRES,
            "books": [book_json(b) for b in books], "payment_methods": orders.payment_methods(),
            "ai": settings.llm_enabled}


# ------------------------------------------------------------------ accounts
@router.post("/auth/register", status_code=201)
def register(body: Register, request: Request, response: Response, db: Session = Depends(get_db)):
    security.limit(request, "register", 10, 3600)
    email = body.email.lower()
    password_hash = security.hash_password(body.password)
    with writing() as tx:
        if tx.scalar(select(User).where(User.email == email)):
            raise HTTPException(409, "That email already has an account. Try signing in.")
        user = User(email=email, name=body.name, password_hash=password_hash)
        tx.add(user)
    security.sign_in(response, user)
    return user_json(user)


@router.post("/auth/login")
def login(body: Login, request: Request, response: Response, db: Session = Depends(get_db)):
    security.limit(request, "login", 10, 300)
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not security.password_matches(user.password_hash if user else None, body.password):
        raise HTTPException(401, "That email and password do not match.")
    security.sign_in(response, user)
    return user_json(user)


@router.post("/auth/logout")
def logout(response: Response, user: User | None = Depends(security.optional_user)):
    if user:  # ends every session for this account
        with writing() as tx:
            tx.get(User, user.id).token_version += 1
    response.delete_cookie(security.COOKIE, path="/")
    return {"ok": True}


@router.get("/auth/me")
def me(user: User | None = Depends(security.optional_user)):
    return {"user": user_json(user) if user else None}


# ------------------------------------------------------------------ orders
@router.post("/orders", status_code=201)
def checkout(body: Checkout, request: Request, user: User = Depends(security.current_user)):
    security.limit(request, "checkout", 20, 600)
    try:
        order = orders.create_order(
            user.id, [(line.book_id, line.qty) for line in body.items], body.payment_method,
            body.delivery_method, body.phone, body.address, body.idempotency_key)
    except orders.OrderError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
    return order_json(order)


@router.get("/orders")
def my_orders(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.id.desc()).limit(50))
    return {"orders": [order_json(o) for o in rows]}


@router.post("/orders/{order_id}/cancel")
def cancel(order_id: int, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if not order or order.user_id != user.id:
        raise HTTPException(404, "Order not found.")
    if order.status != "reserved":
        raise HTTPException(409, "Please ask the shop to cancel this order.")
    try:
        return order_json(orders.cancel_order(order_id, reason="cancelled by customer"))
    except orders.OrderError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


@router.post("/payments/mpesa/callback/{token}")
async def mpesa_callback(token: str, request: Request):
    from starlette.concurrency import run_in_threadpool

    if not settings.mpesa_callback_token or not secrets.compare_digest(
            token.encode(), settings.mpesa_callback_token.encode()):
        raise HTTPException(404, "Not found.")
    try:
        data = (await request.json())["Body"]["stkCallback"]
        meta = {i["Name"]: i.get("Value") for i in data.get("CallbackMetadata", {}).get("Item", [])}
        checkout_id, code = str(data["CheckoutRequestID"]), int(data["ResultCode"])
        amount = int(float(meta["Amount"])) if "Amount" in meta else None
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(400, "Unreadable payment notice.") from exc
    await run_in_threadpool(orders.settle_mpesa, checkout_id, code, amount,
                            str(meta.get("MpesaReceiptNumber", "")))
    return {"ResultCode": 0, "ResultDesc": "Accepted"}


# ------------------------------------------------------------------ feedback, play, helper
@router.post("/feedback", status_code=201)
def add_feedback(body: NewFeedback, request: Request, user: User | None = Depends(security.optional_user)):
    security.limit(request, "feedback", 40, 600)
    with writing() as db:
        if body.book_id and not db.get(Book, body.book_id):
            raise HTTPException(404, "Unknown book.")
        kids = body.source == "kids"  # children send a face, never text or identity
        db.add(Feedback(source=body.source, book_id=body.book_id, rating=body.rating,
                        comment="" if kids else body.comment, user_id=None if kids or not user else user.id))
    return {"ok": True}


@router.post("/activity", status_code=202)
def activity(body: Events, request: Request):
    security.limit(request, "activity", 240, 60)
    with writing() as db:
        known = set(db.scalars(select(Book.id)))
        db.add_all([Activity(visit=body.visit, kind=e.kind, book_id=e.book_id if e.book_id in known else None)
                    for e in body.events])
    return {"ok": True}


@router.post("/librarian")
def ask_librarian(body: Question, request: Request, db: Session = Depends(get_db)):
    security.limit(request, "librarian", 20, 60)
    return librarian.ask(db, body.question, body.audience)
