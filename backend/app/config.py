"""Settings, read from environment variables or a local .env file. See .env.example."""
from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    openai_api_key: SecretStr = SecretStr("")
    openai_model: str = "gpt-6.2-sol"
    openai_base_url: str = ""

    # PostgreSQL connection string. Without it the AI works, but accounts, sync and groups are off.
    database_url: SecretStr = SecretStr("")

    # Clerk's Frontend API address, e.g. https://your-app.clerk.accounts.dev
    clerk_issuer: str = ""
    # When true, only signed-in users can use the AI.
    require_auth: bool = False

    # Comma-separated web addresses that may call this API.
    allowed_origins: str = "http://localhost:3000"

    ai_per_minute: int = 12
    ai_per_day: int = 200
    # Stops a runaway bill: total AI answers per day over all users.
    ai_per_day_total: int = 2000
    pdf_max_mb: int = 40
    pdf_timeout: float = 60

    @property
    def origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
