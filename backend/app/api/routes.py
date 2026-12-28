from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, WebSocket, status
from fastapi.responses import StreamingResponse

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings, get_settings
from app.db.repository import DoitRepository, InvalidTransitionError, NotFoundError
from app.models.schemas import (
    ApprovePlanRequest,
    ChatRequest,
    ChatResponse,
    DailyProgressResponse,
    DocumentPlanResponse,
    DraftPlan,
    FocusCelebrateRequest,
    FocusCelebrateResponse,
    FocusExpertAskRequest,
    FocusExpertAskResponse,
    FocusFinishRequest,
    FocusResourcesRequest,
    FocusResourcesResponse,
    FocusStartRequest,
    FocusVoiceConfigResponse,
    HealthResponse,
    PrismBlockerTriageRequest,
    PrismBlockerTriageResponse,
    PrismTaskAnalyzeRequest,
    PrismTaskAnalyzeResponse,
    ReminderCreate,
    TaskCreate,
    TaskUpdate,
    VoiceSpeakRequest,
    VoiceSpeakResponse,
    VoiceTranscribeResponse,
)
from app.services.managed_agent_service import get_managed_agent_service
from app.services.orchestrator import AgentOrchestrator
from app.services.pipecat_voice import run_pipecat_focus_voice_session
from app.services.sarvam_client import SarvamClient, SarvamServiceError
from app.services.web_search import search_learning_resources

router = APIRouter(prefix="/api", tags=["doit"])


def get_repo() -> DoitRepository:
    return DoitRepository()


def _handle_repo_error(exc: Exception) -> None:
    if isinstance(exc, NotFoundError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    if isinstance(exc, InvalidTransitionError):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if isinstance(exc, RuntimeError):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    raise exc


# ----------------------------------------------------------------------------
# System & Profile
# ----------------------------------------------------------------------------
@router.get("/health", response_model=HealthResponse)
async def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="doit-ai-backend",
        sarvam_configured=settings.is_sarvam_configured,
        supabase_configured=settings.is_supabase_configured,
        chat_model=settings.sarvam_chat_model,
        stt_model=settings.sarvam_stt_model,
        tts_model=settings.sarvam_tts_model,
    )


@router.get("/me")
async def get_me(user: AuthenticatedUser = Depends(get_current_user)) -> dict:
    return {"id": user.id, "email": user.email, "name": user.name}


# ----------------------------------------------------------------------------
# AI Assistant Chat & Conversations
# ----------------------------------------------------------------------------
@router.post("/chat", response_model=ChatResponse)
async def chat_with_doit(
    body: ChatRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    repo: DoitRepository = Depends(get_repo),
) -> ChatResponse:
    orchestrator = AgentOrchestrator(SarvamClient(settings), repo)
    try:
        return await orchestrator.run_turn(
            user_id=user.id,
            user_email=user.email,
            user_name=user.name,
            message=body.message,
            conversation_id=body.conversation_id,
            language=body.language,
            coach_persona=body.coach_persona,
        )
    except SarvamServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.post("/chat/stream")
async def stream_chat_with_doit(
    body: ChatRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
    repo: DoitRepository = Depends(get_repo),
) -> StreamingResponse:
    orchestrator = AgentOrchestrator(SarvamClient(settings), repo)
    return StreamingResponse(
        orchestrator.stream_turn(
            user_id=user.id,
            user_email=user.email,
            user_name=user.name,
            message=body.message,
            conversation_id=body.conversation_id,
            language=body.language,
        ),
        media_type="text/event-stream",
    )


