# Starlight Bookshop

A children's bookshop with three connected interfaces and one Python backend.

| Address | Who | What |
|---|---|---|
| `/play` | Children | A 3D bookshop: constellation dome, crystal chandelier, 8 genre shelves, books that open, tables, seats, a quiet garden, toys, and Ollie the owl |
| `/shop` | Customers | Browse by shelf, basket, grown-up account, pick-up or delivery, payment, order history, reviews |
| `/office` | Owner | Sales, orders, stock, feedback, anonymous kids'-room activity, tamper-evident records, AI assistant |

## Start it on your computer

You need Python 3.11 or newer (tested on 3.13) and a current browser.

```bash
cd starlight-bookshop
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python -m app.manage create-owner --email you@example.com
python run.py
```

Open http://localhost:8000. Sign in at `/office` with the account you just made.
No API keys are needed to try it: the shop runs with demo payments, catalogue-search answers
from Ollie, and a local record book.

## Playing in the 3D room

| To | Do this |
|---|---|
| Look around | Drag |
| Walk | W A S D or arrow keys, the on-screen pad on phones, or click the floor |
| Stroll past every shelf | Scroll, or use the shelf buttons |
| Read a book | Click it; turn pages with the buttons, a click on the page, or the arrow keys |
| Move a book | Drag a book that is lying on a table or the floor |
| Sit | Click a chair, bean bag or the garden tent |
| Stars | "Look up" or the telescope, then click a constellation |

"I want this" puts a book in the wish basket, which the shop shows on the same device, so a
grown-up can check out. Books left on tables are remembered on that device.

## What the technologies do

- **Python / FastAPI** backend, **SQLite** database, **Three.js** 3D (no build step, no CDN).
- **Sign-in**: Argon2 password hashes, HttpOnly cookies, customer and owner roles, rate limits.
- **RAG** (`app/rag.py`): BM25 search over the live catalogue picks the books first. It is keyword
  search with synonyms, not a vector database.
- **LLM** (`app/librarian.py`): with an `ANTHROPIC_API_KEY`, Claude writes the reply using only the
  retrieved books. Email addresses and long numbers are stripped before sending. Without a key,
  or if the service fails, Ollie answers from search results alone.
- **MCP** (`app/mcp_server.py`): the shop's reports as Model Context Protocol tools. The office
  assistant uses them, and so can any MCP client.
- **Hedera** (`app/ledger.py`): every order, payment and stock change goes into a hash chain.
  With Hedera set up, each hash (no customer data) is published to a consensus topic.

### Connect an MCP client (for example Claude Desktop)

```json
{
  "mcpServers": {
    "starlight-bookshop": {
      "command": "/full/path/to/starlight-bookshop/.venv/bin/python",
      "args": ["-m", "app.mcp_server"],
      "cwd": "/full/path/to/starlight-bookshop",
      "env": { "PYTHONPATH": "/full/path/to/starlight-bookshop" }
    }
  }
}
```

Tools are read-only unless you add `"BOOKSHOP_MCP_ALLOW_WRITES": "1"` (adds restocking).
They never return customer names or contacts. Anyone who can run this can read your sales.

## Switching on the real services

Copy `.env.example` to `.env`, then:

1. **AI**: set `ANTHROPIC_API_KEY`. Usage is billed by Anthropic.
2. **Hedera**: create a testnet account at https://portal.hedera.com, set the operator ID, key and
   key type, run `python -m app.manage hedera-create-topic`, add the topic ID, restart.
3. **M-Pesa**: create an app at https://developer.safaricom.co.ke, set the `MPESA_*` values and an
   `https://` `BOOKSHOP_PUBLIC_URL`. The server confirms every payment with Safaricom before it
   marks an order paid. Test fully in the sandbox first.

## Before real customers use it

- [ ] **Replace the sample data.** Titles marked "Starlight sample title" are invented. All prices and
      stock numbers are placeholders. Check every summary and age range.
- [ ] Set `BOOKSHOP_ENV=production` and a long `BOOKSHOP_SECRET_KEY` (this turns demo payments off).
      Start with a fresh data folder so no test orders remain.
- [ ] Serve it over **HTTPS** behind a reverse proxy (Caddy, nginx or your host's). The proxy must
      pass the original `Host` header (nginx: `proxy_set_header Host $host;`) or sign-in and orders are
      refused. Set `FORWARDED_ALLOW_IPS` to the proxy's address so rate limits see real visitor addresses.
- [ ] Try M-Pesa, Hedera and the AI with your own accounts.
- [ ] Back up daily: `python -m app.manage backup backups/shop-DATE.db`
- [ ] Publish a privacy notice, terms and a refund policy, and check your duties under Kenya's
      Data Protection Act, including those about children.
- [ ] Have someone independent review security.

### Docker

```bash
docker build -t starlight .
docker run -d -p 127.0.0.1:8000:8000 -v starlight-data:/data --env-file .env starlight
```
Docker reads `.env` literally, so remove the comments after values in the file you pass to it.

## Known limits

- Run **one server process**. Stock locking and rate limits live in memory. A single small shop is
  fine; many branches would need PostgreSQL and a shared rate limiter (not built or tested here).
- No password-reset emails, order emails, tax invoices or courier integration. To reset the owner's
  password, run `create-owner` again with the same email.
- M-Pesa refunds are made by hand; the office records that you did it.
- The 3D room draws every title. It was checked with about 140; thousands would need paging.
- A hash chain on your own server shows careless or partial edits. Someone with full database access
  could rebuild it, which is why the independent Hedera copy matters. "Verify" beside a record
  compares it with Hedera.
- The 3D room needs WebGL. The shop works without it.

## Tests

```bash
pip install -r requirements-dev.txt
pytest
```

## Layout

```
app/        config, database, orders, payments, ledger, search, AI, MCP, web routes
web/kids/   the 3D room (sky, chandelier, room, books, furniture, controls, hands)
web/shop/   storefront        web/office/  back office        web/hub/  entrance page
web/shared/ cover art, basket, owl chat       web/vendor/  Three.js and fonts (licences included)
tests/      backend tests
```
# Starlight-Bookshop
