"""Owner reports, shared by the back-office screens and the MCP tools."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .catalog_seed import GENRES
from .config import settings
from .db import Activity, Book, Feedback, Order, utcnow

LOW_STOCK = 4


def local_date(moment: datetime):
    return moment.replace(tzinfo=timezone.utc).astimezone(ZoneInfo(settings.timezone)).date()


def sales_summary(db: Session, days: int = 30) -> dict:
    days = max(1, min(days, 366))
    today = local_date(utcnow())
    first = today - timedelta(days=days - 1)
    cutoff = utcnow() - timedelta(days=days + 1)
    paid = db.scalars(select(Order).where(Order.payment_status == "paid", Order.paid_at >= cutoff)).all()
    paid = [o for o in paid if local_date(o.paid_at) >= first]

    daily = {first + timedelta(days=i): 0 for i in range(days)}
    genre_of = dict(db.execute(select(Book.id, Book.genre)).all())
    by_genre: dict[str, int] = defaultdict(int)
    titles: Counter = Counter()
    for order in paid:
        daily[local_date(order.paid_at)] = daily.get(local_date(order.paid_at), 0) + order.total
        for item in order.items:
            by_genre[genre_of.get(item.book_id, "other")] += item.qty * item.unit_price
            titles[item.title] += item.qty

    revenue = sum(o.total for o in paid)
    waiting = db.execute(select(func.count(Order.id), func.coalesce(func.sum(Order.total), 0))
                         .where(Order.status.in_(["reserved", "awaiting_payment"]))).one()
    return {
        "days": days, "currency": settings.currency, "revenue": revenue, "orders": len(paid),
        "copies": sum(titles.values()), "average_order": round(revenue / len(paid)) if paid else 0,
        "revenue_today": daily.get(today, 0),
        "demo_revenue": sum(o.total for o in paid if o.payment_method == "demo"),
        "waiting_orders": waiting[0], "waiting_value": waiting[1],
        "refunds_due": db.scalar(select(func.count(Order.id)).where(Order.payment_status == "refund_due")),
        "daily": [{"date": d.isoformat(), "revenue": v} for d, v in sorted(daily.items())],
        "by_genre": [{"genre": g["name"], "revenue": by_genre.get(g["id"], 0)} for g in GENRES],
        "top_books": [{"title": t, "copies": n} for t, n in titles.most_common(8)],
    }


def low_stock(db: Session, threshold: int = LOW_STOCK) -> list[dict]:
    rows = db.scalars(select(Book).where(Book.active, Book.stock <= threshold)
                      .order_by(Book.stock, Book.title)).all()
    return [{"id": b.id, "title": b.title, "stock": b.stock, "price": b.price} for b in rows]


def recent_orders(db: Session, limit: int = 10) -> list[dict]:
    """No customer details: safe to hand to an AI tool."""
    rows = db.scalars(select(Order).order_by(Order.id.desc()).limit(max(1, min(limit, 50)))).all()
    return [{"number": o.number, "date": local_date(o.created_at).isoformat(), "status": o.status,
             "payment": o.payment_status, "method": o.payment_method, "total": o.total,
             "books": [f"{i.qty} x {i.title}" for i in o.items]} for o in rows]


def feedback(db: Session, limit: int = 30) -> dict:
    titles = dict(db.execute(select(Book.id, Book.title)).all())
    rows = db.scalars(select(Feedback).order_by(Feedback.id.desc()).limit(max(1, min(limit, 200)))).all()
    stats = db.execute(select(Feedback.source, func.count(Feedback.id), func.avg(Feedback.rating))
                       .group_by(Feedback.source)).all()
    return {
        "summary": [{"source": s, "count": n, "average": round(float(a), 2)} for s, n, a in stats],
        "items": [{"id": f.id, "source": f.source, "book": titles.get(f.book_id, ""), "rating": f.rating,
                   "comment": f.comment, "reviewed": f.reviewed,
                   "date": local_date(f.created_at).isoformat()} for f in rows],
    }


def kids_activity(db: Session, days: int = 30) -> dict:
    since = utcnow() - timedelta(days=max(1, min(days, 366)))
    titles = dict(db.execute(select(Book.id, Book.title)).all())
    totals = dict(db.execute(select(Activity.kind, func.count(Activity.id))
                             .where(Activity.created_at >= since).group_by(Activity.kind)).all())

    def top(kind: str):
        rows = db.execute(select(Activity.book_id, func.count(Activity.id).label("n"))
                          .where(Activity.kind == kind, Activity.book_id.is_not(None),
                                 Activity.created_at >= since)
                          .group_by(Activity.book_id).order_by(func.count(Activity.id).desc()).limit(8))
        return [{"title": titles.get(b, b), "times": n} for b, n in rows]

    visits = db.scalar(select(func.count(func.distinct(Activity.visit))).where(Activity.created_at >= since))
    return {"days": days, "visits": visits, "totals": totals, "most_opened": top("open"),
            "most_wished": top("wish")}
