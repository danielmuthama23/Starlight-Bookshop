"""Safaricom M-Pesa (Daraja API) "STK push" payments."""
from __future__ import annotations

import base64
import re
from datetime import datetime
from zoneinfo import ZoneInfo

import httpx2 as httpx

from .config import settings


class PaymentError(Exception):
    pass


def normalise_phone(raw: str) -> str:
    """Return a Kenyan mobile number as 2547XXXXXXXX or 2541XXXXXXXX."""
    digits = re.sub(r"[\s\-()+]", "", raw or "")
    if digits.startswith("0"):
        digits = "254" + digits[1:]
    if not re.fullmatch(r"254[17]\d{8}", digits):
        raise PaymentError("Enter a Kenyan mobile number, for example 0712 345 678.")
    return digits


class Daraja:
    def __init__(self, client: httpx.Client | None = None) -> None:
        host = "api" if settings.mpesa_env == "production" else "sandbox"
        self.base = f"https://{host}.safaricom.co.ke"
        self.client = client or httpx.Client(timeout=30)

    def _token(self) -> str:
        r = self.client.get(f"{self.base}/oauth/v1/generate", params={"grant_type": "client_credentials"},
                            auth=(settings.mpesa_consumer_key, settings.mpesa_consumer_secret))
        r.raise_for_status()
        return r.json()["access_token"]

    def _signed(self) -> dict:
        stamp = datetime.now(ZoneInfo("Africa/Nairobi")).strftime("%Y%m%d%H%M%S")
        raw = f"{settings.mpesa_shortcode}{settings.mpesa_passkey}{stamp}"
        return {"BusinessShortCode": settings.mpesa_shortcode,
                "Password": base64.b64encode(raw.encode()).decode(), "Timestamp": stamp}

    def _post(self, path: str, body: dict) -> dict:
        try:
            r = self.client.post(f"{self.base}{path}", json=body,
                                 headers={"Authorization": f"Bearer {self._token()}"})
            r.raise_for_status()
            return r.json()
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            raise PaymentError("M-Pesa could not be reached. Please try again.") from exc

    def stk_push(self, phone: str, amount: int, reference: str) -> str:
        callback = f"{settings.public_url}/api/payments/mpesa/callback/{settings.mpesa_callback_token}"
        data = self._post("/mpesa/stkpush/v1/processrequest", {
            **self._signed(), "TransactionType": "CustomerPayBillOnline", "Amount": amount,
            "PartyA": phone, "PartyB": settings.mpesa_shortcode, "PhoneNumber": phone,
            "CallBackURL": callback, "AccountReference": reference[:12], "TransactionDesc": "Books",
        })
        if str(data.get("ResponseCode")) != "0" or not data.get("CheckoutRequestID"):
            raise PaymentError(data.get("errorMessage") or "M-Pesa did not accept the request.")
        return data["CheckoutRequestID"]

    def stk_query(self, checkout_id: str) -> str:
        """Ask Safaricom directly. Returns 'paid', 'failed' or 'pending'."""
        try:
            data = self._post("/mpesa/stkpushquery/v1/query",
                              {**self._signed(), "CheckoutRequestID": checkout_id})
        except PaymentError:
            return "pending"
        code = data.get("ResultCode")
        if code is None:
            return "pending"
        return "paid" if str(code) == "0" else "failed"
