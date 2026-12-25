import re
from typing import Any
from urllib.parse import quote_plus
import httpx


async def search_learning_resources(query: str, max_articles: int = 4) -> dict[str, Any]:
    """
    Lightweight live web resource lookup for Focus Mode (no extra API keys required).
    Queries Wikipedia OpenSearch + DuckDuckGo Instant Answer API and returns
    clickable articles, YouTube study links, and related topics.
    """
    clean_query = query.strip()[:140]
    articles: list[dict[str, str]] = []
    related_topics: list[str] = []

    headers = {"User-Agent": "DOIT-AI-FocusAgent/1.0 (https://github.com/doit-ai)"}

    async with httpx.AsyncClient(timeout=8.0, headers=headers, follow_redirects=True) as client:
        # 1. Wikipedia OpenSearch for reliable concept/documentation articles
        try:
            wiki_resp = await client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "opensearch",
                    "search": clean_query,
                    "limit": max_articles,
                    "namespace": 0,
                    "format": "json",
                },
            )
            if wiki_resp.status_code == 200:
                data = wiki_resp.json()
                if isinstance(data, list) and len(data) >= 4:
                    titles, descs, urls = data[1], data[2], data[3]
                    for title, desc, url in zip(titles, descs, urls):
                        if title and url:
                            articles.append(
                                {
                                    "title": str(title),
                                    "snippet": str(desc or f"Overview and fundamentals of {title}"),
                                    "url": str(url),
                                    "source": "Wikipedia",
                                }
                            )
                            related_topics.append(str(title))
        except Exception:
            pass

        # 2. DuckDuckGo Instant Answer API for official docs & related topics
        try:
            ddg_resp = await client.get(
                "https://api.duckduckgo.com/",
                params={"q": clean_query, "format": "json", "no_html": 1, "skip_disambig": 1},
            )
            if ddg_resp.status_code == 200:
                ddg = ddg_resp.json()
                if ddg.get("AbstractURL") and ddg.get("Heading"):
                    if not any(a["url"] == ddg["AbstractURL"] for a in articles):
                        articles.insert(
                            0,
                            {
                                "title": str(ddg["Heading"]),
                                "snippet": str(ddg.get("AbstractText") or "")[:180],
                                "url": str(ddg["AbstractURL"]),
                                "source": str(ddg.get("AbstractSource") or "Web"),
                            },
                        )
                for item in (ddg.get("RelatedTopics") or [])[:5]:
                    if isinstance(item, dict) and item.get("FirstURL") and item.get("Text"):
                        txt = re.sub(r"\s+", " ", str(item["Text"])).strip()
                        short_title = txt.split(" - ")[0][:80]
                        if len(articles) < max_articles + 2:
                            articles.append(
                                {
                                    "title": short_title,
                                    "snippet": txt[:160],
                                    "url": str(item["FirstURL"]),
                                    "source": "Web",
                                }
                            )
                        if short_title not in related_topics:
                            related_topics.append(short_title)
        except Exception:
            pass

    # Always provide high-signal curated search links (YouTube tutorials + web deep dives)
    encoded = quote_plus(clean_query)
    videos = [
        {
            "title": f"{clean_query} — Full Tutorial & Walkthrough",
            "url": f"https://www.youtube.com/results?search_query={encoded}+tutorial+explained",
            "source": "YouTube",
        },
        {
            "title": f"{clean_query} — Practice Problems & Examples",
            "url": f"https://www.youtube.com/results?search_query={encoded}+practice+examples",
            "source": "YouTube",
        },
    ]

    if not articles:
        articles.append(
            {
                "title": f"Explore guides & docs for {clean_query}",
                "snippet": "Curated web search for tutorials, reference docs, and examples.",
                "url": f"https://duckduckgo.com/?q={encoded}+guide+tutorial",
                "source": "Web Search",
            }
        )

    return {
        "query": clean_query,
        "articles": articles[:max_articles],
        "videos": videos,
        "related_topics": related_topics[:5],
    }
