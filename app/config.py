"""Settings, read once from environment variables (and an optional .env file)."""
from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip()
        if value[:1] in {'"', "'"} and value.find(value[0], 1) > 0:
            value = value[1:value.find(value[0], 1)]
        else:  # an unquoted value ends where a comment begins
            value = "" if value.startswith("#") else value.split(" #", 1)[0].strip()
        os.environ.setdefault(key.strip(), value)


def _flag(name: str, default: bool) -> bool:
    value = os.environ.get(name)
    if value is None or value == "":
        return default
    return value.lower() in {"1", "true", "yes", "on"}


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, "") or default


@dataclass(frozen=True)
class Settings:
    env: str
    data_dir: Path
    database_url: str
    secret_key: str
    shop_name: str
    currency: str
    timezone: str
    public_url: str
    allow_demo_payments: bool
    # AI
    anthropic_api_key: str
    llm_model: str
    # Hedera
    hedera_network: str
    hedera_operator_id: str
    hedera_operator_key: str
    hedera_topic_id: str
    hedera_key_type: str
    # M-Pesa (Safaricom Daraja)
    mpesa_env: str
    mpesa_consumer_key: str
    mpesa_consumer_secret: str
    mpesa_shortcode: str
    mpesa_passkey: str
    mpesa_callback_token: str

    @property
    def production(self) -> bool:
        return self.env == "production"

    @property
    def llm_enabled(self) -> bool:
        return bool(self.anthropic_api_key)

    @property
    def hedera_enabled(self) -> bool:
        return bool(self.hedera_operator_id and self.hedera_operator_key and self.hedera_topic_id)

    @property
    def mpesa_enabled(self) -> bool:
        return bool(
            self.mpesa_consumer_key and self.mpesa_consumer_secret and self.mpesa_shortcode
            and self.mpesa_passkey and self.mpesa_callback_token
            and self.public_url.startswith("https://")
        )


def load_settings() -> Settings:
    _load_dotenv(ROOT / ".env")
    env = _env("BOOKSHOP_ENV", "development").lower()
    data_dir = Path(_env("BOOKSHOP_DATA_DIR", str(ROOT / "data"))).resolve()
    data_dir.mkdir(parents=True, exist_ok=True)

    secret = _env("BOOKSHOP_SECRET_KEY")
    if env == "production":
        if len(secret) < 32:
            raise RuntimeError("BOOKSHOP_SECRET_KEY must be set to at least 32 characters in production.")
    elif not secret:
        key_file = data_dir / "dev_secret.key"
        if not key_file.exists():
            key_file.write_text(secrets.token_hex(32))
            key_file.chmod(0o600)
        secret = key_file.read_text().strip()

    return Settings(
        env=env,
        data_dir=data_dir,
        database_url=_env("BOOKSHOP_DATABASE_URL", f"sqlite:///{data_dir / 'bookshop.db'}"),
        secret_key=secret,
        shop_name=_env("BOOKSHOP_NAME", "Starlight Bookshop"),
        currency=_env("BOOKSHOP_CURRENCY", "KES"),
        timezone=_env("BOOKSHOP_TIMEZONE", "Africa/Nairobi"),
        public_url=_env(
            "BOOKSHOP_PUBLIC_URL",
            _env("RENDER_EXTERNAL_URL", "http://localhost:8000"),
        ).rstrip("/"),
        allow_demo_payments=_flag("BOOKSHOP_ALLOW_DEMO_PAYMENTS", env != "production"),
        anthropic_api_key=_env("ANTHROPIC_API_KEY"),
        llm_model=_env("BOOKSHOP_LLM_MODEL", "claude-haiku-5-5"),
        hedera_network=_env("HEDERA_NETWORK", "testnet").lower(),
        hedera_operator_id=_env("HEDERA_OPERATOR_ID"),
        hedera_operator_key=_env("HEDERA_OPERATOR_KEY"),
        hedera_topic_id=_env("HEDERA_TOPIC_ID"),
        hedera_key_type=_env("HEDERA_KEY_TYPE", "ecdsa").lower(),
        mpesa_env=_env("MPESA_ENV", "sandbox").lower(),
        mpesa_consumer_key=_env("MPESA_CONSUMER_KEY"),
        mpesa_consumer_secret=_env("MPESA_CONSUMER_SECRET"),
        mpesa_shortcode=_env("MPESA_SHORTCODE"),
        mpesa_passkey=_env("MPESA_PASSKEY"),
        mpesa_callback_token=_env("MPESA_CALLBACK_TOKEN"),
    )


settings = load_settings()
