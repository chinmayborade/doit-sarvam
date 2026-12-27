from datetime import date, datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field

TaskStatus = Literal["pending", "in_progress", "completed", "blocked", "cancelled"]
TaskPriority = Literal["low", "medium", "high"]
PlanStatus = Literal["draft", "approved", "active", "completed", "superseded", "cancelled"]
HorizonType = Literal["hours", "days", "weeks", "months"]
FocusStatus = Literal["active", "paused", "completed", "abandoned"]
ReminderStatus = Literal["scheduled", "delivered", "dismissed", "cancelled"]
BlockerCategory = Literal[
    "lack_of_time",
    "task_complexity",
    "missing_information",
    "low_motivation",
    "external_interruption",
    "other",
]


class DraftTaskItem(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    estimated_minutes: int = Field(..., gt=0, le=480)
    priority: TaskPriority = "medium"
    sort_order: int = Field(default=0, ge=0)
    milestone_label: str = ""
    scheduled_date: Optional[date] = None
    scheduled_start: Optional[datetime] = None
    deadline: Optional[datetime] = None


class DraftPlan(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    goal: str = Field(..., min_length=1)
    available_minutes: int = Field(..., gt=0, le=525600)
    horizon_type: HorizonType = "hours"
    duration_label: str = ""
    tasks: list[DraftTaskItem] = Field(..., min_length=1)
    conflict_note: Optional[str] = None
    is_replan: bool = False
    superseded_plan_id: Optional[str] = None


class ApprovePlanRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    goal: str = Field(..., min_length=1)
    available_minutes: int = Field(..., gt=0, le=525600)
    horizon_type: HorizonType = "hours"
    duration_label: str = ""
    tasks: list[DraftTaskItem] = Field(..., min_length=1)
    idempotency_key: Optional[str] = None
    superseded_plan_id: Optional[str] = None


CoachPersona = Literal["hinglish_buddy", "calm_companion", "strict_coach"]


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    conversation_id: Optional[str] = None
    language: str = "en-IN"
    coach_persona: CoachPersona = "hinglish_buddy"


class ToolActivity(BaseModel):
    tool_name: str
    status: Literal["pending", "succeeded", "failed", "awaiting_approval"]
    summary: str
    result: Optional[dict[str, Any]] = None


class ChatResponse(BaseModel):
    conversation_id: Optional[str] = None
    reply: str
    draft_plan: Optional[DraftPlan] = None
    tool_activities: list[ToolActivity] = Field(default_factory=list)


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    priority: TaskPriority = "medium"
    estimated_minutes: int = Field(default=30, gt=0, le=480)
    scheduled_start: Optional[datetime] = None
    deadline: Optional[datetime] = None
    plan_id: Optional[str] = None
    parent_task_id: Optional[str] = None
    sort_order: int = Field(default=0, ge=0)


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = None
    status: Optional[TaskStatus] = None
    priority: Optional[TaskPriority] = None
    estimated_minutes: Optional[int] = Field(default=None, gt=0, le=480)
    scheduled_start: Optional[datetime] = None
    deadline: Optional[datetime] = None
    sort_order: Optional[int] = Field(default=None, ge=0)


class FocusStartRequest(BaseModel):
    task_id: str
    planned_minutes: int = Field(default=25, gt=0, le=240)


class FocusFinishRequest(BaseModel):
    mark_task_completed: bool = False
    mark_task_blocked: bool = False
    status: Literal["completed", "abandoned"] = "completed"


class ReminderCreate(BaseModel):
    message: str = Field(..., min_length=1, max_length=300)
    remind_at: datetime
    task_id: Optional[str] = None


class DailyProgressResponse(BaseModel):
    date: str
    total_tasks: int
    completed_tasks: int
    pending_tasks: int
    in_progress_tasks: int
    blocked_tasks: int
    focus_minutes: int
    completion_percentage: float


class VoiceSpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2400)
    language_code: str = "hinglish"
    speaker: Optional[str] = None
    coach_persona: CoachPersona = "hinglish_buddy"


class VoiceTranscribeResponse(BaseModel):
    transcript: str
    language_code: str


class VoiceSpeakResponse(BaseModel):
    audio_base64: str
    content_type: str = "audio/wav"


class PrismTaskAnalyzeRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    estimated_minutes: int = Field(default=30, gt=0, le=480)
    priority: TaskPriority = "medium"


class PrismTaskAnalyzeResponse(BaseModel):
    model: str = "sarvam-prism"
    risk_score: float
    risk_label: str
    needs_breakdown: bool
    needs_breakdown_probability: float
    friction_type: str
    friction_probability: float
    recommendation: str


class PrismBlockerTriageRequest(BaseModel):
    task_title: str = Field(..., min_length=1, max_length=200)
    blocker_note: str = Field(..., min_length=1, max_length=1000)


class PrismBlockerTriageResponse(BaseModel):
    model: str = "sarvam-prism"
    blocker_category: str
    blocker_probability: float
    needs_replan: bool
    needs_replan_probability: float
    urgency_label: str
    urgency_score: float
    suggested_action: str


class DocumentPlanResponse(BaseModel):
    job_id: str
    extracted_summary: str
    draft_plan: DraftPlan


class FocusExpertAskRequest(BaseModel):
    task_title: str = Field(..., min_length=1, max_length=200)
    task_description: str = ""
    plan_goal: str = ""
    question: str = Field(..., min_length=1, max_length=2000)
    history: list[dict[str, str]] = Field(default_factory=list)
    language: str = "hinglish"
    coach_persona: CoachPersona = "hinglish_buddy"
    planned_minutes: int = 25
    elapsed_minutes: int = 0
    session_status: str = "ready"
    next_task_title: str = ""


class FocusExpertAskResponse(BaseModel):
    expert_role: str
    answer: str
    runtime: str = "sarvam-managed-agent"
    session_id: Optional[str] = None
    follow_up_questions: list[str] = Field(default_factory=list)


class FocusCelebrateRequest(BaseModel):
    task_title: str = Field(..., min_length=1, max_length=200)
    actual_minutes: int = Field(..., ge=0, le=600)
    planned_minutes: int = Field(default=25, gt=0, le=600)
    next_task_title: str = ""
    remaining_tasks_count: int = 0
    language: str = "hinglish"
    coach_persona: CoachPersona = "hinglish_buddy"
    include_audio: bool = True


class FocusCelebrateResponse(BaseModel):
    message: str
    actual_minutes: int
    planned_minutes: int
    audio_base64: Optional[str] = None
    content_type: str = "audio/wav"


class FocusVoiceConfigResponse(BaseModel):
    pipecat_ready: bool
    pipeline: str = "pipecat+sarvam"
    ws_path: str = "/api/focus/voice/ws"
    sample_rate: int = 16000


class FocusResourcesRequest(BaseModel):
    task_title: str = Field(..., min_length=1, max_length=200)
    plan_goal: str = ""


class FocusResourceItem(BaseModel):
    title: str
    url: str
    source: str
    snippet: str = ""


class FocusResourcesResponse(BaseModel):
    query: str
    articles: list[FocusResourceItem] = Field(default_factory=list)
    videos: list[FocusResourceItem] = Field(default_factory=list)
    related_topics: list[str] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: str
    service: str
    sarvam_configured: bool
    supabase_configured: bool
    chat_model: str
    stt_model: str
    tts_model: str
