from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.main import app
from app.models.schemas import DraftPlan, DraftTaskItem


def _override_user() -> AuthenticatedUser:
    return AuthenticatedUser(id="user-doc-1", email="doc@doit.ai", name="Doc Tester")


def test_document_plan_rejects_unsupported_file_type():
    app.dependency_overrides[get_current_user] = _override_user
    try:
        client = TestClient(app)
        resp = client.post(
            "/api/plans/from-document",
            files={"file": ("script.sh", b"echo hi", "text/plain")},
            data={"available_minutes": "90"},
        )
        assert resp.status_code == 400
        assert "Unsupported document type" in resp.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_document_plan_returns_validated_draft_plan():
    app.dependency_overrides[get_current_user] = _override_user
    mock_res = {
        "job_id": "job_vision_123",
        "extracted_summary": "Complete Assignment 3 on OS Scheduling",
        "draft_plan": DraftPlan(
            title="OS Assignment 3",
            goal="Complete Assignment 3 on OS Scheduling",
            available_minutes=90,
            tasks=[
                DraftTaskItem(title="Read prompt & rubric", description="", estimated_minutes=15, priority="high", sort_order=0),
                DraftTaskItem(title="Implement Round Robin simulator", description="", estimated_minutes=45, priority="high", sort_order=1),
                DraftTaskItem(title="Write analysis table", description="", estimated_minutes=30, priority="medium", sort_order=2),
            ],
        ),
    }
    try:
        with patch(
            "app.api.routes.SarvamClient.extract_document_plan",
            new=AsyncMock(return_value=mock_res),
        ):
            client = TestClient(app)
            resp = client.post(
                "/api/plans/from-document",
                files={"file": ("assignment.pdf", b"%PDF-1.4 fake", "application/pdf")},
                data={"available_minutes": "90", "language": "en-IN"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["job_id"] == "job_vision_123"
            assert data["draft_plan"]["title"] == "OS Assignment 3"
            assert len(data["draft_plan"]["tasks"]) == 3
    finally:
        app.dependency_overrides.clear()
