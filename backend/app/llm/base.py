"""One interface for every model backend (Ollama now; Claude, llama.cpp CPU builds later),
so callers never depend on a specific provider."""

from collections.abc import AsyncIterator
from typing import Protocol


class LLMProvider(Protocol):
    name: str

    async def health(self) -> dict:
        """Return {"ok": bool, ...details}. Must not raise."""
        ...

    async def chat(self, messages: list[dict], model: str | None = None) -> str: ...

    def stream_chat(self, messages: list[dict], model: str | None = None) -> AsyncIterator[str]:
        """Yield the reply in pieces as the model produces them."""
        ...

    async def chat_json(self, messages: list[dict], schema: dict, model: str | None = None) -> dict:
        """Reply constrained to the JSON schema, parsed."""
        ...

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]: ...