@router.get("/conversations")
async def list_conversations(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> list[dict]:
    try:
        return repo.list_conversations(user.id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.get("/conversations/{conversation_id}")
async def get_conversation(
    conversation_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        return repo.get_conversation(user.id, conversation_id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


# ----------------------------------------------------------------------------
# Execution Plans (Draft + Approval-Gated Save)
# ----------------------------------------------------------------------------
@router.post("/plans/draft", response_model=DraftPlan)
async def generate_draft_plan(
    goal: str,
    available_minutes: Optional[int] = None,
    language: str = "en-IN",
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> DraftPlan:
    client = SarvamClient(settings)
    try:
        return await client.generate_draft_plan(
            user_goal=goal,
            available_minutes=available_minutes,
            language=language,
        )
    except SarvamServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


MAX_DOC_BYTES = 15 * 1024 * 1024  # 15 MB
ALLOWED_DOC_TYPES = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/tiff",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


@router.post("/plans/from-document", response_model=DocumentPlanResponse)
async def create_draft_plan_from_document(
    file: UploadFile = File(...),
    available_minutes: int = Form(default=120),
    language: str = Form(default="en-IN"),
    instructions: str = Form(default=""),
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> DocumentPlanResponse:
    """Parse a PDF, image, or DOCX with Sarvam Vision (Document AI) into an editable draft plan."""
    content_type = (file.content_type or "application/pdf").split(";")[0].strip().lower()
    if content_type not in ALLOWED_DOC_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported document type '{content_type}'. Upload a PDF, PNG, JPEG, TIFF, or DOCX.",
        )

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded document is empty.",
        )
    if len(file_bytes) > MAX_DOC_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Document exceeds the 15 MB limit.",
        )

    client = SarvamClient(settings)
    try:
        result = await client.extract_document_plan(
            file_bytes=file_bytes,
            filename=file.filename or "document.pdf",
            content_type=content_type,
            available_minutes=max(15, min(1440, available_minutes)),
            language=language,
            instructions=instructions,
        )
        return DocumentPlanResponse(**result)
    except SarvamServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.post("/plans", status_code=status.HTTP_201_CREATED)
async def create_approved_plan(
    body: ApprovePlanRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        repo.ensure_user_profile(user.id, user.email, user.name)
        return repo.save_approved_plan(user.id, body)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.get("/plans")
async def list_plans(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> list[dict]:
    try:
        return repo.list_plans(user.id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.get("/plans/{plan_id}")
async def get_plan(
    plan_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        return repo.get_plan(user.id, plan_id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


# ----------------------------------------------------------------------------
# Tasks CRUD
# ----------------------------------------------------------------------------
@router.get("/tasks")
async def list_tasks(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    plan_id: Optional[str] = None,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> list[dict]:
    try:
        return repo.list_tasks(user.id, status=status_filter, plan_id=plan_id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.post("/tasks", status_code=status.HTTP_201_CREATED)
async def create_task(
    body: TaskCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        repo.ensure_user_profile(user.id, user.email, user.name)
        return repo.create_task(user.id, body)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.patch("/tasks/{task_id}")
async def update_task(
    task_id: str,
    body: TaskUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        return repo.update_task(user.id, task_id, body)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.post("/tasks/{task_id}/complete")
async def complete_task(
    task_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        return repo.complete_task(user.id, task_id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.delete("/tasks/{task_id}")
async def delete_task(
    task_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        return repo.delete_task(user.id, task_id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


# ----------------------------------------------------------------------------
# Focus Sessions
# ----------------------------------------------------------------------------
@router.post("/focus/start", status_code=status.HTTP_201_CREATED)
async def start_focus_session(
    body: FocusStartRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        return repo.start_focus_session(user.id, body.task_id, body.planned_minutes)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.get("/focus/active")
async def get_active_focus(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> Optional[dict]:
    try:
        return repo.get_active_focus_session(user.id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.get("/focus/sessions")
async def list_focus_sessions(
    limit: int = Query(default=120, ge=1, le=500),
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> list[dict]:
    try:
        return repo.list_focus_sessions(user.id, limit=limit)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.post("/focus/expert/ask", response_model=FocusExpertAskResponse)
async def ask_focus_expert(
    body: FocusExpertAskRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> FocusExpertAskResponse:
    """
    Dynamically spawned Task-Expert Mini-Agent inside Focus Mode.
    Tries Sarvam Managed Agents (sarvam-managed-agents SDK) first with isolated per-user sessions,
    and falls back seamlessly to sarvam-105b-conversations for 100% reliability.
    """
    follow_ups = [
        f"Give me a quick example for {body.task_title}",
        f"Quiz me with 1 practice question on {body.task_title}",
        f"What is the most common mistake in {body.task_title}?",
    ]

    # 1. Try Sarvam Managed Agent first
    if settings.is_sarvam_configured:
        try:
            ma_service = get_managed_agent_service(settings)
            answer, session_id = await ma_service.ask(
                user_id=user.id,
                task_title=body.task_title,
                task_description=body.task_description,
                plan_goal=body.plan_goal,
                question=body.question,
                language=body.language,
            )
            return FocusExpertAskResponse(
                expert_role=f"{body.task_title} Expert",
                answer=answer,
                runtime="sarvam-managed-agent",
                session_id=session_id,
                follow_up_questions=follow_ups,
            )
        except Exception:
            pass

    # 2. Seamless fallback to sarvam-105b-conversations (reasoning off, ultra-fast)
    client = SarvamClient(settings)
    context_line = f"Parent goal: {body.plan_goal}." if body.plan_goal else ""
    desc_line = f"Task details: {body.task_description}." if body.task_description else ""
    timer_line = (
        f"Live focus context: user={user.name}, status={body.session_status}, "
        f"elapsed={body.elapsed_minutes}m / planned={body.planned_minutes}m"
        + (f", next_task='{body.next_task_title}'." if body.next_task_title else ".")
    )
    system_prompt = (
        f"You are a dedicated, expert female tutor and execution mentor spawned specifically for the user's "
        f"active focus task: '{body.task_title}'. {desc_line} {context_line} {timer_line}\n"
        f"Rules:\n"
        f"1. Act immediately as a subject-matter expert on this exact topic — give clear, practical explanations, "
        f"concrete examples, or step-by-step hints so the user never needs to leave Focus Mode.\n"
        f"2. Keep answers concise, crisp, and scannable (under 120 words unless explaining code/steps).\n"
        f"3. Always use female first-person grammar in Hindi/Hinglish/Marathi.\n"
        f"4. Respond in the user's preferred language: {body.language}."
    )
    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for h in body.history[-6:]:
        if h.get("role") in ("user", "assistant") and h.get("content"):
            messages.append({"role": h["role"], "content": h["content"]})
    messages.append({"role": "user", "content": body.question})

    try:
        completion = await client.chat_completion(
            messages=messages,
            temperature=0.3,
            max_tokens=700,
            reasoning_effort=None,
            model="sarvam-105b-conversations",
        )
        msg = completion["choices"][0]["message"]
        answer = (msg.get("content") or "").strip()
        return FocusExpertAskResponse(
            expert_role=f"{body.task_title} Expert",
            answer=answer or "Let's tackle this step by step — tell me which part feels tricky.",
            runtime="sarvam-105b-conversations",
            follow_up_questions=follow_ups,
        )
    except SarvamServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.post("/focus/expert/resources", response_model=FocusResourcesResponse)
async def get_focus_resources(
    body: FocusResourcesRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> FocusResourcesResponse:
    """Fetch live web articles, YouTube tutorials, and related topics for the active focus task."""
    query = body.task_title.strip()
    if body.plan_goal and len(query.split()) <= 3:
        query = f"{query} {body.plan_goal.strip()[:45]}"
    data = await search_learning_resources(query)
    return FocusResourcesResponse(**data)


@router.get("/focus/voice/config", response_model=FocusVoiceConfigResponse)
async def get_focus_voice_config(
    settings: Settings = Depends(get_settings),
) -> FocusVoiceConfigResponse:
    return FocusVoiceConfigResponse(pipecat_ready=settings.is_sarvam_configured)


@router.websocket("/focus/voice/ws")
async def focus_pipecat_voice_ws(
    websocket: WebSocket,
    user_id: str = Query(default="guest"),
    user_name: str = Query(default="Builder"),
    task_title: str = Query(default=""),
    plan_goal: str = Query(default=""),
    planned_minutes: int = Query(default=25),
    elapsed_minutes: int = Query(default=0),
    next_task: str = Query(default=""),
    language: str = Query(default="hinglish"),
    coach_persona: str = Query(default="hinglish_buddy"),
) -> None:
    """Real-time Pipecat + Sarvam AI (Saaras v4 + 105B + Bulbul v4) browser voice agent."""
    settings = get_settings()
    await run_pipecat_focus_voice_session(
        websocket=websocket,
        settings=settings,
        context={
            "user_id": user_id,
            "user_name": user_name,
            "task_title": task_title,
            "plan_goal": plan_goal,
            "planned_minutes": planned_minutes,
            "elapsed_minutes": elapsed_minutes,
            "next_task": next_task,
            "language": language,
            "coach_persona": coach_persona,
        },
    )


@router.post("/focus/expert/celebrate", response_model=FocusCelebrateResponse)
async def celebrate_completed_focus_task(
    body: FocusCelebrateRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> FocusCelebrateResponse:
    """
    Generate a warm female-persona spoken congratulation when the user finishes a task
    in Focus Mode, citing exact focused minutes and gently suggesting the next step.
    """
    client = SarvamClient(settings)
    next_hint = (
        f"Next pending task is '{body.next_task_title}' ({body.remaining_tasks_count} left)."
        if body.next_task_title
        else "All tasks for now are completed!"
    )
    prompt = (
        f"You are DOIT's warm female execution coach. Congratulate {user.name} in 1–2 short, natural "
        f"sentences (under 35 words) for completing '{body.task_title}' after focusing for "
        f"{body.actual_minutes} minutes (planned {body.planned_minutes} minutes). {next_hint} "
        f"Speak in {body.language} using female first-person grammar. No markdown or emojis."
    )
    try:
        comp = await client.chat_completion(
            messages=[
                {"role": "system", "content": prompt},
                {"role": "user", "content": "Task completed!"},
            ],
            temperature=0.5,
            max_tokens=90,
            reasoning_effort=None,
            model="sarvam-105b-conversations",
        )
        message = (comp["choices"][0]["message"].get("content") or "").strip()
    except Exception:
        message = (
            f"Awesome job, {user.name}! You stayed focused for {body.actual_minutes} minutes "
            f"and completed {body.task_title}."
        )

    audio_b64: Optional[str] = None
    content_type = "audio/wav"
    if body.include_audio and settings.is_sarvam_configured and message:
        try:
            tts = await client.synthesize_speech(
                text=message,
                language_code=body.language,
                coach_persona=body.coach_persona,
            )
            audios = tts.get("audios") or []
            if audios:
                audio_b64 = audios[0]
        except Exception:
            audio_b64 = None

    return FocusCelebrateResponse(
        message=message,
        actual_minutes=body.actual_minutes,
        planned_minutes=body.planned_minutes,
        audio_base64=audio_b64,
        content_type=content_type,
    )


@router.post("/focus/{session_id}/finish")
async def finish_focus_session(
    session_id: str,
    body: FocusFinishRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        return repo.finish_focus_session(
            user.id,
            session_id,
            status=body.status,
            mark_task_completed=body.mark_task_completed,
            mark_task_blocked=body.mark_task_blocked,
        )
    except Exception as exc:
        _handle_repo_error(exc)
        raise


# ----------------------------------------------------------------------------
# Reminders
# ----------------------------------------------------------------------------
@router.get("/reminders")
async def list_reminders(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> list[dict]:
    try:
        return repo.list_reminders(user.id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.post("/reminders", status_code=status.HTTP_201_CREATED)
async def create_reminder(
    body: ReminderCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        return repo.create_reminder(user.id, body)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


@router.delete("/reminders/{reminder_id}")
async def cancel_reminder(
    reminder_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> dict:
    try:
        return repo.cancel_reminder(user.id, reminder_id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise


# ----------------------------------------------------------------------------
# Voice AI (Sarvam Saaras v4 STT & Bulbul v4 Flash TTS — EN/HI/MR/Hinglish)
# ----------------------------------------------------------------------------
MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_AUDIO_TYPES = {
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/ogg",
    "audio/x-m4a",
}


@router.post("/voice/transcribe", response_model=VoiceTranscribeResponse)
async def transcribe_voice(
    file: UploadFile = File(...),
    language_code: str = Form(default="hinglish"),
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> VoiceTranscribeResponse:
    content_type = (file.content_type or "audio/webm").split(";")[0].strip().lower()
    if content_type not in ALLOWED_AUDIO_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported audio format '{content_type}'. Use WebM, WAV, MP3, OGG, or M4A.",
        )

    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded audio file is empty.",
        )
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Audio file exceeds the 10 MB limit.",
        )

    client = SarvamClient(settings)
    try:
        res = await client.transcribe_audio(
            audio_bytes=audio_bytes,
            filename=file.filename or "recording.webm",
            content_type=content_type,
            language_code=language_code,
        )
        transcript = (res.get("transcript") or "").strip()
        detected_lang = res.get("language_code") or language_code
        return VoiceTranscribeResponse(transcript=transcript, language_code=detected_lang)
    except SarvamServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.post("/voice/speak", response_model=VoiceSpeakResponse)
async def speak_response(
    body: VoiceSpeakRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> VoiceSpeakResponse:
    client = SarvamClient(settings)
    try:
        res = await client.synthesize_speech(
            text=body.text,
            language_code=body.language_code,
            speaker=body.speaker,
            coach_persona=body.coach_persona,
        )
        audios = res.get("audios") or []
        if not audios:
            raise SarvamServiceError("Sarvam TTS returned empty audio.")
        return VoiceSpeakResponse(audio_base64=audios[0], content_type="audio/wav")
    except SarvamServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.post("/voice/speak/stream")
async def speak_voice_stream(
    body: VoiceSpeakRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> StreamingResponse:
    """Low-latency binary MP3 stream via Sarvam Bulbul v4 Flash (/text-to-speech/stream)."""
    client = SarvamClient(settings)

    async def audio_chunks():
        try:
            async for chunk in client.stream_speech(
                text=body.text,
                language_code=body.language_code,
                speaker=body.speaker,
                coach_persona=body.coach_persona,
            ):
                yield chunk
        except SarvamServiceError:
            res = await client.synthesize_speech(
                text=body.text,
                language_code=body.language_code,
                speaker=body.speaker,
                coach_persona=body.coach_persona,
            )
            audios = res.get("audios") or []
            if audios:
                import base64
                yield base64.b64decode(audios[0])

    return StreamingResponse(audio_chunks(), media_type="audio/mpeg")


# ----------------------------------------------------------------------------
# Sarvam Prism — Calibrated Procrastination Risk & Blocker Triage (/v2/systemone)
# ----------------------------------------------------------------------------
RISK_RECOMMENDATIONS: dict[str, str] = {
    "overwhelm": "This task feels big. Split it into a tiny 2-minute starter step so getting started feels effortless.",
    "ambiguity": "The next action is unclear. Ask DOIT to define the exact first deliverable before starting the timer.",
    "boring_routine": "Pair this with a short 15-minute sprint timer so you only commit to a small burst.",
    "perfectionism": "Aim for a messy first draft in 20 minutes — polish only after it exists.",
    "other": "Looks manageable! Jump straight into Focus Mode and knock it out.",
}

BLOCKER_ACTIONS: dict[str, str] = {
    "task_complexity": "Break this task into 2–3 smaller sub-steps with DOIT and tackle only the easiest one next.",
    "lack_of_time": "Trim lower-priority tasks and compress your remaining schedule with DOIT.",
    "missing_information": "Park this task as Blocked for now, note the exact question, and switch to an unblocked task.",
    "low_motivation": "Switch to a 5-minute micro-step to rebuild momentum without pressure.",
    "external_interruption": "Log what changed and let DOIT shift your remaining time blocks cleanly.",
    "other": "Let DOIT adapt your remaining schedule around this blocker.",
}


@router.post("/prism/analyze-task", response_model=PrismTaskAnalyzeResponse)
async def analyze_task_procrastination_risk(
    body: PrismTaskAnalyzeRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> PrismTaskAnalyzeResponse:
    client = SarvamClient(settings)
    questions = {
        "needs_breakdown": {
            "type": "noul",
            "instructions": (
                "Is this task broad, vague, or intimidating enough that a person is likely to "
                "procrastinate starting it and would benefit from breaking it into smaller micro-steps?"
            ),
        },
        "risk_level": {
            "type": "score",
            "instructions": "Rate the procrastination risk of this task from lowest to highest.",
            "criteria": ["very_low", "low", "moderate", "high", "very_high"],
        },
        "likely_friction": {
            "type": "choice",
            "instructions": "What is the primary psychological friction that might cause procrastination on this task?",
            "criteria": {
                "overwhelm": "Task is too large, complex, or multi-step to start easily",
                "ambiguity": "Task is vague or lacks a clear concrete first step",
                "boring_routine": "Task is tedious, repetitive, or administrative",
                "perfectionism": "Task has high stakes or pressure to get it perfect",
                "other": "None of the above — task is already small, clear, and easy to start",
            },
        },
    }
    try:
        res = await client.decide(state=body.model_dump(), questions=questions)
        answers = res["answers"]
        nb_prob = float(answers["needs_breakdown"]["noul"])
        r_score = float(answers["risk_level"]["score"])
        r_legend = answers["risk_level"].get("legend") or {}
        r_label = r_legend.get(str(round(r_score)), "moderate")
        f_choice = str(answers["likely_friction"]["choice"])
        f_probs = answers["likely_friction"].get("probabilities") or {}
        f_prob = float(f_probs.get(f_choice, 0.0))

        return PrismTaskAnalyzeResponse(
            risk_score=round(r_score, 2),
            risk_label=r_label,
            needs_breakdown=nb_prob >= 0.5,
            needs_breakdown_probability=round(nb_prob, 3),
            friction_type=f_choice,
            friction_probability=round(f_prob, 3),
            recommendation=RISK_RECOMMENDATIONS.get(f_choice, RISK_RECOMMENDATIONS["other"]),
        )
    except SarvamServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


@router.post("/prism/triage-blocker", response_model=PrismBlockerTriageResponse)
async def triage_focus_blocker(
    body: PrismBlockerTriageRequest,
    user: AuthenticatedUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> PrismBlockerTriageResponse:
    client = SarvamClient(settings)
    questions = {
        "blocker_category": {
            "type": "choice",
            "instructions": "Classify the user's blocker on their current task.",
            "criteria": {
                "task_complexity": "Task is harder, deeper, or more technically complex than expected",
                "lack_of_time": "User ran out of time or has too much left for their time window",
                "missing_information": "User is waiting on someone else or missing required details/access",
                "low_motivation": "User feels tired, overwhelmed, anxious, or stuck getting started",
                "external_interruption": "An unexpected meeting, call, or external event interrupted them",
                "other": "None of the above or unclear blocker",
            },
        },
        "needs_replan": {
            "type": "noul",
            "instructions": "Should DOIT adapt or replan the user's remaining tasks because of this blocker?",
        },
        "urgency": {
            "type": "score",
            "instructions": "Rate how urgently the user's schedule needs adjustment.",
            "criteria": ["low", "moderate", "high", "critical"],
        },
    }
    try:
        res = await client.decide(state=body.model_dump(), questions=questions)
        answers = res["answers"]
        cat = str(answers["blocker_category"]["choice"])
        cat_prob = float((answers["blocker_category"].get("probabilities") or {}).get(cat, 0.0))
        replan_prob = float(answers["needs_replan"]["noul"])
        u_score = float(answers["urgency"]["score"])
        u_legend = answers["urgency"].get("legend") or {}
        u_label = u_legend.get(str(round(u_score)), "moderate")

        return PrismBlockerTriageResponse(
            blocker_category=cat,
            blocker_probability=round(cat_prob, 3),
            needs_replan=replan_prob >= 0.5,
            needs_replan_probability=round(replan_prob, 3),
            urgency_label=u_label,
            urgency_score=round(u_score, 2),
            suggested_action=BLOCKER_ACTIONS.get(cat, BLOCKER_ACTIONS["other"]),
        )
    except SarvamServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc


# ----------------------------------------------------------------------------
# Daily Progress
# ----------------------------------------------------------------------------
@router.get("/progress/daily", response_model=DailyProgressResponse)
async def get_daily_progress(
    user: AuthenticatedUser = Depends(get_current_user),
    repo: DoitRepository = Depends(get_repo),
) -> DailyProgressResponse:
    try:
        return repo.get_daily_progress(user.id)
    except Exception as exc:
        _handle_repo_error(exc)
        raise
