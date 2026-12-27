from datetime import date, datetime, timezone
from typing import Any, Optional

from app.db.supabase_client import get_supabase_client
from app.models.schemas import (
    ApprovePlanRequest,
    DailyProgressResponse,
    ReminderCreate,
    TaskCreate,
    TaskUpdate,
)

VALID_STATUS_TRANSITIONS: dict[str, set[str]] = {
    "pending": {"in_progress", "completed", "blocked", "cancelled"},
    "in_progress": {"pending", "completed", "blocked", "cancelled"},
    "blocked": {"pending", "in_progress", "completed", "cancelled"},
    "completed": {"pending", "in_progress"},  # allow reopening, reject completing again
    "cancelled": {"pending"},
}


class RepositoryError(Exception):
    pass


class NotFoundError(RepositoryError):
    pass


class InvalidTransitionError(RepositoryError):
    pass


class DoitRepository:
    """
    User-scoped data access layer over Supabase PostgreSQL.
    Every query and mutation enforces user_id ownership.
    """

    def __init__(self, client: Any = None):
        self._client = client

    @property
    def sb(self) -> Any:
        if self._client is None:
            self._client = get_supabase_client()
        return self._client

    # ------------------------------------------------------------------
    # Users
    # ------------------------------------------------------------------
    def ensure_user_profile(self, user_id: str, email: str, name: str = "") -> dict[str, Any]:
        existing = self.sb.table("users").select("*").eq("id", user_id).execute()
        if existing.data:
            return existing.data[0]
        res = (
            self.sb.table("users")
            .insert({"id": user_id, "email": email, "name": name or email.split("@")[0]})
            .execute()
        )
        return res.data[0]

    # ------------------------------------------------------------------
    # Conversations & Messages
    # ------------------------------------------------------------------
    def list_conversations(self, user_id: str, limit: int = 20) -> list[dict[str, Any]]:
        res = (
            self.sb.table("conversations")
            .select("*")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        return res.data or []

    def create_conversation(self, user_id: str, title: str = "New Conversation") -> dict[str, Any]:
        res = (
            self.sb.table("conversations")
            .insert({"user_id": user_id, "title": title[:120]})
            .execute()
        )
        return res.data[0]

    def get_conversation(self, user_id: str, conversation_id: str) -> dict[str, Any]:
        res = (
            self.sb.table("conversations")
            .select("*")
            .eq("id", conversation_id)
            .eq("user_id", user_id)
            .execute()
        )
        if not res.data:
            raise NotFoundError("Conversation not found.")
        conv = res.data[0]
        msgs = (
            self.sb.table("messages")
            .select("*")
            .eq("conversation_id", conversation_id)
            .order("created_at", desc=False)
            .execute()
        )
        conv["messages"] = msgs.data or []
        return conv

    def add_message(
        self,
        conversation_id: str,
        role: str,
        content: str,
        metadata: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        res = (
            self.sb.table("messages")
            .insert(
                {
                    "conversation_id": conversation_id,
                    "role": role,
                    "content": content,
                    "metadata": metadata or {},
                }
            )
            .execute()
        )
        return res.data[0]

    def get_recent_messages(self, conversation_id: str, limit: int = 16) -> list[dict[str, Any]]:
        res = (
            self.sb.table("messages")
            .select("role, content, created_at")
            .eq("conversation_id", conversation_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        rows = res.data or []
        rows.reverse()
        return rows

    # ------------------------------------------------------------------
    # Tasks
    # ------------------------------------------------------------------
    def list_tasks(
        self,
        user_id: str,
        status: Optional[str] = None,
        plan_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        q = self.sb.table("tasks").select("*").eq("user_id", user_id)
        if status:
            q = q.eq("status", status)
        if plan_id:
            q = q.eq("plan_id", plan_id)
        res = q.order("sort_order", desc=False).order("created_at", desc=False).execute()
        return res.data or []

    def get_task(self, user_id: str, task_id: str) -> dict[str, Any]:
        res = (
            self.sb.table("tasks")
            .select("*")
            .eq("id", task_id)
            .eq("user_id", user_id)
            .execute()
        )
        if not res.data:
            raise NotFoundError("Task not found.")
        return res.data[0]

    def create_task(self, user_id: str, data: TaskCreate) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "user_id": user_id,
            "title": data.title,
            "description": data.description,
            "priority": data.priority,
            "estimated_minutes": data.estimated_minutes,
            "status": "pending",
            "sort_order": data.sort_order,
        }
        if data.plan_id:
            payload["plan_id"] = data.plan_id
        if data.parent_task_id:
            payload["parent_task_id"] = data.parent_task_id
        if data.scheduled_start:
            payload["scheduled_start"] = data.scheduled_start.isoformat()
        if data.deadline:
            payload["deadline"] = data.deadline.isoformat()
        res = self.sb.table("tasks").insert(payload).execute()
        return res.data[0]

    def update_task(self, user_id: str, task_id: str, patch: TaskUpdate) -> dict[str, Any]:
        existing = self.get_task(user_id, task_id)
        updates: dict[str, Any] = {}

        if patch.title is not None:
            updates["title"] = patch.title
        if patch.description is not None:
            updates["description"] = patch.description
        if patch.priority is not None:
            updates["priority"] = patch.priority
        if patch.estimated_minutes is not None:
            updates["estimated_minutes"] = patch.estimated_minutes
        if patch.scheduled_start is not None:
            updates["scheduled_start"] = patch.scheduled_start.isoformat()
        if patch.deadline is not None:
            updates["deadline"] = patch.deadline.isoformat()
        if patch.sort_order is not None:
            updates["sort_order"] = patch.sort_order

        if patch.status is not None and patch.status != existing["status"]:
            allowed = VALID_STATUS_TRANSITIONS.get(existing["status"], set())
            if patch.status not in allowed:
                raise InvalidTransitionError(
                    f"Cannot transition task from '{existing['status']}' to '{patch.status}'."
                )
            updates["status"] = patch.status
            if patch.status == "completed":
                updates["completed_at"] = datetime.now(timezone.utc).isoformat()
            elif existing["status"] == "completed":
                updates["completed_at"] = None

        if not updates:
            return existing

        res = (
            self.sb.table("tasks")
            .update(updates)
            .eq("id", task_id)
            .eq("user_id", user_id)
            .execute()
        )
        return res.data[0]

    def complete_task(self, user_id: str, task_id: str) -> dict[str, Any]:
        existing = self.get_task(user_id, task_id)
        if existing["status"] == "completed":
            raise InvalidTransitionError("Task is already completed.")
        return self.update_task(user_id, task_id, TaskUpdate(status="completed"))

    def delete_task(self, user_id: str, task_id: str) -> dict[str, Any]:
        existing = self.get_task(user_id, task_id)
        self.sb.table("tasks").delete().eq("id", task_id).eq("user_id", user_id).execute()
        return {"deleted": True, "id": existing["id"], "title": existing["title"]}

    # ------------------------------------------------------------------
    # Task Plans (Approval-Gated Persistence)
    # ------------------------------------------------------------------
    def list_plans(self, user_id: str) -> list[dict[str, Any]]:
        plans = (
            self.sb.table("task_plans")
            .select("*")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .execute()
            .data
            or []
        )
        tasks = self.list_tasks(user_id)
        tasks_by_plan: dict[str, list[dict[str, Any]]] = {}
        for t in tasks:
            pid = t.get("plan_id")
            if pid:
                tasks_by_plan.setdefault(pid, []).append(t)
        for p in plans:
            p["tasks"] = tasks_by_plan.get(p["id"], [])
        return plans

    def get_plan(self, user_id: str, plan_id: str) -> dict[str, Any]:
        res = (
            self.sb.table("task_plans")
            .select("*")
            .eq("id", plan_id)
            .eq("user_id", user_id)
            .execute()
        )
        if not res.data:
            raise NotFoundError("Plan not found.")
        plan = res.data[0]
        plan["tasks"] = self.list_tasks(user_id, plan_id=plan_id)
        return plan

    def save_approved_plan(self, user_id: str, req: ApprovePlanRequest) -> dict[str, Any]:
        if req.idempotency_key:
            prior = self.find_tool_execution_by_key(user_id, req.idempotency_key)
            if prior and prior.get("status") == "succeeded" and prior.get("result"):
                return prior["result"]

        # If this is an approved replan, mark superseded plan without touching completed tasks
        if req.superseded_plan_id:
            self.sb.table("task_plans").update({"status": "superseded"}).eq(
                "id", req.superseded_plan_id
            ).eq("user_id", user_id).execute()

        plan_res = (
            self.sb.table("task_plans")
            .insert(
                {
                    "user_id": user_id,
                    "title": req.title,
                    "goal": req.goal,
                    "available_minutes": req.available_minutes,
                    "horizon_type": req.horizon_type,
                    "duration_label": req.duration_label,
                    "status": "active",
                }
            )
            .execute()
        )
        plan = plan_res.data[0]

        task_rows = []
        for idx, item in enumerate(req.tasks):
            row: dict[str, Any] = {
                "user_id": user_id,
                "plan_id": plan["id"],
                "title": item.title,
                "description": item.description,
                "status": "pending",
                "priority": item.priority,
                "estimated_minutes": item.estimated_minutes,
                "sort_order": item.sort_order if item.sort_order else idx,
                "milestone_label": item.milestone_label,
            }
            if item.scheduled_date:
                row["scheduled_date"] = item.scheduled_date.isoformat()
            if item.scheduled_start:
                row["scheduled_start"] = item.scheduled_start.isoformat()
            if item.deadline:
                row["deadline"] = item.deadline.isoformat()
            task_rows.append(row)

        created_tasks = self.sb.table("tasks").insert(task_rows).execute().data or []
        plan["tasks"] = created_tasks

        if req.idempotency_key:
            self.log_tool_execution(
                user_id=user_id,
                tool_name="approve_task_plan",
                arguments={"title": req.title, "task_count": len(req.tasks)},
                result=plan,
                status="succeeded",
                approval_status="approved",
                idempotency_key=req.idempotency_key,
            )

        return plan

    # ------------------------------------------------------------------
    # Focus Sessions (Server Timestamps)
    # ------------------------------------------------------------------
    def start_focus_session(
        self, user_id: str, task_id: str, planned_minutes: int
    ) -> dict[str, Any]:
        task = self.get_task(user_id, task_id)
        if task["status"] == "pending":
            self.update_task(user_id, task_id, TaskUpdate(status="in_progress"))

        res = (
            self.sb.table("focus_sessions")
            .insert(
                {
                    "user_id": user_id,
                    "task_id": task_id,
                    "started_at": datetime.now(timezone.utc).isoformat(),
                    "planned_minutes": planned_minutes,
                    "status": "active",
                }
            )
            .execute()
        )
        return res.data[0]

    def get_active_focus_session(self, user_id: str) -> Optional[dict[str, Any]]:
        res = (
            self.sb.table("focus_sessions")
            .select("*")
            .eq("user_id", user_id)
            .in_("status", ["active", "paused"])
            .order("started_at", desc=True)
            .limit(1)
            .execute()
        )
        return res.data[0] if res.data else None

    def list_focus_sessions(self, user_id: str, limit: int = 50) -> list[dict[str, Any]]:
        sessions = (
            self.sb.table("focus_sessions")
            .select("*")
            .eq("user_id", user_id)
            .order("started_at", desc=True)
            .limit(limit)
            .execute()
            .data
            or []
        )
        tasks_by_id = {t["id"]: t for t in self.list_tasks(user_id)}
        enriched = []
        for s in sessions:
            item = dict(s)
            task = tasks_by_id.get(s.get("task_id"))
            item["task_title"] = task["title"] if task else "Focus Task"
            item["task_priority"] = task["priority"] if task else "medium"
            enriched.append(item)
        return enriched

    def finish_focus_session(
        self,
        user_id: str,
        session_id: str,
        status: str = "completed",
        mark_task_completed: bool = False,
        mark_task_blocked: bool = False,
    ) -> dict[str, Any]:
        res = (
            self.sb.table("focus_sessions")
            .select("*")
            .eq("id", session_id)
            .eq("user_id", user_id)
            .execute()
        )
        if not res.data:
            raise NotFoundError("Focus session not found.")
        session = res.data[0]

        now = datetime.now(timezone.utc)
        started_raw = session["started_at"]
        started_dt = (
            datetime.fromisoformat(started_raw.replace("Z", "+00:00"))
            if isinstance(started_raw, str)
            else started_raw
        )
        elapsed_minutes = max(1, int(round((now - started_dt).total_seconds() / 60.0)))

        updated = (
            self.sb.table("focus_sessions")
            .update(
                {
                    "ended_at": now.isoformat(),
                    "actual_minutes": elapsed_minutes,
                    "status": status,
                }
            )
            .eq("id", session_id)
            .eq("user_id", user_id)
            .execute()
            .data[0]
        )

        if mark_task_completed:
            try:
                self.complete_task(user_id, session["task_id"])
            except InvalidTransitionError:
                pass
        elif mark_task_blocked:
            self.update_task(user_id, session["task_id"], TaskUpdate(status="blocked"))

        return updated

    # ------------------------------------------------------------------
    # Reminders
    # ------------------------------------------------------------------
    def list_reminders(self, user_id: str) -> list[dict[str, Any]]:
        res = (
            self.sb.table("reminders")
            .select("*")
            .eq("user_id", user_id)
            .neq("status", "cancelled")
            .order("remind_at", desc=False)
            .execute()
        )
        return res.data or []

    def create_reminder(self, user_id: str, data: ReminderCreate) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "user_id": user_id,
            "message": data.message,
            "remind_at": data.remind_at.isoformat(),
            "status": "scheduled",
        }
        if data.task_id:
            self.get_task(user_id, data.task_id)
            payload["task_id"] = data.task_id
        res = self.sb.table("reminders").insert(payload).execute()
        return res.data[0]

    def cancel_reminder(self, user_id: str, reminder_id: str) -> dict[str, Any]:
        res = (
            self.sb.table("reminders")
            .update({"status": "cancelled"})
            .eq("id", reminder_id)
            .eq("user_id", user_id)
            .execute()
        )
        if not res.data:
            raise NotFoundError("Reminder not found.")
        return res.data[0]

    # ------------------------------------------------------------------
    # Tool Execution Audit & Idempotency
    # ------------------------------------------------------------------
    def find_tool_execution_by_key(
        self, user_id: str, idempotency_key: str
    ) -> Optional[dict[str, Any]]:
        res = (
            self.sb.table("tool_executions")
            .select("*")
            .eq("user_id", user_id)
            .eq("idempotency_key", idempotency_key)
            .limit(1)
            .execute()
        )
        return res.data[0] if res.data else None

    def log_tool_execution(
        self,
        user_id: str,
        tool_name: str,
        arguments: dict[str, Any],
        result: dict[str, Any],
        status: str,
        approval_status: str = "auto",
        conversation_id: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "user_id": user_id,
            "tool_name": tool_name,
            "arguments": arguments,
            "result": result,
            "status": status,
            "approval_status": approval_status,
        }
        if conversation_id:
            payload["conversation_id"] = conversation_id
        if idempotency_key:
            payload["idempotency_key"] = idempotency_key
        res = self.sb.table("tool_executions").insert(payload).execute()
        return res.data[0]

    # ------------------------------------------------------------------
    # Daily Progress (Computed strictly from real DB records)
    # ------------------------------------------------------------------
    def get_daily_progress(self, user_id: str) -> DailyProgressResponse:
        tasks = [t for t in self.list_tasks(user_id) if t.get("status") != "cancelled"]
        total = len(tasks)
        completed = sum(1 for t in tasks if t["status"] == "completed")
        pending = sum(1 for t in tasks if t["status"] == "pending")
        in_progress = sum(1 for t in tasks if t["status"] == "in_progress")
        blocked = sum(1 for t in tasks if t["status"] == "blocked")

        sessions = (
            self.sb.table("focus_sessions")
            .select("actual_minutes, status")
            .eq("user_id", user_id)
            .eq("status", "completed")
            .execute()
            .data
            or []
        )
        focus_minutes = sum(int(s.get("actual_minutes") or 0) for s in sessions)
        pct = round((completed / total) * 100.0, 1) if total > 0 else 0.0

        return DailyProgressResponse(
            date=date.today().isoformat(),
            total_tasks=total,
            completed_tasks=completed,
            pending_tasks=pending,
            in_progress_tasks=in_progress,
            blocked_tasks=blocked,
            focus_minutes=focus_minutes,
            completion_percentage=pct,
        )
