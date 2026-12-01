from conftest import make_client
from helpers import order_body


def test_pages_and_security_headers(client):
    for path in ("/", "/play", "/shop", "/office"):
        r = client.get(path)
        assert r.status_code == 200
        assert "script-src 'self'" in r.headers["content-security-policy"]
        assert r.headers["x-content-type-options"] == "nosniff"


def test_private_files_are_not_served(client):
    for path in ("/static/../app/config.py", "/static/%2e%2e/app/config.py", "/static/..%2f.env"):
        assert client.get(path).status_code == 404


def test_cross_site_requests_are_blocked(client):
    body = {"source": "shop", "rating": 5}
    assert client.post("/api/feedback", json=body, headers={"X-Bookshop": ""}).status_code == 403
    assert client.post("/api/feedback", json=body, headers={"Origin": "https://evil.example"}).status_code == 403


def test_large_requests_are_refused(client):
    assert client.post("/api/feedback", json={"source": "shop", "rating": 5, "comment": "x" * 70000}).status_code == 413


def test_orders_need_sign_in(client):
    assert client.post("/api/orders", json=order_body()).status_code == 401


def test_office_needs_owner(client, customer):
    for path in ("summary", "orders", "books", "feedback", "records", "sales.csv", "assistant/tools"):
        assert client.get(f"/api/office/{path}").status_code == 401, path
        assert customer.get(f"/api/office/{path}").status_code == 403, path
    assert customer.patch("/api/office/books/treasure-island", json={"price": 1}).status_code == 403


def test_nobody_can_register_as_owner(client):
    r = client.post("/api/auth/register", json={"name": "x", "email": "x@example.com", "grown_up": True,
                                                "password": "long-password-1", "role": "owner"})
    assert r.status_code == 422


def test_registration_needs_a_grown_up_and_a_long_password(client):
    base = {"name": "x", "email": "x@example.com", "password": "long-password-1", "grown_up": True}
    assert client.post("/api/auth/register", json={**base, "grown_up": False}).status_code == 422
    assert client.post("/api/auth/register", json={**base, "password": "short"}).status_code == 422


def test_cookie_is_http_only_and_logout_ends_every_session(customer):
    token = customer.cookies.get("starlight_session")
    r = customer.post("/api/auth/login", json={"email": "amina@example.com", "password": "long-password-1"})
    assert "HttpOnly" in r.headers["set-cookie"] and "SameSite=lax" in r.headers["set-cookie"]
    customer.post("/api/auth/logout")
    with make_client() as thief:
        thief.cookies.set("starlight_session", token)
        assert thief.get("/api/auth/me").json()["user"] is None


def test_forged_cookie_is_ignored(client):
    import jwt
    client.cookies.set("starlight_session", jwt.encode({"sub": "1", "ver": 0, "exp": 9999999999}, "x" * 40, "HS256"))
    assert client.get("/api/auth/me").json()["user"] is None


def test_login_is_rate_limited(client):
    codes = [client.post("/api/auth/login", json={"email": "a@b.co", "password": "nope"}).status_code for _ in range(12)]
    assert codes[0] == 401 and codes[-1] == 429


def test_customers_cannot_touch_each_others_orders(customer):
    order = customer.post("/api/orders", json=order_body()).json()
    with make_client() as other:
        other.post("/api/auth/register", json={"name": "B", "email": "b@example.com",
                                               "password": "long-password-2", "grown_up": True})
        assert other.get("/api/orders").json()["orders"] == []
        assert other.post(f"/api/orders/{order['id']}/cancel").status_code == 404


def test_production_requires_a_secret(monkeypatch):
    import pytest
    from app import config
    monkeypatch.setenv("BOOKSHOP_ENV", "production")
    monkeypatch.setenv("BOOKSHOP_SECRET_KEY", "short")
    with pytest.raises(RuntimeError):
        config.load_settings()
    monkeypatch.setenv("BOOKSHOP_SECRET_KEY", "s" * 40)
    assert config.load_settings().allow_demo_payments is False


def test_example_settings_file_reads_cleanly(monkeypatch):
    import os

    from app import config

    names = [line.split("=")[0] for line in (config.ROOT / ".env.example").read_text().splitlines()
             if line and not line.startswith("#")]
    for name in names:
        monkeypatch.delenv(name, raising=False)
    config._load_dotenv(config.ROOT / ".env.example")
    values = {name: os.environ.pop(name) for name in names}
    assert values["BOOKSHOP_ENV"] == "development" and values["HEDERA_KEY_TYPE"] == "ecdsa"
    assert values["MPESA_CALLBACK_TOKEN"] == "" and values["BOOKSHOP_PUBLIC_URL"] == "http://localhost:8000"
    assert not any("#" in v for v in values.values())
