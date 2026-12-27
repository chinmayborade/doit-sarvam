from datetime import datetime
from typing import Any, Optional
from pydantic import BaseModel, Field, ValidationError

from app.db.repository import DoitRepository, InvalidTransitionError, NotFoundError
from app.models.schemas import (
    BlockerCategory,
    DraftPlan,
    DraftTaskItem,
    HorizonType,
    ReminderCreate,
    TaskCreate,
    TaskPriority,
    TaskStatus,
    TaskUpdate,
)


# ----------------------------------------------------------------------------
# Pydantic Input Schemas for the 11 DOIT Tools (PRD FR-05)
# ----------------------------------------------------------------------------
class CreateTaskArgs(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    priority: TaskPriority = "medium"
    estimated_minutes: int = Field(default=30, gt=0, le=480)
    deadline: Optional[datetime] = None
    idempotency_key: Optional[str] = None


class UpdateTaskArgs(BaseModel):
    task_id: str = Field(..., min_length=1)
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = None
    status: Optional[TaskStatus] = None
    priority: Optional[TaskPriority] = None
    estimated_minutes: Optional[int] = Field(default=None, gt=0, le=480)
    deadline: Optional[datetime] = None


class TaskIdArgs(BaseModel):
    task_id: str = Field(..., min_length=1)


class GetUserTasksArgs(BaseModel):
    status: Optional[TaskStatus] = None


class CreateTaskPlanArgs(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    goal: str = Field(..., min_length=1)
    available_minutes: int = Field(..., gt=0, le=525600)
    horizon_type: HorizonType = "hours"
    duration_label: str = ""
    tasks: list[DraftTaskItem] = Field(..., min_length=1)
    conflict_note: Optional[str] = None


class StartFocusArgs(BaseModel):
    task_id: str = Field(..., min_length=1)
    planned_minutes: int = Field(default=25, gt=0, le=240)


class EndFocusArgs(BaseModel):
    session_id: str = Field(..., min_length=1)
    mark_task_completed: bool = False
    mark_task_blocked: bool = False


class CreateReminderArgs(BaseModel):
    message: str = Field(..., min_length=1, max_length=300)
    remind_at: datetime
    task_id: Optional[str] = None
    idempotency_key: Optional[str] = None


class ReplanRemainingArgs(BaseModel):
    blocker_category: BlockerCategory = "other"
    blocker_summary: str = Field(..., min_length=1)
    remaining_available_minutes: int = Field(..., gt=0, le=1440)
    revised_title: str = Field(..., min_length=1, max_length=200)
    revised_tasks: list[DraftTaskItem] = Field(..., min_length=1)
    superseded_plan_id: Optional[str] = None


# ----------------------------------------------------------------------------
# OpenAI-compatible Tool Definitions for Sarvam 105B
# ----------------------------------------------------------------------------
DOIT_TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_user_tasks",
            "description": "Retrieve the user's current tasks. Call this before creating tasks to avoid duplicates or before replanning.",
            "parameters": {
                "type": "object",
                "properties": {
                    "status": {
                        "type": "string",
                        "enum": ["pending", "in_progress", "completed", "blocked", "cancelled"],
                    }
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_task",
            "description": "Create a single task when the user gives an explicit instruction to add one task.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "description": {"type": "string"},
                    "priority": {"type": "string", "enum": ["low", "medium", "high"]},
                    "estimated_minutes": {"type": "integer", "minimum": 1, "maximum": 480},
                    "deadline": {"type": "string", "description": "Optional ISO-8601 UTC timestamp"},
                    "idempotency_key": {"type": "string"},
                },
                "required": ["title"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_task",
            "description": "Update an existing task's title, description, status, priority, estimated_minutes, or deadline.",
            "parameters": {
                "type": "object",
                "properties": {
                    "task_id": {"type": "string"},
                    "title": {"type": "string"},
                    "description": {"type": "string"},
                    "status": {
                        "type": "string",
                        "enum": ["pending", "in_progress", "completed", "blocked", "cancelled"],
                    },
                    "priority": {"type": "string", "enum": ["low", "medium", "high"]},
                    "estimated_minutes": {"type": "integer", "minimum": 1, "maximum": 480},
                    "deadline": {"type": "string"},
                },
                "required": ["task_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "complete_task",
            "description": "Mark an existing user task as completed.",
            "parameters": {
                "type": "object",
                "properties": {"task_id": {"type": "string"}},
                "required": ["task_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "delete_task",
            "description": "Delete a user's task by ID when explicitly requested.",
            "parameters": {
                "type": "object",
                "properties": {"task_id": {"type": "string"}},
                "required": ["task_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_task_plan",
            "description": "Propose a structured multi-horizon execution plan (hours, days, weeks, or months) for user review and approval. Does NOT write to DB until the user approves.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "goal": {"type": "string"},
                    "available_minutes": {"type": "integer", "minimum": 1, "maximum": 525600},
                    "horizon_type": {
                        "type": "string",
                        "enum": ["hours", "days", "weeks", "months"],
                        "description": "Time horizon of the plan: hours (same day), days (2-7 days), weeks (2-8 weeks), or months (2-12 months).",
                    },
                    "duration_label": {
                        "type": "string",
                        "description": "Human-friendly span label like '3 Hours', '5 Days', '3 Weeks', or '3 Months'.",
                    },
                    "conflict_note": {"type": "string"},
                    "tasks": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "title": {"type": "string"},
                                "description": {"type": "string"},
                                "estimated_minutes": {"type": "integer", "minimum": 1, "maximum": 480},
                                "priority": {"type": "string", "enum": ["low", "medium", "high"]},
                                "sort_order": {"type": "integer", "minimum": 0},
                                "milestone_label": {
                                    "type": "string",
                                    "description": "Hierarchical time bucket e.g. 'Month 1 · Week 1 · Day 1', 'Week 2 · Day 3', 'Day 1', or 'Today · Hour 1'.",
                                },
                                "scheduled_date": {
                                    "type": "string",
                                    "description": "Optional YYYY-MM-DD target date for this step.",
                                },
                            },
                            "required": ["title", "estimated_minutes", "priority"],
                        },
                    },
                },
                "required": ["title", "goal", "available_minutes", "tasks"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "start_focus_session",
            "description": "Start a timed focus session for a specific task.",
            "parameters": {
                "type": "object",
                "properties": {
                    "task_id": {"type": "string"},
                    "planned_minutes": {"type": "integer", "minimum": 1, "maximum": 240},
                },
                "required": ["task_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "end_focus_session",
            "description": "Finish an active focus session and optionally mark the task completed or blocked.",
            "parameters": {
                "type": "object",
                "properties": {
                    "session_id": {"type": "string"},
                    "mark_task_completed": {"type": "boolean"},
                    "mark_task_blocked": {"type": "boolean"},
                },
                "required": ["session_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_reminder",
            "description": "Create an in-app reminder for a task or responsibility.",
            "parameters": {
                "type": "object",
                "properties": {
                    "message": {"type": "string"},
                    "remind_at": {"type": "string", "description": "ISO-8601 UTC timestamp"},
                    "task_id": {"type": "string"},
                    "idempotency_key": {"type": "string"},
                },
                "required": ["message", "remind_at"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_daily_progress",
            "description": "Retrieve the user's real daily progress metrics computed from database records.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "replan_remaining_tasks",
            "description": "Propose an adapted plan when the user hits a blocker. Preserves all already-completed tasks and requires user approval.",
            "parameters": {
                "type": "object",
                "properties": {
                    "blocker_category": {
                        "type": "string",
                        "enum": [
                            "lack_of_time",
                            "task_complexity",
                            "missing_information",
                            "low_motivation",
                            "external_interruption",
                            "other",
                        ],
                    },
                    "blocker_summary": {"type": "string"},
                    "remaining_available_minutes": {"type": "integer", "minimum": 1, "maximum": 1440},
                    "revised_title": {"type": "string"},
                    "superseded_plan_id": {"type": "string"},
                    "revised_tasks": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "title": {"type": "string"},
                                "description": {"type": "string"},
                                "estimated_minutes": {"type": "integer", "minimum": 1, "maximum": 480},
                                "priority": {"type": "string", "enum": ["low", "medium", "high"]},
                                "sort_order": {"type": "integer", "minimum": 0},
                            },
                            "required": ["title", "estimated_minutes", "priority"],
                        },
                    },
                },
                "required": [
                    "blocker_category",
                    "blocker_summary",
                    "remaining_available_minutes",
                    "revised_title",
                    "revised_tasks",
                ],
            },
        },
    },
]


class ToolExecutionOutcome(BaseModel):
    ok: bool
    tool_name: str
    status: str  # succeeded | failed | awaiting_approval
    summary: str
    data: dict[str, Any] = Field(default_factory=dict)
    error: Optional[str] = None
    draft_plan: Optional[DraftPlan] = None


class ToolRegistry:
    """
    Deterministic execution controller for all 11 DOIT tools.
    Validates arguments, checks user ownership, enforces idempotency,
    and writes an audit log to tool_executions.
    """

    def __init__(self, repo: DoitRepository):
        self.repo = repo

    def execute(
        self,
        user_id: str,
        tool_name: str,
        raw_args: dict[str, Any],
        conversation_id: Optional[str] = None,
    ) -> ToolExecutionOutcome:
        idem_key = raw_args.get("idempotency_key") if isinstance(raw_args, dict) else None
        if idem_key:
            prior = self.repo.find_tool_execution_by_key(user_id, idem_key)
            if prior and prior.get("status") == "succeeded":
                return ToolExecutionOutcome(
                    ok=True,
                    tool_name=tool_name,
                    status="succeeded",
                    summary=f"Reused prior idempotent result for {tool_name}.",
                    data=prior.get("result") or {},
                )

        try:
            outcome = self._dispatch(user_id, tool_name, raw_args or {})
        except ValidationError as exc:
            outcome = ToolExecutionOutcome(
                ok=False,
                tool_name=tool_name,
                status="failed",
                summary=f"Invalid arguments for {tool_name}.",
                error=str(exc),
            )
        except (NotFoundError, InvalidTransitionError, ValueError) as exc:
            outcome = ToolExecutionOutcome(
                ok=False,
                tool_name=tool_name,
                status="failed",
                summary=str(exc),
                error=str(exc),
            )
        except Exception as exc:
            outcome = ToolExecutionOutcome(
                ok=False,
                tool_name=tool_name,
                status="failed",
                summary=f"Tool {tool_name} failed unexpectedly.",
                error=str(exc),
            )

        approval_status = "pending" if outcome.status == "awaiting_approval" else "auto"
        self.repo.log_tool_execution(
            user_id=user_id,
            conversation_id=conversation_id,
            tool_name=tool_name,
            arguments=raw_args if isinstance(raw_args, dict) else {},
            result=outcome.data if outcome.ok else {"error": outcome.error},
            status=outcome.status,
            approval_status=approval_status,
            idempotency_key=idem_key if outcome.ok else None,
        )
        return outcome

    def _dispatch(
        self, user_id: str, tool_name: str, raw_args: dict[str, Any]
    ) -> ToolExecutionOutcome:
        if tool_name == "get_user_tasks":
            args = GetUserTasksArgs.model_validate(raw_args)
            tasks = self.repo.list_tasks(user_id, status=args.status)
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="succeeded",
                summary=f"Loaded {len(tasks)} task(s).",
                data={"tasks": tasks, "count": len(tasks)},
            )

        if tool_name == "create_task":
            args = CreateTaskArgs.model_validate(raw_args)
            task = self.repo.create_task(
                user_id,
                TaskCreate(
                    title=args.title,
                    description=args.description,
                    priority=args.priority,
                    estimated_minutes=args.estimated_minutes,
                    deadline=args.deadline,
                ),
            )
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="succeeded",
                summary=f"Created task '{task['title']}'.",
                data={"task": task},
            )

        if tool_name == "update_task":
            args = UpdateTaskArgs.model_validate(raw_args)
            task = self.repo.update_task(
                user_id,
                args.task_id,
                TaskUpdate(
                    title=args.title,
                    description=args.description,
                    status=args.status,
                    priority=args.priority,
                    estimated_minutes=args.estimated_minutes,
                    deadline=args.deadline,
                ),
            )
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="succeeded",
                summary=f"Updated task '{task['title']}'.",
                data={"task": task},
            )

        if tool_name == "complete_task":
            args = TaskIdArgs.model_validate(raw_args)
            task = self.repo.complete_task(user_id, args.task_id)
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="succeeded",
                summary=f"Completed task '{task['title']}'.",
                data={"task": task},
            )

        if tool_name == "delete_task":
            args = TaskIdArgs.model_validate(raw_args)
            res = self.repo.delete_task(user_id, args.task_id)
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="succeeded",
                summary=f"Deleted task '{res['title']}'.",
                data=res,
            )

        if tool_name == "create_task_plan":
            args = CreateTaskPlanArgs.model_validate(raw_args)
            total_est = sum(t.estimated_minutes for t in args.tasks)
            conflict = args.conflict_note
            if args.horizon_type == "hours" and total_est > args.available_minutes and not conflict:
                conflict = (
                    f"Planned tasks total {total_est} min, exceeding available {args.available_minutes} min. "
                    "You can trim or adjust durations before approving."
                )
            draft = DraftPlan(
                title=args.title,
                goal=args.goal,
                available_minutes=args.available_minutes,
                horizon_type=args.horizon_type,
                duration_label=args.duration_label or f"{args.available_minutes} min",
                tasks=args.tasks,
                conflict_note=conflict,
            )
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="awaiting_approval",
                summary=f"Drafted plan '{draft.title}' ({len(draft.tasks)} tasks) — awaiting your approval.",
                data={"draft_plan": draft.model_dump(mode="json")},
                draft_plan=draft,
            )

        if tool_name == "start_focus_session":
            args = StartFocusArgs.model_validate(raw_args)
            session = self.repo.start_focus_session(user_id, args.task_id, args.planned_minutes)
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="succeeded",
                summary=f"Started {args.planned_minutes}-minute focus session.",
                data={"session": session},
            )

        if tool_name == "end_focus_session":
            args = EndFocusArgs.model_validate(raw_args)
            session = self.repo.finish_focus_session(
                user_id,
                args.session_id,
                mark_task_completed=args.mark_task_completed,
                mark_task_blocked=args.mark_task_blocked,
            )
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="succeeded",
                summary="Finished focus session.",
                data={"session": session},
            )

        if tool_name == "create_reminder":
            args = CreateReminderArgs.model_validate(raw_args)
            rem = self.repo.create_reminder(
                user_id,
                ReminderCreate(
                    message=args.message,
                    remind_at=args.remind_at,
                    task_id=args.task_id,
                ),
            )
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="succeeded",
                summary=f"Scheduled reminder: '{rem['message']}'.",
                data={"reminder": rem},
            )

        if tool_name == "get_daily_progress":
            progress = self.repo.get_daily_progress(user_id)
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="succeeded",
                summary=f"Progress: {progress.completed_tasks}/{progress.total_tasks} tasks ({progress.completion_percentage}%).",
                data=progress.model_dump(mode="json"),
            )

        if tool_name == "replan_remaining_tasks":
            args = ReplanRemainingArgs.model_validate(raw_args)
            completed_tasks = self.repo.list_tasks(user_id, status="completed")
            total_est = sum(t.estimated_minutes for t in args.revised_tasks)
            conflict = None
            if total_est > args.remaining_available_minutes:
                conflict = (
                    f"Revised tasks total {total_est} min vs. {args.remaining_available_minutes} min remaining."
                )
            draft = DraftPlan(
                title=args.revised_title,
                goal=f"Adapted plan ({args.blocker_category}): {args.blocker_summary}",
                available_minutes=args.remaining_available_minutes,
                tasks=args.revised_tasks,
                conflict_note=conflict,
                is_replan=True,
                superseded_plan_id=args.superseded_plan_id,
            )
            return ToolExecutionOutcome(
                ok=True,
                tool_name=tool_name,
                status="awaiting_approval",
                summary=(
                    f"Prepared adapted plan '{draft.title}' ({len(draft.tasks)} tasks; "
                    f"{len(completed_tasks)} completed tasks preserved) — awaiting your approval."
                ),
                data={
                    "draft_plan": draft.model_dump(mode="json"),
                    "preserved_completed_count": len(completed_tasks),
                },
                draft_plan=draft,
            )

        raise ValueError(f"Unregistered tool '{tool_name}' cannot be executed.")
