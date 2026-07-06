"""arXiv fetching via Atom API. xml.etree only — no feedparser/lxml."""
import asyncio
import time
import xml.etree.ElementTree as ET
from typing import Optional

import httpx

from ..errors import APIError

_ATOM_NS = "http://www.w3.org/2005/Atom"
_ARXIV_NS = "http://arxiv.org/schemas/atom"

USER_AGENT = (
    "Tesserasera/0.1 (local research tool; contact: jwmoon@hanyang.ac.kr)"
)
ARXIV_API = "https://export.arxiv.org/api/query"
MIN_INTERVAL = 1.0  # seconds between requests

_last_request_time: float = 0.0
_rate_lock = asyncio.Lock()


async def _rate_limit():
    """Enforce at least MIN_INTERVAL between arXiv requests."""
    global _last_request_time
    async with _rate_lock:
        now = time.monotonic()
        wait = MIN_INTERVAL - (now - _last_request_time)
        if wait > 0:
            await asyncio.sleep(wait)
        _last_request_time = time.monotonic()


def _text(el: Optional[ET.Element]) -> Optional[str]:
    if el is None:
        return None
    return (el.text or "").strip() or None


def _parse_entry(entry: ET.Element) -> dict:
    def find(tag: str, ns: str = _ATOM_NS) -> Optional[ET.Element]:
        return entry.find(f"{{{ns}}}{tag}")

    def findall(tag: str, ns: str = _ATOM_NS) -> list[ET.Element]:
        return entry.findall(f"{{{ns}}}{tag}")

    arxiv_id_raw = _text(find("id")) or ""
    # Normalize: https://arxiv.org/abs/1602.05629v3 → 1602.05629
    arxiv_id = arxiv_id_raw.split("/abs/")[-1].split("v")[0].strip()

    title = (_text(find("title")) or "").replace("\n", " ").strip()
    abstract = (_text(find("summary")) or "").replace("\n", " ").strip()

    authors_els = findall("author")
    authors_full_list = []
    for a in authors_els:
        name_el = a.find(f"{{{_ATOM_NS}}}name")
        if name_el is not None and name_el.text:
            authors_full_list.append(name_el.text.strip())

    if len(authors_full_list) == 1:
        authors_short = authors_full_list[0]
    elif len(authors_full_list) == 2:
        authors_short = f"{authors_full_list[0]} and {authors_full_list[1]}"
    elif len(authors_full_list) > 2:
        authors_short = f"{authors_full_list[0]} et al."
    else:
        authors_short = "Unknown"

    # Published year
    published = _text(find("published")) or ""
    year: Optional[int] = None
    if published and len(published) >= 4:
        try:
            year = int(published[:4])
        except ValueError:
            pass

    source_url = f"https://arxiv.org/abs/{arxiv_id}"

    return {
        "id": arxiv_id,
        "source_type": "arxiv",
        "source_url": source_url,
        "title": title,
        "authors": authors_short,
        "authors_full": ", ".join(authors_full_list),
        "year": year,
        "abstract": abstract or None,
    }


async def fetch_arxiv(arxiv_id: str) -> dict:
    """Fetch paper metadata from arXiv Atom API. Raises APIError on failure."""
    await _rate_limit()
    params = {"id_list": arxiv_id, "max_results": "1"}
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                ARXIV_API,
                params=params,
                headers={"User-Agent": USER_AGENT},
            )
    except httpx.TimeoutException:
        raise APIError(503, "ARXIV_UNREACHABLE", "arXiv request timed out", retryable=True)
    except httpx.RequestError as exc:
        raise APIError(503, "ARXIV_UNREACHABLE", f"arXiv unreachable: {exc}", retryable=True)

    if resp.status_code == 429:
        raise APIError(503, "ARXIV_UNREACHABLE", "arXiv rate limit exceeded", retryable=True)
    if resp.status_code >= 500:
        raise APIError(503, "ARXIV_UNREACHABLE", f"arXiv server error: {resp.status_code}", retryable=True)
    if resp.status_code >= 400:
        raise APIError(503, "ARXIV_UNREACHABLE", f"arXiv returned {resp.status_code}", retryable=True)

    try:
        root = ET.fromstring(resp.text)
    except ET.ParseError as exc:
        raise APIError(503, "ARXIV_UNREACHABLE", f"arXiv XML parse error: {exc}", retryable=True)

    entries = root.findall(f"{{{_ATOM_NS}}}entry")
    if not entries:
        raise APIError(404, "ARXIV_NOT_FOUND", f"Paper {arxiv_id!r} not found on arXiv", retryable=False)

    # Check for arXiv "not found" sentinel (title == "Error")
    entry = entries[0]
    title_el = entry.find(f"{{{_ATOM_NS}}}title")
    if title_el is not None and title_el.text and title_el.text.strip() == "Error":
        raise APIError(404, "ARXIV_NOT_FOUND", f"Paper {arxiv_id!r} not found on arXiv", retryable=False)

    return _parse_entry(entry)
