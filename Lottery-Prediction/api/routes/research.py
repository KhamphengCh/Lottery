"""
/api/research — Internet search for prediction intelligence.

Default provider: DuckDuckGo (free, no API key required).
Optional provider: SerpAPI (better results, requires API key set in Settings).

Endpoints:
  POST /api/research/search  — search for lottery results for a specific date
  GET  /api/research/trends  — community intelligence (hot numbers, tips)
  GET  /api/research/status  — whether the feature is enabled
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from api.core.state import app_state

router = APIRouter(prefix="/research", tags=["Research"])


# ── Helpers ───────────────────────────────────────────────────────────────────

def _setting(key: str, default: str = "") -> str:
    """Read a single setting from DB (returns default if missing)."""
    if not app_state.db_connected:
        return default
    try:
        with app_state.db.get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT value FROM app_settings WHERE key = %s", (key,))
                row = cur.fetchone()
                return row[0] if row and row[0] is not None else default
    except Exception:
        return default


# ── Language filter — block Chinese, Japanese, Korean results ─────────────────

_CJK_RE = re.compile(
    "[" 
    "一-鿿"   # CJK Unified Ideographs (Chinese)
    "぀-ヿ"   # Hiragana + Katakana (Japanese)
    "가-힯"   # Hangul syllables (Korean)
    "㐀-䶿"   # CJK Extension A
    "]",
    re.UNICODE,
)


def _is_allowed_language(text: str) -> bool:
    """Return True if the text is NOT predominantly Chinese/Japanese/Korean."""
    if not text:
        return True
    cjk_chars = len(_CJK_RE.findall(text))
    # Reject if more than 15% of characters are CJK
    return cjk_chars / max(len(text), 1) < 0.15


# DuckDuckGo regions — English, Thai, Lao, French
_DDG_REGIONS = [
    "wt-wt",  # worldwide/English fallback (also finds Lao sites)
    "th-th",  # Thailand — Thai language
    "fr-fr",  # France — French
    "us-en",  # USA — English
]


# ── Search providers ──────────────────────────────────────────────────────────

def _search_duckduckgo(queries: List[str], max_results: int = 5) -> List[dict]:
    """Search using DuckDuckGo (free, no key required).
    Results are filtered to English, Thai, Lao, and French only.
    """
    try:
        from duckduckgo_search import DDGS
    except ImportError:
        raise RuntimeError(
            "duckduckgo_search is not installed. "
            "Run: pip install duckduckgo-search --break-system-packages"
        )

    results = []
    seen_urls: set = set()

    with DDGS() as ddgs:
        for region in _DDG_REGIONS:
            for q in queries:
                try:
                    for r in ddgs.text(q, region=region, max_results=max_results):
                        url     = r.get("href", "")
                        title   = r.get("title", "")
                        snippet = r.get("body", "")
                        if url in seen_urls:
                            continue
                        # Skip results that are primarily CJK languages
                        if not _is_allowed_language(title) or not _is_allowed_language(snippet):
                            continue
                        seen_urls.add(url)
                        results.append({
                            "title":   title,
                            "url":     url,
                            "snippet": snippet,
                            "source":  "duckduckgo",
                            "query":   q,
                            "trust":   _classify_trust(url),
                        })
                except Exception:
                    continue

    return results


def _search_serpapi(queries: List[str], api_key: str, max_results: int = 5) -> List[dict]:
    """Search using SerpAPI (requires API key)."""
    import urllib.request, urllib.parse, json as _json

    results = []
    seen_urls: set = set()

    for q in queries:
        try:
            params = urllib.parse.urlencode({
                "q": q, "api_key": api_key, "num": max_results,
                "hl": "lo", "gl": "la",
            })
            url = f"https://serpapi.com/search.json?{params}"
            with urllib.request.urlopen(url, timeout=10) as resp:
                data = _json.loads(resp.read())
            for r in data.get("organic_results", [])[:max_results]:
                link    = r.get("link", "")
                title   = r.get("title", "")
                snippet = r.get("snippet", "")
                if link in seen_urls:
                    continue
                if not _is_allowed_language(title) or not _is_allowed_language(snippet):
                    continue
                seen_urls.add(link)
                results.append({
                    "title":   title,
                    "url":     link,
                    "snippet": snippet,
                    "source":  "serpapi",
                    "query":   q,
                    "trust":   _classify_trust(link),
                })
        except Exception:
            continue

    return results


def _classify_trust(url: str) -> str:
    """Assign a trust level based on the URL domain."""
    url_lower = url.lower()
    high_trust   = ["laopl.com", "vientianetimes", "laopdr", "gov.la", "nlma.la"]
    medium_trust = ["kapook", "sanook", "mthai", "news", "journal"]
    if any(d in url_lower for d in high_trust):
        return "high"
    if any(d in url_lower for d in medium_trust):
        return "medium"
    if "facebook.com" in url_lower or "instagram.com" in url_lower:
        return "low"
    return "medium"


def _build_queries(date_str: Optional[str], sources: dict) -> List[str]:
    """Build search queries for the given date.
    Uses English, Thai, Lao, and French terms only.
    """
    label = date_str or datetime.now().strftime("%d/%m/%Y")
    queries = []

    if sources.get("official"):
        queries.append(f"Lao lottery result {label}")
        queries.append(f"ຜົນຫວຍລາວ {label}")

    if sources.get("news"):
        queries.append(f"lao lotto result {label}")
        queries.append(f"หวยลาว ผล {label}")
        queries.append(f"loterie lao résultat {label}")

    if sources.get("facebook"):
        queries.append(f"Lao lottery {label} site:facebook.com")

    if sources.get("telegram"):
        queries.append(f"lao lottery {label} telegram")

    if sources.get("community"):
        queries.append(f"ຫວຍລາວ {label} prediction tips")

    return queries[:6]  # cap at 6 queries to stay fast


def _build_trend_queries() -> List[str]:
    """Build queries for community intelligence / trend analysis.
    English, Thai, Lao, and French only.
    """
    return [
        "Lao lottery hot numbers prediction",
        "ຫວຍລາວ ຄາດ ເລກ tips",
        "หวยลาว เลขเด็ด ทีเด็ด",
        "lao lotto winning strategy tips",
        "loterie lao numéros chanceux",
    ]


# ── Schemas ───────────────────────────────────────────────────────────────────

class SearchRequest(BaseModel):
    date: Optional[str] = None          # DD/MM/YYYY or YYYY-MM-DD
    custom_query: Optional[str] = None  # override queries entirely
    max_results: int = 5


class SearchResult(BaseModel):
    title: str
    url: str
    snippet: str
    source: str
    query: str
    trust: str   # "high" | "medium" | "low"


class SearchResponse(BaseModel):
    searched_at: str
    date_queried: Optional[str]
    provider: str
    queries: List[str]
    results: List[SearchResult]
    warning: Optional[str] = None


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/search", response_model=SearchResponse)
def search_lottery_results(body: SearchRequest):
    """
    Search the internet for Lao lottery results.
    Results are filtered to English, Thai, Lao, and French only.
    """
    provider = _setting("research_provider", "duckduckgo")
    api_key  = _setting("research_api_key", "")
    enabled  = _setting("research_enabled", "true").lower() == "true"

    if not enabled:
        raise HTTPException(status_code=403, detail="Internet Research is disabled in Settings.")

    sources = {
        "official":  _setting("source_official",  "true") == "true",
        "facebook":  _setting("source_facebook",  "true") == "true",
        "telegram":  _setting("source_telegram",  "true") == "true",
        "news":      _setting("source_news",      "true") == "true",
        "community": _setting("source_community", "true") == "true",
    }

    # Normalize date format
    date_str = body.date
    if date_str:
        for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
            try:
                dt = datetime.strptime(date_str, fmt)
                date_str = dt.strftime("%d/%m/%Y")
                break
            except ValueError:
                continue

    if body.custom_query:
        queries = [body.custom_query]
    else:
        queries = _build_queries(date_str, sources)

    warning = None
    try:
        if provider == "serpapi" and api_key:
            raw = _search_serpapi(queries, api_key, body.max_results)
        else:
            if provider == "serpapi" and not api_key:
                warning = "SerpAPI key not configured — falling back to DuckDuckGo."
            raw = _search_duckduckgo(queries, body.max_results)
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Search failed: {exc}")

    return SearchResponse(
        searched_at  = datetime.utcnow().isoformat(),
        date_queried = date_str,
        provider     = provider if (provider == "serpapi" and api_key) else "duckduckgo",
        queries      = queries,
        results      = [SearchResult(**r) for r in raw],
        warning      = warning,
    )


@router.get("/trends", response_model=SearchResponse)
def get_lottery_trends(max_results: int = 5):
    """
    Search for community intelligence to support predictions.
    Returns trending discussions, hot numbers, and community tips.
    Results are filtered to English, Thai, Lao, and French only.
    """
    provider = _setting("research_provider", "duckduckgo")
    api_key  = _setting("research_api_key", "")
    enabled  = _setting("research_enabled", "true").lower() == "true"

    if not enabled:
        raise HTTPException(status_code=403, detail="Internet Research is disabled in Settings.")

    queries = _build_trend_queries()

    warning = None
    try:
        if provider == "serpapi" and api_key:
            raw = _search_serpapi(queries, api_key, max_results)
        else:
            if provider == "serpapi" and not api_key:
                warning = "SerpAPI key not configured — falling back to DuckDuckGo."
            raw = _search_duckduckgo(queries, max_results)
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Search failed: {exc}")

    return SearchResponse(
        searched_at  = datetime.utcnow().isoformat(),
        date_queried = None,
        provider     = provider if (provider == "serpapi" and api_key) else "duckduckgo",
        queries      = queries,
        results      = [SearchResult(**r) for r in raw],
        warning      = warning,
    )


@router.get("/status")
def research_status():
    """Return whether Internet Research is enabled and which provider is active."""
    enabled  = _setting("research_enabled", "true").lower() == "true"
    provider = _setting("research_provider", "duckduckgo")
    api_key  = _setting("research_api_key", "")
    return {
        "enabled":          enabled,
        "provider":         provider,
        "api_key_set":      bool(api_key),
        "active_provider":  provider if (provider == "serpapi" and api_key) else "duckduckgo",
        "languages":        ["English", "Thai", "Lao", "French"],
    }
