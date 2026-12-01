"""Request shapes. Anything outside these limits is rejected before it reaches the shop."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class Register(Strict):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(max_length=254, pattern=EMAIL)
    password: str = Field(min_length=10, max_length=128)
    grown_up: Literal[True]


class Login(Strict):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)


class Line(Strict):
    book_id: str = Field(max_length=80)
    qty: int = Field(ge=1, le=10)


class Checkout(Strict):
    items: list[Line] = Field(min_length=1, max_length=30)
    payment_method: Literal["pay_at_shop", "mpesa", "demo"]
    delivery_method: Literal["pickup", "delivery"]
    phone: str = Field(default="", max_length=20)
    address: str = Field(default="", max_length=300)
    idempotency_key: str = Field(min_length=16, max_length=64, pattern=r"^[A-Za-z0-9\-]+$")


class NewFeedback(Strict):
    source: Literal["kids", "shop"]
    book_id: str | None = Field(default=None, max_length=80)
    rating: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=1000)


class Event(Strict):
    kind: Literal["visit", "open", "pick", "table", "wish", "return", "sit", "play", "ask"]
    book_id: str | None = Field(default=None, max_length=80)


class Events(Strict):
    visit: str = Field(min_length=8, max_length=40, pattern=r"^[A-Za-z0-9\-]+$")
    events: list[Event] = Field(min_length=1, max_length=50)


class Question(Strict):
    question: str = Field(min_length=1, max_length=1000)
    audience: Literal["kids", "shop"] = "kids"


class BookEdit(Strict):
    price: int | None = Field(default=None, ge=1, le=1_000_000)
    stock: int | None = Field(default=None, ge=0, le=100_000)
    active: bool | None = None


class NewBook(Strict):
    title: str = Field(min_length=1, max_length=160)
    author: str = Field(min_length=1, max_length=120)
    genre: str = Field(max_length=32)
    age_min: int = Field(ge=0, le=17)
    age_max: int = Field(ge=0, le=18)
    price: int = Field(ge=1, le=1_000_000)
    stock: int = Field(ge=0, le=100_000)
    summary: str = Field(min_length=10, max_length=1200)
    why: str = Field(default="", max_length=600)
    question: str = Field(default="", max_length=300)
    tags: str = Field(default="", max_length=300)

    @field_validator("age_max")
    @classmethod
    def ages_in_order(cls, value, info):
        if value < info.data.get("age_min", 0):
            raise ValueError("The oldest age must not be below the youngest.")
        return value


class OrderAction(Strict):
    action: Literal["mark_paid", "complete", "cancel", "mark_refunded", "check_payment"]


class ToolCall(Strict):
    name: str = Field(max_length=60)
    arguments: dict = Field(default_factory=dict)
