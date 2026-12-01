"""Owner commands.

    python -m app.manage create-owner --email you@example.com
    python -m app.manage hedera-create-topic
    python -m app.manage verify
    python -m app.manage backup backups/today.db
"""
from __future__ import annotations

import argparse
import getpass
import sqlite3
import sys
from pathlib import Path

from . import ledger, setup_shop
from .config import settings
from .db import SessionLocal, init_db


def create_topic() -> None:
    from hiero_sdk_python import AccountId, Client, ResponseCode, TopicCreateTransaction

    if not (settings.hedera_operator_id and settings.hedera_operator_key):
        sys.exit("Set HEDERA_OPERATOR_ID and HEDERA_OPERATOR_KEY in .env first.")
    client = Client.for_mainnet() if settings.hedera_network == "mainnet" else Client.for_testnet()
    key = ledger.hedera_key()
    client.set_operator(AccountId.from_string(settings.hedera_operator_id), key)
    # submit_key: only this account may write to the topic
    receipt = TopicCreateTransaction(memo="Starlight Bookshop records", submit_key=key.public_key()) \
        .execute(client, timeout=60)
    if receipt.status != ResponseCode.SUCCESS:
        sys.exit(f"Hedera returned {ResponseCode(receipt.status).name}")
    print(f"Topic created. Add this line to .env:\nHEDERA_TOPIC_ID={receipt.topic_id}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    owner = commands.add_parser("create-owner")
    owner.add_argument("--email", required=True)
    commands.add_parser("hedera-create-topic")
    commands.add_parser("verify")
    backup = commands.add_parser("backup")
    backup.add_argument("destination", type=Path)
    args = parser.parse_args()
    init_db()

    if args.command == "create-owner":
        setup_shop.seed_catalogue()
        password = getpass.getpass("Password (12 characters or more): ")
        if password != getpass.getpass("Type it again: "):
            sys.exit("The passwords do not match.")
        try:
            print(f"Owner account {setup_shop.save_owner(args.email, password)}.")
        except ValueError as exc:
            sys.exit(str(exc))
    elif args.command == "hedera-create-topic":
        create_topic()
    elif args.command == "verify":
        with SessionLocal() as db:
            result = ledger.verify(db)
        print(f"{result['entries']} records checked. " + ("All match." if result["ok"] else "PROBLEMS:"))
        for problem in result["problems"]:
            print(" -", problem)
        sys.exit(0 if result["ok"] else 1)
    elif args.command == "backup":
        if not settings.database_url.startswith("sqlite:///"):
            sys.exit("Use your database's own backup tool (for example pg_dump).")
        args.destination.parent.mkdir(parents=True, exist_ok=True)
        source = sqlite3.connect(settings.database_url.removeprefix("sqlite:///"))
        target = sqlite3.connect(args.destination)
        with target:
            source.backup(target)
        source.close()
        target.close()
        print(f"Backup written to {args.destination}")


if __name__ == "__main__":
    main()
