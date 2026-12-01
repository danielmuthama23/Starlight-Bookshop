import json
import os
import sys

import anthropic
import httpx2
import pytest

from app import assistant, librarian, rag
from app.config import ROOT, settings
from app.db import SessionLocal


def find(query, **kw):
    with SessionLocal() as db:
        return [b.id for b in rag.search(db, query, **kw)]


def test_retrieval_finds_the_right_books():
    assert find("pirates and a treasure map")[0] == "treasure-island"
    assert "my-first-walk-among-the-stars" in find("I am 7 and I love space")
    assert find("baobab")[0] == "the-baobab-who-kept-promises"
    assert find("zzzz qqqq") == []


def test_retrieval_respects_age():
    with SessionLocal() as db:
        assert all(b.age_min <= 5 for b in rag.search(db, "stories about animals for a 4 year old"))
    assert rag.wanted_age("I am seven years old") == 7


def test_owl_works_without_a_key(client):
    reply = client.post("/api/librarian", json={"question": "a funny goat in space"}).json()
    assert reply["mode"] == "catalogue" and "eight-planets-and-a-very-curious-goat" in reply["book_ids"]


def fake_model(monkeypatch, module, replies, seen):
    """Real SDK, fake network."""
    def handler(request):
        seen.append(json.loads(request.content))
        content, stop = replies.pop(0)
        return httpx2.Response(200, json={"id": "msg_1", "type": "message", "role": "assistant",
                                          "model": "test", "content": content, "stop_reason": stop,
                                          "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}})

    client = anthropic.Anthropic(api_key="test", http_client=httpx2.Client(transport=httpx2.MockTransport(handler)))
    monkeypatch.setattr(module, "_client", lambda: client)


def test_owl_with_a_model_is_grounded_and_private(client, configure, monkeypatch):
    configure(anthropic_api_key="test")
    seen = []
    text = "Try Treasure Island!\nBOOKS: treasure-island, a-book-that-does-not-exist"
    fake_model(monkeypatch, librarian, [([{"type": "text", "text": text}], "end_turn")], seen)
    reply = client.post("/api/librarian", json={
        "question": "pirate books please, I am sam@example.com 0712345678"}).json()
    assert reply == {"answer": "Try Treasure Island!", "book_ids": ["treasure-island"], "mode": "ai"}
    sent = json.dumps(seen[0])
    assert "sam@example.com" not in sent and "0712345678" not in sent
    assert "<catalogue>" in sent and seen[0]["model"] == settings.llm_model


def test_owl_falls_back_when_the_model_is_down(client, configure, monkeypatch):
    configure(anthropic_api_key="test")
    broken = anthropic.Anthropic(api_key="t", max_retries=0, http_client=httpx2.Client(
        transport=httpx2.MockTransport(lambda r: httpx2.Response(500, json={}))))
    monkeypatch.setattr(librarian, "_client", lambda: broken)
    reply = client.post("/api/librarian", json={"question": "pirates"}).json()
    assert reply["mode"] == "catalogue" and reply["book_ids"]


def test_assistant_uses_mcp_tools(owner, configure, monkeypatch):
    configure(anthropic_api_key="test")
    seen = []
    fake_model(monkeypatch, assistant, [
        ([{"type": "tool_use", "id": "tu_1", "name": "low_stock", "input": {"threshold": 3}}], "tool_use"),
        ([{"type": "text", "text": "Reorder The Coral Island."}], "end_turn")], seen)
    reply = owner.post("/api/office/assistant/ask", json={"question": "What should I reorder?"}).json()
    assert reply == {"mode": "ai", "answer": "Reorder The Coral Island.", "tools_used": ["low_stock"]}
    result = seen[1]["messages"][-1]["content"][0]
    assert result["tool_use_id"] == "tu_1" and "The Coral Island" in result["content"]
    assert {t["name"] for t in seen[0]["tools"]} >= {"sales_summary", "verify_records"}
    assert "restock_book" not in {t["name"] for t in seen[0]["tools"]}


def test_report_buttons_return_data(owner):
    for name in ("sales_summary", "low_stock", "recent_orders", "customer_feedback", "kids_room_activity",
                 "verify_records"):
        r = owner.post("/api/office/assistant/tool", json={"name": name, "arguments": {}}).json()
        assert not r["error"] and isinstance(r["result"], dict), (name, r)
    bad = owner.post("/api/office/assistant/tool", json={"name": "restock_book",
                                                         "arguments": {"book_id": "kidnapped", "copies": 1}})
    assert bad.status_code == 200 and bad.json()["error"]


@pytest.mark.parametrize("writes", [False, True])
def test_mcp_server_over_stdio(writes):
    """Start the server as a real separate process, as Claude Desktop would."""
    import anyio
    from mcp import Client, StdioServerParameters

    env = {**os.environ, "BOOKSHOP_MCP_ALLOW_WRITES": "1" if writes else "0"}
    params = StdioServerParameters(command=sys.executable, args=["-m", "app.mcp_server"], cwd=str(ROOT), env=env)

    async def run():
        async with Client(params) as mcp:
            names = {t.name for t in (await mcp.list_tools()).tools}
            assert ("restock_book" in names) is writes
            found = await mcp.call_tool("search_catalogue", {"query": "pirates"})
            assert "Treasure Island" in found.content[0].text
            if writes:
                done = await mcp.call_tool("restock_book", {"book_id": "kidnapped", "copies": 4})
                assert json.loads(done.content[0].text)["stock"] == 10
            checked = await mcp.call_tool("verify_records", {})
            assert json.loads(checked.content[0].text)["ok"]

    anyio.run(run)
