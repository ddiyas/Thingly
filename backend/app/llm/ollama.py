import json
from collections.abc import AsyncIterator

import httpx

from app.config import get_settings


class OllamaProvider:
    name = "ollama"

    def __init__(self, base_url: str | None = None, timeout: float = 120.0):
        s = get_settings()
        self.base_url = (base_url or s.ollama_url).rstrip("/")
        self.chat_model = s.chat_model
        self.embed_model = s.embed_model
        self.timeout = timeout

    async def health(self) -> dict:
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                r = await client.get(f"{self.base_url}/api/tags")
                r.raise_for_status()
            installed = {m["name"] for m in r.json().get("models", [])}

            def has(model: str) -> bool:
                return model in installed or f"{model}:latest" in installed

            return {
                "ok": True,
                "chat_model": self.chat_model,
                "chat_model_installed": has(self.chat_model),
                "embed_model": self.embed_model,
                "embed_model_installed": has(self.embed_model),
            }
        except (httpx.HTTPError, ValueError) as e:
            return {"ok": False, "error": f"{type(e).__name__}: {e}"}

    async def chat(self, messages: list[dict], model: str | None = None) -> str:
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            r = await client.post(
                f"{self.base_url}/api/chat",
                json={"model": model or self.chat_model, "messages": messages, "stream": False},
            )
            r.raise_for_status()
        return r.json()["message"]["content"]

    async def chat_json(self, messages: list[dict], schema: dict, model: str | None = None) -> dict:
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            r = await client.post(
                f"{self.base_url}/api/chat",
                json={
                    "model": model or self.chat_model,
                    "messages": messages,
                    "stream": False,
                    "format": schema,  # Ollama constrains the output to this JSON schema
                    "options": {"temperature": 0.2},
                },
            )
            r.raise_for_status()
        return json.loads(r.json()["message"]["content"])

    async def stream_chat(self, messages: list[dict], model: str | None = None) -> AsyncIterator[str]:
        async with (
            httpx.AsyncClient(timeout=self.timeout) as client,
            client.stream(
                "POST",
                f"{self.base_url}/api/chat",
                json={"model": model or self.chat_model, "messages": messages, "stream": True},
            ) as r,
        ):
            if r.status_code >= 400:
                detail = (await r.aread()).decode(errors="replace")
                raise httpx.HTTPStatusError(
                    f"Ollama returned {r.status_code}: {detail}", request=r.request, response=r
                )
            async for line in r.aiter_lines():
                if not line.strip():
                    continue
                data = json.loads(line)
                # Thinking models put their reasoning in message.thinking; only the answer is shown.
                piece = data.get("message", {}).get("content", "")
                if piece:
                    yield piece
                if data.get("done"):
                    return

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            r = await client.post(
                f"{self.base_url}/api/embed",
                json={"model": model or self.embed_model, "input": texts},
            )
            r.raise_for_status()
        return r.json()["embeddings"]
