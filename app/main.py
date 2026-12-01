"""The web application: API, the three interfaces and security headers."""
from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import ledger, setup_shop
from .config import ROOT, settings
from .db import init_db
from .routes import office, public

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
WEB = ROOT / "web"
MAX_BODY = 64 * 1024

CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
       "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; "
       "frame-ancestors 'none'")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    setup_shop.seed_catalogue()
    setup_shop.owner_from_environment()
    stop = threading.Event()
    ledger.start_anchor_worker(stop)
    yield
    stop.set()


app = FastAPI(title=settings.shop_name, lifespan=lifespan,
              docs_url=None if settings.production else "/api/docs", redoc_url=None,
              openapi_url=None if settings.production else "/api/openapi.json")


@app.middleware("http")
async def protect(request: Request, call_next):
    path = request.url.path
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        length = request.headers.get("content-length")
        if length is None or not length.isdigit() or int(length) > MAX_BODY:
            return JSONResponse({"detail": "Request is too large or has no length."}, 413)
        if not path.startswith("/api/payments/mpesa/callback/"):
            # Cross-site pages cannot send this header without permission, which is never given.
            origin = request.headers.get("origin")
            same = not origin or urlsplit(origin).netloc == request.headers.get("host")
            if request.headers.get("x-bookshop") != "1" or not same:
                return JSONResponse({"detail": "Blocked: request did not come from the bookshop."}, 403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if not path.startswith("/api/docs"):
        response.headers["Content-Security-Policy"] = CSP
    if settings.public_url.startswith("https://"):
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    else:
        response.headers.setdefault("Cache-Control", "no-cache")
    return response


app.include_router(public.router)
app.include_router(office.router)


def _page(folder: str):
    def serve():
        return FileResponse(WEB / folder / "index.html")
    return serve


for route, folder in {"/": "hub", "/play": "kids", "/shop": "shop", "/office": "office"}.items():
    app.add_api_route(route, _page(folder), methods=["GET"], include_in_schema=False)

app.mount("/static", StaticFiles(directory=WEB), name="static")
