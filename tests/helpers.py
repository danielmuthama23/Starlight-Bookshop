import secrets

BOOK = "treasure-island"


def order_body(book=BOOK, qty=1, method="pay_at_shop", **extra):
    return {"items": [{"book_id": book, "qty": qty}], "payment_method": method, "delivery_method": "pickup",
            "idempotency_key": secrets.token_hex(16), **extra}


def stock(client, book=BOOK):
    return next(b for b in client.get("/api/catalog").json()["books"] if b["id"] == book)["stock"]
