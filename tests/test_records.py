import base64
import json
from types import SimpleNamespace

import httpx2
import pytest
from sqlalchemy import select, text

from app import ledger
from app.db import LedgerEntry, SessionLocal, engine
from helpers import order_body


def verify():
    with SessionLocal() as db:
        return ledger.verify(db)


def tamper(sql):
    with engine.begin() as db:
        db.execute(text(sql))


def test_clean_records_verify(customer):
    customer.post("/api/orders", json=order_body(method="demo"))
    result = verify()
    assert result["ok"], result["problems"]


def test_changed_order_total_is_noticed(customer):
    customer.post("/api/orders", json=order_body())
    tamper("update orders set total = 1")
    assert any("differs from its record" in p for p in verify()["problems"])


def test_quiet_stock_change_is_noticed():
    tamper("update books set stock = stock - 1 where id = 'treasure-island'")
    assert any("Treasure Island" in p for p in verify()["problems"])


def test_edited_record_is_noticed(customer):
    customer.post("/api/orders", json=order_body())
    tamper("update ledger set payload = replace(payload, '850', '8') where seq = 2")
    assert any("edited" in p for p in verify()["problems"])


def test_deleted_order_and_record_are_noticed(customer):
    customer.post("/api/orders", json=order_body())
    customer.post("/api/orders", json=order_body())
    tamper("delete from ledger where seq = 2")
    assert any("missing" in p for p in verify()["problems"])
    tamper("delete from order_items")
    tamper("delete from orders")
    assert any("missing from the orders table" in p for p in verify()["problems"])


class FakePublisher:
    def __init__(self, fail_after=99):
        self.sent, self.fail_after = [], fail_after

    def publish(self, message):
        if len(self.sent) >= self.fail_after:
            raise RuntimeError("network down")
        self.sent.append(message)
        return len(self.sent)


def test_anchoring_publishes_hashes_only_and_retries(customer, configure):
    configure(hedera_topic_id="0.0.1234")
    customer.post("/api/orders", json=order_body())
    flaky = FakePublisher(fail_after=1)
    assert ledger.anchor_pending(flaky) == 1
    with SessionLocal() as db:
        assert [e.anchor_status for e in db.scalars(select(LedgerEntry).order_by(LedgerEntry.seq))] == ["anchored", "failed"]
    good = FakePublisher()
    assert ledger.anchor_pending(good) == 1
    assert set(json.loads(good.sent[0])) == {"app", "seq", "hash"}
    assert "amina" not in "".join(flaky.sent + good.sent)


def test_mirror_node_comparison(configure):
    configure(hedera_topic_id="0.0.1234")
    ledger.anchor_pending(FakePublisher())
    with SessionLocal() as db:
        entry = db.get(LedgerEntry, 1)

    def mirror(message):
        encoded = base64.b64encode(message.encode()).decode()
        return httpx2.Client(transport=httpx2.MockTransport(lambda r: httpx2.Response(200, json={"message": encoded})))

    assert ledger.check_anchor(entry, mirror(ledger.anchor_message(entry)))["match"]
    assert not ledger.check_anchor(entry, mirror('{"hash":"other"}'))["match"]


def test_hedera_sdk_calls_match_the_installed_sdk(configure, monkeypatch):
    """No network: the real SDK builds the client; only the final send is replaced."""
    import hiero_sdk_python as hedera

    key = hedera.PrivateKey.generate_ed25519()
    configure(hedera_operator_id="0.0.1001", hedera_operator_key=key.to_string_raw(), hedera_key_type="ed25519",
              hedera_topic_id="0.0.2002")
    seen = {}

    def execute(self, client, timeout=None, **_):
        seen["message"], seen["topic"] = self.message, str(self.topic_id)
        return SimpleNamespace(status=hedera.ResponseCode.SUCCESS, topic_sequence_number=7)

    monkeypatch.setattr(hedera.TopicMessageSubmitTransaction, "execute", execute)
    assert ledger.HederaPublisher().publish("hello") == 7
    assert seen == {"message": "hello", "topic": "0.0.2002"}


@pytest.mark.parametrize("kind", ["ecdsa", "ed25519"])
@pytest.mark.parametrize("encoding", ["raw", "der"])
def test_hedera_keys_are_read_as_the_right_type(configure, kind, encoding):
    import hiero_sdk_python as hedera

    key = getattr(hedera.PrivateKey, f"generate_{kind}")()
    text_form = key.to_string_raw() if encoding == "raw" else key.to_string_der()
    configure(hedera_operator_key=text_form, hedera_key_type=kind)
    assert ledger.hedera_key().public_key().to_string_raw() == key.public_key().to_string_raw()


def test_owner_commands(configure, monkeypatch, tmp_path, capsys):
    import sys

    import hiero_sdk_python as hedera

    from app import manage

    key = hedera.PrivateKey.generate_ecdsa()
    configure(hedera_operator_id="0.0.1001", hedera_operator_key=key.to_string_raw(), hedera_key_type="ecdsa")
    monkeypatch.setattr(hedera.TopicCreateTransaction, "execute",
                        lambda self, client, timeout=None, **_: SimpleNamespace(
                            status=hedera.ResponseCode.SUCCESS, topic_id="0.0.5005"))
    monkeypatch.setattr(sys, "argv", ["manage", "hedera-create-topic"])
    manage.main()
    assert "HEDERA_TOPIC_ID=0.0.5005" in capsys.readouterr().out

    monkeypatch.setattr(sys, "argv", ["manage", "backup", str(tmp_path / "copy.db")])
    manage.main()
    assert (tmp_path / "copy.db").stat().st_size > 0

    monkeypatch.setattr(sys, "argv", ["manage", "verify"])
    with pytest.raises(SystemExit) as done:
        manage.main()
    assert done.value.code == 0
