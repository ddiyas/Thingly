"""Read-only Notion import: list pages the integration can see, convert their blocks to markdown.

Uses the public Notion API with an internal integration token. The user shares the pages they want
with the integration in Notion; Thingly can only ever read those."""

import asyncio
import hashlib

import httpx

API = "https://api.notion.com/v1"
VERSION = "2022-06-28"
MAX_DEPTH = 4


class NotionError(Exception):
    pass


def rich_text(parts: list[dict]) -> str:
    out = []
    for p in parts or []:
        text = p.get("plain_text", "")
        if not text:
            continue
        a = p.get("annotations", {})
        if a.get("code"):
            text = f"`{text}`"
        if a.get("bold"):
            text = f"**{text}**"
        if a.get("italic"):
            text = f"*{text}*"
        if a.get("strikethrough"):
            text = f"~~{text}~~"
        href = p.get("href")
        if href:
            text = f"[{text}]({href})"
        out.append(text)
    return "".join(out)


def page_title(page: dict) -> str:
    for prop in page.get("properties", {}).values():
        if prop.get("type") == "title":
            return rich_text(prop.get("title", [])).strip() or "Untitled"
    return "Untitled"


class NotionClient:
    def __init__(self, token: str, transport: httpx.AsyncBaseTransport | None = None):
        self.token = token
        self.transport = transport

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            base_url=API,
            transport=self.transport,
            timeout=30,
            headers={"Authorization": f"Bearer {self.token}", "Notion-Version": VERSION},
        )

    async def _request(self, client: httpx.AsyncClient, method: str, url: str, **kw) -> dict:
        for attempt in range(5):
            r = await client.request(method, url, **kw)
            if r.status_code == 429:  # rate limited: about 3 requests a second
                await asyncio.sleep(float(r.headers.get("Retry-After", 1 + attempt)))
                continue
            if r.status_code in (401, 403):
                raise NotionError("Notion rejected the token. Check it, and that pages are shared with it.")
            if r.status_code >= 400:
                raise NotionError(f"Notion returned {r.status_code}: {r.text[:200]}")
            return r.json()
        raise NotionError("Notion kept rate-limiting the request; try again in a minute.")

    async def me(self) -> dict:
        async with self._client() as c:
            return await self._request(c, "GET", "/users/me")

    async def search_pages(self, query: str = "", limit: int = 100) -> list[dict]:
        pages, cursor = [], None
        async with self._client() as c:
            while len(pages) < limit:
                body = {"filter": {"property": "object", "value": "page"}, "page_size": 100}
                if query:
                    body["query"] = query
                if cursor:
                    body["start_cursor"] = cursor
                data = await self._request(c, "POST", "/search", json=body)
                for p in data.get("results", []):
                    if p.get("archived") or p.get("in_trash"):
                        continue
                    pages.append(
                        {
                            "id": p["id"],
                            "title": page_title(p),
                            "url": p.get("url", ""),
                            "last_edited": p.get("last_edited_time", ""),
                        }
                    )
                if not data.get("has_more"):
                    break
                cursor = data.get("next_cursor")
        return pages[:limit]

    async def page(self, page_id: str) -> dict:
        async with self._client() as c:
            return await self._request(c, "GET", f"/pages/{page_id}")

    async def _children(self, c: httpx.AsyncClient, block_id: str) -> list[dict]:
        blocks, cursor = [], None
        while True:
            params = {"page_size": 100} | ({"start_cursor": cursor} if cursor else {})
            data = await self._request(c, "GET", f"/blocks/{block_id}/children", params=params)
            blocks.extend(data.get("results", []))
            if not data.get("has_more"):
                return blocks
            cursor = data.get("next_cursor")

    async def page_markdown(self, page_id: str) -> str:
        async with self._client() as c:
            lines = await self._render(c, page_id, depth=0)
        text = "\n".join(lines)
        while "\n\n\n" in text:
            text = text.replace("\n\n\n", "\n\n")
        return text.strip() + "\n"

    async def _render(self, c: httpx.AsyncClient, block_id: str, depth: int) -> list[str]:
        out: list[str] = []
        number = 0
        indent = "  " * depth if depth else ""
        for b in await self._children(c, block_id):
            t = b.get("type", "")
            data = b.get(t, {}) if isinstance(b.get(t), dict) else {}
            text = rich_text(data.get("rich_text", []))
            number = number + 1 if t == "numbered_list_item" else 0
            line = {
                "paragraph": text,
                "heading_1": f"# {text}",
                "heading_2": f"## {text}",
                "heading_3": f"### {text}",
                "bulleted_list_item": f"{indent}- {text}",
                "numbered_list_item": f"{indent}{number}. {text}",
                "to_do": f"{indent}- [{'x' if data.get('checked') else ' '}] {text}",
                "quote": f"> {text}",
                "callout": f"> {text}",
                "toggle": f"{indent}- {text}",
                "code": f"```{data.get('language', '')}\n{text}\n```",
                "divider": "---",
                "equation": f"$${data.get('expression', '')}$$",
                "child_page": f"[[{data.get('title', 'Untitled')}]]",
                "bookmark": data.get("url", ""),
                "link_preview": data.get("url", ""),
            }.get(t)
            if line is None:
                continue  # images, files, embeds, databases: not text, skipped
            is_list = t in ("bulleted_list_item", "numbered_list_item", "to_do", "toggle")
            out.append(line)
            if not is_list:
                out.append("")
            if b.get("has_children") and t not in ("child_page", "child_database") and depth < MAX_DEPTH:
                out.extend(await self._render(c, b["id"], depth + 1 if is_list else depth))
        # Only the top level ends with a blank line; nested list items stay attached to their parent.
        if depth == 0 and out and out[-1] != "":
            out.append("")
        while depth and out and out[-1] == "":
            out.pop()
        return out


def digest(markdown: str) -> str:
    return hashlib.sha256(markdown.encode()).hexdigest()
