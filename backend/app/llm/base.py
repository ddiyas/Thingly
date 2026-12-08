"""One interface for every model backend (Ollama now; Claude, llama.cpp CPU builds later),
so callers never depend on a specific provider."""

from typing import Protocol


class LLMProvider(Protocol):
    name: str

    async def health(self) -> dict:
        """Return {"ok": bool, ...details}. Must not raise."""
        ...

    async def chat(self, messages: list[dict], model: str | None = None) -> str: ...

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]: ...
