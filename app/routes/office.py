"""Back office. Every route here requires the owner role."""
from __future__ import annotations

import csv
import io
import json

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import assistant, ledger, orders, reports, security
from ..catalog_seed import GENRES, slugify
from ..config import settings
from ..db import Book, Feedback, LedgerEntry, Order, User, get_db, writing
from ..payments import Daraja
from ..schemas import BookEdit, NewBook, OrderAction, Question, ToolCall
from .public import book_json, order_json

router = APIRouter(prefix="/api/office", dependencies=[Depends(security.owner)])


@router.get("/summary")
def summary(days: int = 30, db: Session = Depends(get_db)):
    return {**reports.sales_summary(db, days), "low_stock": reports.low_stock(db)}


@router.get("/connections")
def connections():
    return {"environment": settings.env, "ai": settings.llm_enabled, "model": settings.llm_model,
            "hedera": settings.hedera_enabled, "hedera_network": settings.hedera_network,
            "mpesa": settings.mpesa_enabled, "mpesa_env": settings.mpesa_env,
            "demo_payments": settings.allow_demo_payments}


def _full_order(o: Order) -> dict:
    return {**order_json(o), "customer": o.user.name, "email": o.user.email, "phone": o.phone,
            "address": o.address}


@router.get("/orders")
def all_orders(db: Session = Depends(get_db)):
    rows = db.scalars(select(Order).order_by(Order.id.desc()).limit(300))
    return {"orders": [_full_order(o) for o in rows]}


@router.post("/orders/{order_id}")
def act_on_order(order_id: int, body: OrderAction, user: User = Depends(security.owner),
                 db: Session = Depends(get_db)):
    try:
        if body.action == "check_payment":
            order = db.get(Order, order_id)
            if not order or not order.mpesa_checkout_id:
                raise orders.OrderError("There is no M-Pesa request to check.", 409)
            gateway = Daraja()
            state = gateway.stk_query(order.mpesa_checkout_id)
            if state != "pending":
                orders.settle_mpesa(order.mpesa_checkout_id, 0 if state == "paid" else 1, None, "", gateway)
            db.expire_all()
            return {**_full_order(db.get(Order, order_id)), "check": state}
        return _full_order(orders.owner_action(order_id, body.action, actor=f"owner {user.id}"))
    except orders.OrderError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


def _csv_safe(value):
    """Stop spreadsheet programs from running text as a formula."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


@router.get("/sales.csv")
def sales_csv(db: Session = Depends(get_db)):
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["order", "date", "status", "payment status", "method", "customer", "email", "book",
                     "copies", "unit price", "line total", "currency"])
    for o in db.scalars(select(Order).order_by(Order.id)):
        for i in o.items:
            writer.writerow([_csv_safe(v) for v in [
                o.number, reports.local_date(o.created_at).isoformat(), o.status, o.payment_status,
                o.payment_method, o.user.name, o.user.email, i.title, i.qty, i.unit_price,
                i.qty * i.unit_price, settings.currency]])
    return Response("﻿" + out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="sales.csv"'})


@router.get("/books")
def books(db: Session = Depends(get_db)):
    rows = db.scalars(select(Book).order_by(Book.title))
    return {"genres": GENRES, "books": [{**book_json(b), "active": b.active} for b in rows]}


@router.post("/books", status_code=201)
def add_book(body: NewBook, user: User = Depends(security.owner)):
    if body.genre not in {g["id"] for g in GENRES}:
        raise HTTPException(422, "Unknown genre.")
    book_id = slugify(body.title)
    if not book_id:
        raise HTTPException(422, "The title needs at least one letter or number.")
    with writing() as db:
        if db.get(Book, book_id):
            raise HTTPException(409, "A book with that title already exists.")
        book = Book(id=book_id, **body.model_dump())
        db.add(book)
        db.flush()
        ledger.append(db, "book.added", book.id,
                      {"books": [ledger.book_snapshot(book)], "by": f"owner {user.id}"})
    return book_json(book)


@router.patch("/books/{book_id}")
def edit_book(book_id: str, body: BookEdit, user: User = Depends(security.owner)):
    with writing() as db:
        book = db.get(Book, book_id)
        if not book:
            raise HTTPException(404, "Unknown book.")
        before = {"price": book.price, "stock": book.stock, "active": book.active}
        for field, value in body.model_dump(exclude_none=True).items():
            setattr(book, field, value)
        after = {"price": book.price, "stock": book.stock, "active": book.active}
        if before != after:
            ledger.append(db, "book.edited", book.id, {"books": [ledger.book_snapshot(book)],
                          "before": before, "after": after, "by": f"owner {user.id}"})
    return {**book_json(book), "active": book.active}


@router.get("/feedback")
def feedback(db: Session = Depends(get_db)):
    return reports.feedback(db, 200)


@router.post("/feedback/{feedback_id}/reviewed")
def reviewed(feedback_id: int):
    with writing() as db:
        item = db.get(Feedback, feedback_id)
        if not item:
            raise HTTPException(404, "Not found.")
        item.reviewed = True
    return {"ok": True}


@router.get("/activity")
def activity(days: int = 30, db: Session = Depends(get_db)):
    return reports.kids_activity(db, days)


@router.get("/records")
def records(db: Session = Depends(get_db)):
    rows = db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq.desc()).limit(200)).all()
    return {"hedera": settings.hedera_enabled, "entries": [
        {"seq": e.seq, "kind": e.kind, "ref": e.ref, "at": e.created_at, "hash": e.hash,
         "detail": json.loads(e.payload) if _readable(e.payload) else {},
         "anchor": e.anchor_status, "hedera_sequence": e.hedera_sequence, "error": e.anchor_error}
        for e in rows]}


def _readable(payload: str) -> bool:
    try:
        return isinstance(json.loads(payload), dict)
    except ValueError:
        return False


@router.get("/records/verify")
def verify(db: Session = Depends(get_db)):
    return ledger.verify(db)


@router.get("/records/{seq}/hedera")
def hedera_check(seq: int, db: Session = Depends(get_db)):
    entry = db.get(LedgerEntry, seq)
    if not entry:
        raise HTTPException(404, "No such record.")
    return ledger.check_anchor(entry)


@router.get("/assistant/tools")
async def tools():
    return {"ai": settings.llm_enabled, "tools": await assistant.list_tools()}


@router.post("/assistant/tool")
async def tool(body: ToolCall, request: Request):
    security.limit(request, "tool", 60, 60)
    return await assistant.run_tool(body.name, body.arguments)


@router.post("/assistant/ask")
async def ask(body: Question, request: Request):
    security.limit(request, "assistant", 15, 60)
    return await assistant.ask(body.question)
