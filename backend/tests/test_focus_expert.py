from unittest.mock import AsyncMock, MagicMock, patch
from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.main import app


def _override_user() -> AuthenticatedUser:
    return AuthenticatedUser(id="user-focus-1", email="focus@doit.ai", name="Focus Tester")


def test_focus_expert_uses_sarvam_managed_agent_when_available():
    app.dependency_overrides[get_current_user] = _override_user
    mock_ma = MagicMock()
    mock_ma.ask = AsyncMock(return_value=("Managed Agent explanation of LRU cache.", "sess_ma_123"))
    try:
        with patch("app.api.routes.get_managed_agent_service", return_value=mock_ma):
            client = TestClient(app)
            resp = client.post(
                "/api/focus/expert/ask",
                json={
                    "task_title": "Caching strategies",
                    "plan_goal": "Prepare for system design",
                    "question": "Explain LRU cache simply",
                    "language": "hinglish",
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["runtime"] == "sarvam-managed-agent"
            assert data["session_id"] == "sess_ma_123"
            assert "LRU" in data["answer"]
    finally:
        app.dependency_overrides.clear()


def test_focus_expert_falls_back_to_105b_conversations_if_managed_agent_fails():
    app.dependency_overrides[get_current_user] = _override_user
    mock_ma = MagicMock()
    mock_ma.ask = AsyncMock(side_effect=RuntimeError("Managed Agent unavailable"))
    mock_completion = {
        "choices": [
            {
                "message": {
                    "role": "assistant",
                    "content": "Fallback explanation of LRU cache with hash map + doubly linked list.",
                }
            }
        ]
    }
    try:
        with (
            patch("app.api.routes.get_managed_agent_service", return_value=mock_ma),
            patch(
                "app.api.routes.SarvamClient.chat_completion",
                new=AsyncMock(return_value=mock_completion),
            ),
        ):
            client = TestClient(app)
            resp = client.post(
                "/api/focus/expert/ask",
                json={
                    "task_title": "Caching strategies",
                    "question": "Explain LRU cache simply",
                    "language": "hinglish",
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["runtime"] == "sarvam-105b-conversations"
            assert "LRU" in data["answer"]
    finally:
        app.dependency_overrides.clear()


def test_focus_resources_returns_articles_and_youtube_links():
    app.dependency_overrides[get_current_user] = _override_user
    mock_web = {
        "query": "Caching strategies",
        "articles": [
            {
                "title": "Cache replacement policies",
                "url": "https://en.wikipedia.org/wiki/Cache_replacement_policies",
                "source": "Wikipedia",
                "snippet": "Algorithms for managing cache memory.",
            }
        ],
        "videos": [
            {
                "title": "Caching strategies — Full Tutorial & Walkthrough",
                "url": "https://www.youtube.com/results?search_query=Caching+strategies+tutorial",
                "source": "YouTube",
            }
        ],
        "related_topics": ["Cache replacement policies"],
    }
    try:
        with patch(
            "app.api.routes.search_learning_resources",
            new=AsyncMock(return_value=mock_web),
        ):
            client = TestClient(app)
            resp = client.post(
                "/api/focus/expert/resources",
                json={"task_title": "Caching strategies"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert len(data["articles"]) == 1
            assert len(data["videos"]) == 1
            assert data["related_topics"] == ["Cache replacement policies"]
    finally:
        app.dependency_overrides.clear()
