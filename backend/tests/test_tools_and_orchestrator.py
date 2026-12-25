import json
import uuid
from datetime import datetime, timezone
from typing import Any, Optional
import pytest

from app.db.repository import DoitRepository, InvalidTransitionError, NotFoundError
from app.models.schemas import ApprovePlanRequest, DraftTaskItem, TaskCreate
from app.services.orchestrator import AgentOrchestrator
from app.tools.registry import DOIT_TOOL_DEFINITIONS, ToolRegistry


class FakeTableResponse:
    def __init__(self, data: list[dict[str, Any]]):
        self.data = data


class FakeTableQuery:
    def __init__(self, store: list[dict[str, Any]]):
        self.store = store
        self._op = "select"
        self._filters: list[tuple[str, str, Any]] = []
        self._payload: Any = None
        self._limit: Optional[int] = None

    def select(self, *_args):
        self._op = "select"
        return self

    def insert(self, payload: Any):
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload: dict[str, Any]):
        self._op = "update"
        self._payload = payload
        return self

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, key: str, value: Any):
        self._filters.append(("eq", key, value))
        return self

    def neq(self, key: str, value: Any):
        self._filters.append(("neq", key, value))
        return self

    def in_(self, key: str, values: list[Any]):
        self._filters.append(("in", key, values))
        return self

    def order(self, *_args, **_kwargs):
        return self

    def limit(self, n: int):
        self._limit = n
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        for op, key, val in self._filters:
            rv = row.get(key)
            if op == "eq" and rv != val:
                return False
            if op == "neq" and rv == val:
                return False
            if op == "in" and rv not in val:
                return False
        return True

    def execute(self) -> FakeTableResponse:
        if self._op == "insert":
            rows = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted = []
            for r in rows:
                item = dict(r)
                item.setdefault("id", str(uuid.uuid4()))
                item.setdefault("created_at", datetime.now(timezone.utc).isoformat())
                self.store.append(item)
                inserted.append(item)
            return FakeTableResponse(inserted)

        matched = [r for r in self.store if self._matches(r)]

        if self._op == "select":
            if self._limit is not None:
                matched = matched[: self._limit]
            return FakeTableResponse([dict(r) for r in matched])

        if self._op == "update":
            updated = []
            for r in matched:
                r.update(self._payload)
                updated.append(dict(r))
            return FakeTableResponse(updated)

        if self._op == "delete":
            for r in matched:
                self.store.remove(r)
            return FakeTableResponse(matched)

        return FakeTableResponse([])


class FakeSupabaseClient:
    def __init__(self):
        self.tables: dict[str, list[dict[str, Any]]] = {
            "users": [],
            "conversations": [],
            "messages": [],
            "task_plans": [],
            "tasks": [],
            "tool_executions": [],
            "focus_sessions": [],
            "reminders": [],
        }

    def table(self, name: str) -> FakeTableQuery:
        return FakeTableQuery(self.tables[name])


class FakeSarvamClient:
    """Simulates a 2-round tool-calling turn with Sarvam 105B."""

    def __init__(self, responses: list[dict[str, Any]]):
        self._responses = list(responses)

    async def chat_completion(self, **_kwargs) -> dict[str, Any]:
        return self._responses.pop(0)


def test_tool_registry_has_all_11_prd_tools():
    names = {t["function"]["name"] for t in DOIT_TOOL_DEFINITIONS}
    assert names == {
        "create_task",
        "update_task",
        "complete_task",
        "delete_task",
        "get_user_tasks",
        "create_task_plan",
        "start_focus_session",
        "end_focus_session",
        "create_reminder",
        "get_daily_progress",
        "replan_remaining_tasks",
    }


def test_idempotency_prevents_duplicate_task_creation():
    repo = DoitRepository(FakeSupabaseClient())
    registry = ToolRegistry(repo)

    first = registry.execute(
        user_id="user-1",
        tool_name="create_task",
        raw_args={"title": "Write API docs", "estimated_minutes": 30, "idempotency_key": "k-1"},
    )
    second = registry.execute(
        user_id="user-1",
        tool_name="create_task",
        raw_args={"title": "Write API docs", "estimated_minutes": 30, "idempotency_key": "k-1"},
    )

    assert first.ok and second.ok
    assert len(repo.list_tasks("user-1")) == 1


