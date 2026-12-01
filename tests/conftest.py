import os
import tempfile

# Point the app at a throwaway folder, with no real keys, before it is imported.
os.environ["BOOKSHOP_DATA_DIR"] = tempfile.mkdtemp(prefix="bookshop-test-")
for name in ("ANTHROPIC_API_KEY", "HEDERA_OPERATOR_ID", "HEDERA_OPERATOR_KEY", "HEDERA_TOPIC_ID",
             "MPESA_CONSUMER_KEY", "BOOKSHOP_DATABASE_URL", "BOOKSHOP_ENV", "BOOKSHOP_OWNER_EMAIL"):
    os.environ[name] = ""

import pytest
from fastapi.testclient import TestClient

from app import security, setup_shop
from app.config import settings
from app.db import Base, engine
from app.main import app

HEAD = {"X-Bookshop": "1"}


@pytest.fixture(autouse=True)
def fresh_shop():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    setup_shop.seed_catalogue()
    security._hits.clear()
    yield


@pytest.fixture
def configure():
    """Change settings for one test."""
    before = {}

    def apply(**values):
        for key, value in values.items():
            before.setdefault(key, getattr(settings, key))
            object.__setattr__(settings, key, value)

    yield apply
    for key, value in before.items():
        object.__setattr__(settings, key, value)


def make_client():
    return TestClient(app, headers=HEAD)


@pytest.fixture
def client():
    with make_client() as c:
        yield c


@pytest.fixture
def customer():
    with make_client() as c:
        r = c.post("/api/auth/register", json={"name": "Amina", "email": "amina@example.com",
                                               "password": "long-password-1", "grown_up": True})
        assert r.status_code == 201, r.text
        yield c


@pytest.fixture
def owner():
    setup_shop.save_owner("owner@example.com", "owner-password-123")
    with make_client() as c:
        r = c.post("/api/auth/login", json={"email": "owner@example.com", "password": "owner-password-123"})
        assert r.status_code == 200, r.text
        yield c
