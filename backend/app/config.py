from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """App settings, read from environment variables or a .env file (prefix THINGLY_)."""

    model_config = SettingsConfigDict(env_prefix="THINGLY_", env_file=".env", extra="ignore")

    # SQLite for local dev; swap for postgresql+psycopg://... when hosted.
    database_url: str = "sqlite:///./thingly.db"

    # Single-user local mode: every request acts as this user until real auth lands.
    local_mode: bool = True
    local_user_email: str = "local@localhost"

    ollama_url: str = "http://localhost:11434"
    chat_model: str = "qwen3:14b"
    embed_model: str = "nomic-embed-text"

    cors_origins: list[str] = ["http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
