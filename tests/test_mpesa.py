import json

import httpx2
import pytest

from app import orders, payments
from helpers import order_body, stock

TOKEN = "t" * 32


class Safaricom:
    """Stands in for the Daraja API."""

    def __init__(self):
        self.query_code, self.accept, self.requests = "0", True, []

    def __call__(self, request):
        path = request.url.path
        if path.endswith("/generate"):
            return httpx2.Response(200, json={"access_token": "abc"})
        body = json.loads(request.content)
        self.requests.append(body)
        if path.endswith("/processrequest"):
            if not self.accept:
                return httpx2.Response(500, json={"errorMessage": "busy"})
            return httpx2.Response(200, json={"ResponseCode": "0", "CheckoutRequestID": f"ws_{len(self.requests)}"})
        return httpx2.Response(200, json={"ResultCode": self.query_code})


@pytest.fixture
def mpesa(configure, monkeypatch):
    configure(public_url="https://shop.example", mpesa_consumer_key="k", mpesa_consumer_secret="s",
              mpesa_shortcode="174379", mpesa_passkey="p", mpesa_callback_token=TOKEN)
    fake = Safaricom()
    real = payments.Daraja.__init__
    monkeypatch.setattr(payments.Daraja, "__init__", lambda self, client=None: real(
        self, httpx2.Client(transport=httpx2.MockTransport(fake))))
    return fake


@pytest.fixture
def buyer(mpesa):
    # https public_url makes the cookie Secure, so use an https test address
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app, base_url="https://testserver", headers={"X-Bookshop": "1"}) as c:
        c.post("/api/auth/register", json={"name": "A", "email": "m@example.com",
                                           "password": "long-password-1", "grown_up": True})
        yield c


def callback(client, checkout, code=0, amount=850, token=TOKEN):
    items = [{"Name": "Amount", "Value": amount}, {"Name": "MpesaReceiptNumber", "Value": "QABC123"}]
    body = {"Body": {"stkCallback": {"CheckoutRequestID": checkout, "ResultCode": code,
                                     "CallbackMetadata": {"Item": items}}}}
    return client.post(f"/api/payments/mpesa/callback/{token}", json=body, headers={"X-Bookshop": ""})


def pay(client):
    return client.post("/api/orders", json=order_body(method="mpesa", phone="0712 345 678"))


def mine(client):
    return client.get("/api/orders").json()["orders"][0]


def test_phone_numbers():
    assert payments.normalise_phone("0712 345 678") == "254712345678"
    assert payments.normalise_phone("+254 110 000 000") == "254110000000"
    for bad in ("12345", "0812345678", ""):
        with pytest.raises(payments.PaymentError):
            payments.normalise_phone(bad)


def test_successful_payment(buyer, mpesa):
    r = pay(buyer)
    assert r.status_code == 201 and r.json()["status"] == "awaiting_payment"
    sent = mpesa.requests[0]
    assert sent["Amount"] == 850 and sent["PhoneNumber"] == "254712345678"
    assert sent["CallBackURL"].endswith(f"/api/payments/mpesa/callback/{TOKEN}")
    assert callback(buyer, "ws_1").status_code == 200
    assert mine(buyer)["status"] == "paid" and mine(buyer)["mpesa_receipt"] == "QABC123"
    callback(buyer, "ws_1")  # repeats are harmless
    assert mine(buyer)["status"] == "paid"


def test_wrong_token_is_rejected(buyer):
    pay(buyer)
    assert callback(buyer, "ws_1", token="guess").status_code == 404


def test_fake_success_is_not_believed(buyer, mpesa):
    pay(buyer)
    mpesa.query_code = "1032"
    callback(buyer, "ws_1")
    assert mine(buyer)["payment_status"] == "pending"


def test_wrong_amount_is_not_accepted(buyer):
    pay(buyer)
    callback(buyer, "ws_1", amount=1)
    assert mine(buyer)["payment_status"] == "pending"


def test_declined_payment_returns_stock(buyer, mpesa):
    before = stock(buyer)
    pay(buyer)
    mpesa.query_code = "1032"
    callback(buyer, "ws_1", code=1032)
    assert mine(buyer)["status"] == "cancelled" and stock(buyer) == before


def test_unreachable_mpesa_cancels_and_returns_stock(buyer, mpesa):
    mpesa.accept = False
    before = stock(buyer)
    assert pay(buyer).status_code == 502
    assert stock(buyer) == before and mine(buyer)["status"] == "cancelled"


def test_money_after_cancellation_is_flagged(buyer):
    order = pay(buyer).json()
    orders.cancel_order(order["id"])
    callback(buyer, "ws_1")
    assert mine(buyer)["payment_status"] == "refund_due"
