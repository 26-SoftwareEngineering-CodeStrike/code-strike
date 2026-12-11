import os
import json
from functools import lru_cache

from pydantic import BaseModel, ConfigDict, Field

DEFAULT_PERIOD_TIMES: dict[str, list[str]] = {
    "1": ["08:00", "08:45"],
    "2": ["08:55", "09:40"],
    "3": ["10:00", "10:45"],
    "4": ["10:55", "11:40"],
    "5": ["14:00", "14:45"],
    "6": ["14:55", "15:40"],
    "7": ["16:00", "16:45"],
    "8": ["16:55", "17:40"],
    "9": ["19:00", "19:45"],
    "10": ["19:55", "20:40"],
    "11": ["20:50", "21:35"],
    "12": ["21:40", "22:25"],
}


def _parse_period_times(raw: str | None, semester_start_date: str | None) -> dict[str, list[str]]:
    """Parse PERIOD_TIMES JSON, falling back to 1-12 defaults only when unset/blank."""
    if raw is None or not raw.strip():
        if semester_start_date:
            return {k: list(v) for k, v in DEFAULT_PERIOD_TIMES.items()}
        return {}
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


class Settings(BaseModel):
    model_config = ConfigDict(frozen=True)

    app_name: str = Field(default="CodeStrike API", min_length=1)
    app_env: str = Field(default="development", min_length=1)
    api_prefix: str = Field(default="/api/v1", pattern=r"^/api/v\d+$")
    log_level: str = Field(default="INFO", min_length=1)
    enable_docs: bool = True
    database_url: str | None = None
    token_ttl_seconds: int = Field(default=86400, ge=60)
    email_code_ttl_seconds: int = Field(default=600, ge=60)
    email_code_max_attempts: int = Field(default=5, ge=1)
    email_code_cooldown_seconds: int = Field(default=60, ge=1)
    auth_max_attempts: int = Field(default=10, ge=1)
    auth_window_seconds: int = Field(default=900, ge=1)
    # Registration is limited per client address, not per account. A campus NAT puts a whole
    # classroom behind one address, so the cap is sized for a lab session rather than for one
    # student, while still bounding automated account creation from a single source.
    register_max_attempts: int = Field(default=50, ge=1)
    register_window_seconds: int = Field(default=900, ge=1)
    # X-Real-IP is honoured only when the socket peer is one of these addresses or networks.
    # An empty list means no header is ever trusted, so a client cannot forge its identity.
    trusted_proxies: list[str] = Field(default_factory=list)
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None
    smtp_starttls: bool = True
    semester_start_date: str | None = None
    period_times: dict[str, list[str]] = Field(default_factory=dict)
    cors_origins: list[str] = Field(default_factory=list)

    @classmethod
    def from_environment(cls) -> "Settings":
        return cls(
            app_name=os.getenv("APP_NAME", "CodeStrike API"),
            app_env=os.getenv("APP_ENV", "development"),
            api_prefix=os.getenv("API_PREFIX", "/api/v1"),
            log_level=os.getenv("LOG_LEVEL", "INFO"),
            enable_docs=os.getenv("ENABLE_DOCS", "true").lower() in {"1", "true", "yes"},
            database_url=os.getenv("DATABASE_URL") or None,
            token_ttl_seconds=int(os.getenv("TOKEN_TTL_SECONDS", "86400")),
            email_code_ttl_seconds=int(os.getenv("EMAIL_CODE_TTL_SECONDS", "600")),
            email_code_max_attempts=int(os.getenv("EMAIL_CODE_MAX_ATTEMPTS", "5")),
            email_code_cooldown_seconds=int(os.getenv("EMAIL_CODE_COOLDOWN_SECONDS", "60")),
            auth_max_attempts=int(os.getenv("AUTH_MAX_ATTEMPTS", "10")),
            auth_window_seconds=int(os.getenv("AUTH_WINDOW_SECONDS", "900")),
            register_max_attempts=int(os.getenv("REGISTER_MAX_ATTEMPTS", "50")),
            register_window_seconds=int(os.getenv("REGISTER_WINDOW_SECONDS", "900")),
            trusted_proxies=[x.strip() for x in os.getenv("TRUSTED_PROXIES", "").split(",") if x.strip()],
            smtp_host=os.getenv("SMTP_HOST") or None,
            smtp_port=int(os.getenv("SMTP_PORT", "587")),
            smtp_username=os.getenv("SMTP_USERNAME") or None,
            smtp_password=os.getenv("SMTP_PASSWORD") or None,
            smtp_from=os.getenv("SMTP_FROM") or None,
            smtp_starttls=os.getenv("SMTP_STARTTLS", "true").lower() in {"1", "true", "yes"},
            semester_start_date=os.getenv("SEMESTER_START_DATE") or None,
            period_times=_parse_period_times(
                os.getenv("PERIOD_TIMES"), os.getenv("SEMESTER_START_DATE") or None
            ),
            cors_origins=[x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip()],
        )


@lru_cache
def get_settings() -> Settings:
    return Settings.from_environment()

