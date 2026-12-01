"""Start the bookshop:  python run.py   (then open http://localhost:8000)"""
import os

import uvicorn

if __name__ == "__main__":
    # One worker on purpose: stock locking and rate limits live in this process.
    uvicorn.run("app.main:app", host=os.environ.get("HOST", "127.0.0.1"),
                port=int(os.environ.get("PORT", "8000")), workers=1,
                proxy_headers=True, forwarded_allow_ips=os.environ.get("FORWARDED_ALLOW_IPS", "127.0.0.1"))
