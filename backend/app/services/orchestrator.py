import json
from typing import Any, AsyncGenerator, Optional

from app.db.repository import DoitRepository
from app.models.schemas import ChatResponse, DraftPlan, ToolActivity
from app.services.prompts import DOIT_SYSTEM_PROMPT
from app.services.sarvam_client import SarvamClient
from app.tools.registry import DOIT_TOOL_DEFINITIONS, ToolRegistry

MAX_TOOL_ROUNDS = 5

COACH_TONE_INSTRUCTIONS: dict[str, str] = {
    "hinglish_buddy": "Coach tone: Warm, upbeat, relatable female buddy who keeps things light and action-focused.",
    "calm_companion": "Coach tone: Calm, gentle, reassuring female guide who lowers overwhelm and encourages tiny steps.",
    "strict_coach": "Coach tone: Crisp, direct, firm no-excuses female accountability coach who pushes immediate action.",
}


class AgentOrchestrator:
    """
    Single-orchestrator execution loop for DOIT:
    1. Load user conversation history + current task context
    2. Call Sarvam 105B with DOIT_TOOL_DEFINITIONS
    3. Validate & execute requested tools via ToolRegistry
    4. Feed structured tool outputs back to Sarvam 105B
    5. Persist messages & return verified response + optional approval-gated draft_plan
    """

    def __init__(self, sarvam: SarvamClient, repo: DoitRepository):
        self.sarvam = sarvam
        self.repo = repo
        self.registry = ToolRegistry(repo)

    def _build_context_messages(
        self,
        user_id: str,
        conversation_id: Optional[str],
        user_message: str,
        language: str,
        coach_persona: str = "hinglish_buddy",
    ) -> list[dict[str, Any]]:
        tasks = self.repo.list_tasks(user_id)
        active_tasks = [t for t in tasks if t.get("status") != "cancelled"][:25]
        task_snapshot = json.dumps(
            [
                {
                    "id": t["id"],
                    "title": t["title"],
                    "status": t["status"],
                    "priority": t["priority"],
                    "estimated_minutes": t["estimated_minutes"],
                    "plan_id": t.get("plan_id"),
                }
                for t in active_tasks
            ]
        )

        tone_line = COACH_TONE_INSTRUCTIONS.get(
            coach_persona, COACH_TONE_INSTRUCTIONS["hinglish_buddy"]
        )
        system_content = (
            f"{DOIT_SYSTEM_PROMPT}\n\n"
            f"{tone_line}\n"
            f"User preferred language: {language}\n"
            f"Current user tasks snapshot (from database): {task_snapshot}"
        )
        messages: list[dict[str, Any]] = [{"role": "system", "content": system_content}]

        if conversation_id:
            recent = self.repo.get_recent_messages(conversation_id, limit=20)
            for m in recent:
                if m["role"] in ("user", "assistant"):
                    content = m["content"]
                    # Preserve drafted plan context across turns so DOIT remembers prior structure & subjects
                    meta = m.get("metadata") or {}
                    draft = meta.get("draft_plan") if isinstance(meta, dict) else None
                    if m["role"] == "assistant" and isinstance(draft, dict) and draft.get("title"):
                        step_titles = [
                            t.get("title", "")
                            for t in (draft.get("tasks") or [])[:8]
                            if isinstance(t, dict)
                        ]
                        content = (
                            f"{content}\n[Drafted plan context: '{draft.get('title')}' "
                            f"({draft.get('duration_label') or draft.get('horizon_type') or 'plan'}) — "
                            f"steps: {', '.join(step_titles)}]"
                        )
                    messages.append({"role": m["role"], "content": content})

        messages.append({"role": "user", "content": user_message})
        return messages

    async def run_turn(
        self,
        user_id: str,
        user_email: str,
        user_name: str,
        message: str,
        conversation_id: Optional[str] = None,
        language: str = "en-IN",
        coach_persona: str = "hinglish_buddy",
    ) -> ChatResponse:
        self.repo.ensure_user_profile(user_id, user_email, user_name)

        if not conversation_id:
            conv = self.repo.create_conversation(user_id, title=message[:60])
            conversation_id = conv["id"]
        else:
            # Verify ownership
            self.repo.get_conversation(user_id, conversation_id)

        messages = self._build_context_messages(
            user_id, conversation_id, message, language, coach_persona
        )
        self.repo.add_message(conversation_id, "user", message)

        tool_activities: list[ToolActivity] = []
        draft_plan: Optional[DraftPlan] = None
        final_reply = ""

        for _ in range(MAX_TOOL_ROUNDS):
            completion = await self.sarvam.chat_completion(
                messages=messages,
                tools=DOIT_TOOL_DEFINITIONS,
                temperature=0.25,
                max_tokens=4096,
            )
            choice_msg = completion["choices"][0]["message"]
            tool_calls = choice_msg.get("tool_calls") or []

            if not tool_calls:
                # Never expose internal reasoning_content to the user
                final_reply = (choice_msg.get("content") or "").strip()
                # If sarvam-105b exhausted its budget on internal reasoning and returned content=None,
                # retry once with reasoning disabled so it emits either the tool call or visible reply.
                if not final_reply:
                    retry = await self.sarvam.chat_completion(
                        messages=messages,
                        tools=DOIT_TOOL_DEFINITIONS,
                        temperature=0.25,
                        max_tokens=2048,
                        reasoning_effort=None,
                    )
                    retry_msg = retry["choices"][0]["message"]
                    retry_calls = retry_msg.get("tool_calls") or []
                    if retry_calls:
                        choice_msg = retry_msg
                        tool_calls = retry_calls
                    else:
                        final_reply = (retry_msg.get("content") or "").strip()
                        break
                else:
                    break

            messages.append(choice_msg)

            for call in tool_calls:
                fn = call.get("function") or {}
                tool_name = fn.get("name", "")
                raw_args_str = fn.get("arguments") or "{}"
                try:
                    parsed_args = (
                        json.loads(raw_args_str) if isinstance(raw_args_str, str) else raw_args_str
                    )
                except json.JSONDecodeError:
                    parsed_args = {}

                outcome = self.registry.execute(
                    user_id=user_id,
                    tool_name=tool_name,
                    raw_args=parsed_args,
                    conversation_id=conversation_id,
                )

                if outcome.draft_plan is not None:
                    draft_plan = outcome.draft_plan

                tool_activities.append(
                    ToolActivity(
                        tool_name=tool_name,
                        status=outcome.status,  # type: ignore[arg-type]
                        summary=outcome.summary,
                        result=outcome.data if outcome.ok else {"error": outcome.error},
                    )
                )

                # Keep get_user_tasks tool payloads compact so they don't bloat context before create_task_plan
                tool_data = outcome.data
                if tool_name == "get_user_tasks" and isinstance(tool_data, dict) and "tasks" in tool_data:
                    compact_tasks = [
                        {
                            "id": t.get("id"),
                            "title": t.get("title"),
                            "status": t.get("status"),
                            "priority": t.get("priority"),
                            "estimated_minutes": t.get("estimated_minutes"),
                        }
                        for t in (tool_data.get("tasks") or [])[:15]
                    ]
                    tool_data = {"tasks": compact_tasks, "total": len(tool_data.get("tasks") or [])}

                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": call.get("id", tool_name),
                        "name": tool_name,
                        "content": json.dumps(
                            {
                                "ok": outcome.ok,
                                "status": outcome.status,
                                "summary": outcome.summary,
                                "data": tool_data,
                                "error": outcome.error,
                            }
                        ),
                    }
                )

        if not final_reply:
            if draft_plan:
                final_reply = (
                    f"I've drafted the plan **{draft_plan.title}** with {len(draft_plan.tasks)} steps. "
                    "Review it below and click Approve & Save when you're ready."
                )
            elif any(
                a.tool_name != "get_user_tasks" and a.status == "succeeded"
                for a in tool_activities
            ):
                final_reply = "Done — I've updated your workspace."
            else:
                final_reply = (
                    "Could you share how much time you'd like to spend per day (or your target horizon), "
                    "and I'll generate your full step-by-step plan right away!"
                )

        self.repo.add_message(
            conversation_id,
            "assistant",
            final_reply,
            metadata={
                "draft_plan": draft_plan.model_dump(mode="json") if draft_plan else None,
                "tool_activities": [a.model_dump(mode="json") for a in tool_activities],
            },
        )

        return ChatResponse(
            conversation_id=conversation_id,
            reply=final_reply,
            draft_plan=draft_plan,
            tool_activities=tool_activities,
        )

    async def stream_turn(
        self,
        user_id: str,
        user_email: str,
        user_name: str,
        message: str,
        conversation_id: Optional[str] = None,
        language: str = "en-IN",
    ) -> AsyncGenerator[str, None]:
        """Yields Server-Sent Events (SSE) for status, tool activities, and final reply."""
        yield f"event: status\ndata: {json.dumps({'stage': 'thinking'})}\n\n"
        result = await self.run_turn(
            user_id=user_id,
            user_email=user_email,
            user_name=user_name,
            message=message,
            conversation_id=conversation_id,
            language=language,
        )
        for act in result.tool_activities:
            yield f"event: tool\ndata: {act.model_dump_json()}\n\n"
        yield f"event: done\ndata: {result.model_dump_json()}\n\n"