def test_cannot_complete_already_completed_task_or_access_other_users_task():
    repo = DoitRepository(FakeSupabaseClient())
    registry = ToolRegistry(repo)

    task = repo.create_task("user-1", TaskCreate(title="Prep slides", estimated_minutes=20))
    ok_res = registry.execute("user-1", "complete_task", {"task_id": task["id"]})
    assert ok_res.ok

    dup_complete = registry.execute("user-1", "complete_task", {"task_id": task["id"]})
    assert not dup_complete.ok
    assert "already completed" in (dup_complete.error or "").lower()

    cross_user = registry.execute("user-2", "delete_task", {"task_id": task["id"]})
    assert not cross_user.ok


def test_approval_gated_plan_creation_and_replanning_preserves_completed_tasks():
    repo = DoitRepository(FakeSupabaseClient())
    registry = ToolRegistry(repo)

    # 1. Draft plan must NOT create tasks in DB
    draft_out = registry.execute(
        "user-1",
        "create_task_plan",
        {
            "title": "Interview Prep",
            "goal": "Prepare in 2 hours",
            "available_minutes": 120,
            "tasks": [
                {"title": "Review JD", "estimated_minutes": 20, "priority": "high"},
                {"title": "Practice DSA", "estimated_minutes": 60, "priority": "high"},
            ],
        },
    )
    assert draft_out.ok
    assert draft_out.status == "awaiting_approval"
    assert draft_out.draft_plan is not None
    assert len(repo.list_tasks("user-1")) == 0

    # 2. User approves plan -> persists tasks atomically
    saved = repo.save_approved_plan(
        "user-1",
        ApprovePlanRequest(
            title="Interview Prep",
            goal="Prepare in 2 hours",
            available_minutes=120,
            idempotency_key="plan-approve-1",
            tasks=[
                DraftTaskItem(title="Review JD", estimated_minutes=20, priority="high"),
                DraftTaskItem(title="Practice DSA", estimated_minutes=60, priority="high"),
            ],
        ),
    )
    assert len(saved["tasks"]) == 2
    repo.complete_task("user-1", saved["tasks"][0]["id"])

    # 3. Replan remaining tasks -> completed task stays untouched
    replan_out = registry.execute(
        "user-1",
        "replan_remaining_tasks",
        {
            "blocker_category": "task_complexity",
            "blocker_summary": "DP questions took longer",
            "remaining_available_minutes": 60,
            "revised_title": "Revised Interview Sprint",
            "superseded_plan_id": saved["id"],
            "revised_tasks": [
                {"title": "2 easy DP problems", "estimated_minutes": 30, "priority": "high"},
                {"title": "Mock intro pitch", "estimated_minutes": 15, "priority": "medium"},
            ],
        },
    )
    assert replan_out.ok
    assert replan_out.status == "awaiting_approval"
    assert replan_out.data["preserved_completed_count"] == 1

    progress = repo.get_daily_progress("user-1")
    assert progress.total_tasks == 2
    assert progress.completed_tasks == 1
    assert progress.completion_percentage == 50.0


@pytest.mark.asyncio
async def test_orchestrator_runs_tool_loop_and_persists_conversation():
    repo = DoitRepository(FakeSupabaseClient())
    fake_sarvam = FakeSarvamClient(
        [
            {
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": None,
                            "tool_calls": [
                                {
                                    "id": "call_1",
                                    "type": "function",
                                    "function": {
                                        "name": "create_task",
                                        "arguments": json.dumps(
                                            {
                                                "title": "Submit Sarvam hackathon update",
                                                "priority": "high",
                                                "estimated_minutes": 15,
                                            }
                                        ),
                                    },
                                }
                            ],
                        }
                    }
                ]
            },
            {
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": "Done! I added 'Submit Sarvam hackathon update' (15 min, high priority) to your tasks.",
                        }
                    }
                ]
            },
        ]
    )

    orch = AgentOrchestrator(fake_sarvam, repo)  # type: ignore[arg-type]
    resp = await orch.run_turn(
        user_id="user-1",
        user_email="builder@doit.ai",
        user_name="Builder",
        message="Add a 15 min high priority task to submit Sarvam hackathon update",
    )

    assert resp.conversation_id is not None
    assert "Submit Sarvam hackathon update" in resp.reply
    assert len(resp.tool_activities) == 1
    assert resp.tool_activities[0].status == "succeeded"
    assert len(repo.list_tasks("user-1")) == 1
