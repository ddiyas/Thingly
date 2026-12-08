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

    # Index notes and look for insights in the background (off in tests, which run it explicitly).
    background_worker: bool = True
    # Insight engine: how similar two passages must be to be worth asking the model about,
    # and how many candidate pairs to judge per note.
    insight_min_similarity: float = 0.55
    insight_candidates_per_note: int = 3
    # Thinking partner: how similar a passage from another note must be to be shown to the model.
    partner_min_similarity: float = 0.5


@lru_cache
def get_settings() -> Settings:
    return Settings()
