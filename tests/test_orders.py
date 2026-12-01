from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import text

from app import orders
from app.db import engine
from helpers import BOOK, order_body, stock


def test_server_sets_price_and_takes_stock(customer):
    before = stock(customer)
    r = customer.post("/api/orders", json=order_body(qty=2))
    assert r.status_code == 201 and r.json()["total"] == 1700
    assert r.json()["status"] == "reserved" and stock(customer) == before - 2


def test_browser_cannot_send_a_price(customer):
    body = order_body()
    body["items"][0]["price"] = 1
    assert customer.post("/api/orders", json=body).status_code == 422


def test_cannot_oversell(customer):
    r = customer.post("/api/orders", json=order_body("the-coral-island", qty=4))
    assert r.status_code == 409 and "Only 3 left" in r.json()["detail"]
    assert stock(customer, "the-coral-island") == 3


def test_failed_basket_changes_nothing(customer):
    body = order_body()
    body["items"].append({"book_id": "the-coral-island", "qty": 9})
    before = stock(customer)
    assert customer.post("/api/orders", json=body).status_code == 409
    assert stock(customer) == before and customer.get("/api/orders").json()["orders"] == []


def test_repeated_checkout_creates_one_order(customer):
    body = order_body()
    before = stock(customer)
    first, second = customer.post("/api/orders", json=body), customer.post("/api/orders", json=body)
    assert first.json()["number"] == second.json()["number"] and stock(customer) == before - 1
    body["items"][0]["qty"] = 3
    assert customer.post("/api/orders", json=body).status_code == 409


def test_many_buyers_at_once_never_oversell(customer):
    def buy(n):
        try:
            orders.create_order(1, [("the-coral-island", 1)], "pay_at_shop", "pickup", "", "", f"key-{n:016d}")
            return 1
        except orders.OrderError:
            return 0

    with ThreadPoolExecutor(12) as pool:
        sold = sum(pool.map(buy, range(24)))
    assert sold == 3 and stock(customer, "the-coral-island") == 0


def test_delivery_rules(customer):
    assert customer.post("/api/orders", json=order_body(delivery_method="delivery")).status_code == 400
    body = order_body(method="demo", delivery_method="delivery", phone="0712345678", address="12 Riverside Drive")
    assert customer.post("/api/orders", json=body).json()["status"] == "paid"


def test_demo_payment_can_be_switched_off(customer, configure):
    configure(allow_demo_payments=False)
    assert "demo" not in customer.get("/api/catalog").json()["payment_methods"]
    assert customer.post("/api/orders", json=order_body(method="demo")).status_code == 400


def test_customer_cancel_restocks(customer):
    before = stock(customer)
    order = customer.post("/api/orders", json=order_body(qty=2)).json()
    assert customer.post(f"/api/orders/{order['id']}/cancel").json()["status"] == "cancelled"
    assert stock(customer) == before
    assert customer.post(f"/api/orders/{order['id']}/cancel").status_code == 409


def test_owner_lifecycle_and_reports(customer, owner):
    order = customer.post("/api/orders", json=order_body()).json()
    act = lambda a: owner.post(f"/api/office/orders/{order['id']}", json={"action": a})
    assert act("complete").status_code == 409  # not paid yet
    assert owner.get("/api/office/summary").json()["revenue"] == 0
    assert act("mark_paid").json()["payment_status"] == "paid"
    assert owner.get("/api/office/summary").json()["revenue"] == 850
    assert act("cancel").json()["payment_status"] == "refund_due"
    assert owner.get("/api/office/summary").json()["revenue"] == 0
    assert act("mark_refunded").json()["payment_status"] == "refunded"
    assert owner.get("/api/office/records/verify").json()["ok"]


def test_csv_cannot_run_formulas(owner):
    from conftest import make_client
    with make_client() as c:
        c.post("/api/auth/register", json={"name": "=HYPERLINK(1)", "email": "z@example.com",
                                           "password": "long-password-1", "grown_up": True})
        c.post("/api/orders", json=order_body())
    assert "'=HYPERLINK(1)" in owner.get("/api/office/sales.csv").text


def test_owner_manages_books(owner):
    new = {"title": "A New Book", "author": "Someone", "genre": "poetry", "age_min": 4, "age_max": 8,
           "price": 300, "stock": 2, "summary": "A brand new book of poems."}
    assert owner.post("/api/office/books", json=new).status_code == 201
    assert owner.post("/api/office/books", json=new).status_code == 409
    assert owner.post("/api/office/books", json={**new, "title": "B", "age_max": 1}).status_code == 422
    assert owner.patch("/api/office/books/a-new-book", json={"active": False}).status_code == 200
    assert all(b["id"] != "a-new-book" for b in owner.get("/api/catalog").json()["books"])
    assert owner.get("/api/office/records/verify").json()["ok"]


def test_kids_feedback_never_keeps_words_or_identity(customer, owner):
    customer.post("/api/feedback", json={"source": "kids", "book_id": BOOK, "rating": 5,
                                         "comment": "my name is Sam"})
    item = owner.get("/api/office/feedback").json()["items"][0]
    assert item["comment"] == "" and item["rating"] == 5
    with engine.connect() as db:
        assert db.execute(text("select user_id from feedback")).scalar() is None


def test_activity_is_counted(client, owner):
    events = [{"kind": "open", "book_id": BOOK}, {"kind": "wish", "book_id": BOOK}, {"kind": "sit", "book_id": None}]
    assert client.post("/api/activity", json={"visit": "abcdefgh12345678", "events": events}).status_code == 202
    report = owner.get("/api/office/activity").json()
    assert report["visits"] == 1 and report["most_opened"][0]["title"] == "Treasure Island"
