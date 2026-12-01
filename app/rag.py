"""Retrieval over the live catalogue (the "R" in RAG).

BM25 ranking with a little query expansion. It runs locally, needs no model download and
always reflects current stock. For a very large catalogue, swap `search` for a vector index.
"""
from __future__ import annotations

import math
import re
from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from .catalog_seed import GENRES
from .db import Book

STOP = set("a an and are about any at be book books but by can could do for from give have i im is it like "
           "likes love me my of on or please read reading she he they some something stories story that the "
           "them there this to want wants what which with would year years old you your am recommend find "
           "show looking aged age child kid kids".split())

SYNONYMS = {
    "space": ["stars", "planet", "moon", "solar"], "star": ["space", "constellation"],
    "scary": ["spooky", "mystery"], "spooky": ["mystery"], "funny": ["silly", "nonsense", "giggles"],
    "detective": ["clue", "mystery"], "dragon": ["magic", "fairy"], "magic": ["wizard", "fairy", "wish"],
    "pirate": ["ship", "treasure", "sea"], "ocean": ["sea", "island", "coast"], "africa": ["african", "swahili"],
    "kenya": ["african", "nairobi", "lamu"], "dinosaur": ["fossil", "ancient"], "experiment": ["science", "test"],
    "bedtime": ["gentle", "rabbit", "poem"], "horse": ["farm"], "pet": ["animal"], "rhyme": ["poem"],
    "dog": ["hound"], "robot": ["engineering", "invention"], "brave": ["courage", "adventure"],
}

_NUMBER_WORDS = {w: i for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen".split())}


def _stem(word: str) -> str:
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def tokens(text: str) -> list[str]:
    return [_stem(w) for w in re.findall(r"[a-z]+", text.lower()) if w not in STOP and len(w) > 1]


def wanted_age(query: str) -> int | None:
    q = query.lower()
    for word, number in _NUMBER_WORDS.items():
        q = re.sub(rf"\b{word}\b(?=[\s-]*(year|yr))", str(number), q)
    match = (re.search(r"\b(\d{1,2})[\s-]*(?:years?|yrs?)\b", q)
             or re.search(r"\b(?:i am|i'm|im|age|aged)\s+(\d{1,2})\b", q))
    age = int(match.group(1)) if match else None
    return age if age is not None and 1 <= age <= 17 else None


def _document(book: Book, genre_name: str) -> list[str]:
    heavy = f"{book.title} {book.title} {genre_name} {genre_name} {book.tags} {book.tags}"
    return tokens(f"{heavy} {book.author} {book.summary} {book.why}")


def search(db: Session, query: str, limit: int = 6, genre: str | None = None,
           age: int | None = None) -> list[Book]:
    statement = select(Book).where(Book.active)
    if genre:
        statement = statement.where(Book.genre == genre)
    books = db.scalars(statement).all()
    age = age or wanted_age(query)
    if age:
        books = [b for b in books if b.age_min - 1 <= age <= b.age_max + 1]
    if not books:
        return []

    names = {g["id"]: g["name"] for g in GENRES}
    docs = [_document(b, names.get(b.genre, b.genre)) for b in books]
    average = sum(map(len, docs)) / len(docs)
    frequency = Counter(t for d in docs for t in set(d))

    terms: dict[str, float] = {}
    for term in tokens(query):
        terms[term] = 1.0
        for extra in SYNONYMS.get(term, []):
            terms.setdefault(_stem(extra), 0.4)

    scored = []
    for book, doc in zip(books, docs):
        counts, score = Counter(doc), 0.0
        for term, weight in terms.items():
            tf = counts.get(term, 0)
            if tf:
                idf = math.log(1 + (len(docs) - frequency[term] + 0.5) / (frequency[term] + 0.5))
                score += weight * idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * len(doc) / average))
        if score > 0:
            scored.append((score + (0.15 if book.stock else 0), book.title, book))
    scored.sort(key=lambda row: (-row[0], row[1]))
    if not scored and not terms and age:  # "I am seven" with nothing else
        return sorted(books, key=lambda b: (b.stock == 0, abs((b.age_min + b.age_max) / 2 - age)))[:limit]
    return [row[2] for row in scored[:limit]]
