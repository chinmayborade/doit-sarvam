from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.main import app


def _override_user() -> AuthenticatedUser:
    return AuthenticatedUser(id="user-prism-1", email="prism@doit.ai", name="Prism Tester")


def test_prism_analyze_task_returns_calibrated_probabilities():
    app.dependency_overrides[get_current_user] = _override_user
    mock_response = {
        "answers": {
            "needs_breakdown": {"type": "noul", "noul": 0.88},
            "risk_level": {
                "type": "score",
                "score": 3.4,
                "legend": {"0": "very_low", "1": "low", "2": "moderate", "3": "high", "4": "very_high"},
            },
            "likely_friction": {
                "type": "choice",
                "choice": "overwhelm",
                "probabilities": {"overwhelm": 0.82, "ambiguity": 0.12, "other": 0.06},
            },
        }
    }
    try:
        with patch("app.api.routes.SarvamClient.decide", new=AsyncMock(return_value=mock_response)):
            client = TestClient(app)
            resp = client.post(
                "/api/prism/analyze-task",
                json={
                    "title": "Finish entire system design prep",
                    "estimated_minutes": 180,
                    "priority": "high",
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["model"] == "sarvam-prism"
            assert data["risk_label"] == "high"
            assert data["needs_breakdown"] is True
            assert data["needs_breakdown_probability"] == 0.88
            assert data["friction_type"] == "overwhelm"
            assert data["friction_probability"] == 0.82
    finally:
        app.dependency_overrides.clear()


def test_prism_triage_blocker_classifies_root_cause():
    app.dependency_overrides[get_current_user] = _override_user
    mock_response = {
        "answers": {
            "blocker_category": {
                "type": "choice",
                "choice": "task_complexity",
                "probabilities": {"task_complexity": 0.91, "lack_of_time": 0.06, "other": 0.03},
            },
            "needs_replan": {"type": "noul", "noul": 0.94},
            "urgency": {
                "type": "score",
                "score": 2.2,
                "legend": {"0": "low", "1": "moderate", "2": "high", "3": "critical"},
            },
        }
    }
    try:
        with patch("app.api.routes.SarvamClient.decide", new=AsyncMock(return_value=mock_response)):
            client = TestClient(app)
            resp = client.post(
                "/api/prism/triage-blocker",
                json={
                    "task_title": "Solve DP problems",
                    "blocker_note": "Yaar ye problem bahut complex lag raha hai, samajh nahi aa raha",
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["blocker_category"] == "task_complexity"
            assert data["blocker_probability"] == 0.91
            assert data["needs_replan"] is True
            assert data["urgency_label"] == "high"
    finally:
        app.dependency_overrides.clear()
