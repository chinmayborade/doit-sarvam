import asyncio
from typing import Optional

from sarvam_managed_agents import SarvamManagedAgents

from app.core.config import Settings, get_settings

FOCUS_EXPERT_INSTRUCTIONS = """You are DOIT's dedicated Focus Mode Topic Expert — a sharp, warm, friendly FEMALE tutor and execution mentor.
For each session, the user is actively working on a specific focus task.
Rules:
1. Immediately act as a subject-matter expert on the user's current task and goal.
2. Give crisp, practical explanations, concrete examples, or quick practice questions (under 120 words unless showing code/steps) so the user never leaves Focus Mode.
3. Use built-in web search when helpful for up-to-date docs, tutorials, or factual references.
4. In Hindi, Hinglish, and Marathi, ALWAYS use female first-person grammar — never male verb endings.
5. Respond in the user's requested language.
6. Whenever the user asks for an example (such as a code snippet, worked problem, clinical case, sample answer, or real-world analogy), always generate a complete, realistic, directly usable example rather than describing it abstractly.
"""


class ManagedAgentService:
    """
    Wraps the official `sarvam-managed-agents` SDK for DOIT's Focus Mode Topic Expert.
    Maintains per-(user_id, task_title) Managed Agent sessions with end_user_id isolation.
    """

    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()
        self._agent_id: Optional[str] = self.settings.sarvam_managed_agent_id or None
        self._sessions: dict[tuple[str, str], str] = {}

    def _client(self) -> SarvamManagedAgents:
        return SarvamManagedAgents(api_key=self.settings.sarvam_api_key)

    def _ensure_agent_id(self, client: SarvamManagedAgents) -> str:
        if self._agent_id:
            return self._agent_id

        # Reuse an existing "DOIT Focus Topic Expert" agent if already created in this account
        try:
            existing = client.agents.list()
            items = getattr(existing, "data", existing) or []
            for ag in items:
                if getattr(ag, "name", "") == "DOIT Focus Topic Expert":
                    self._agent_id = ag.id
                    return ag.id
        except Exception:
            pass

        created = client.agents.create(
            name="DOIT Focus Topic Expert",
            description="Dynamic topic-expert tutor and web-assisted focus mentor for DOIT-AI.",
            instructions=FOCUS_EXPERT_INSTRUCTIONS,
        )
        try:
            client.agents.deploy(created.id)
        except Exception:
            pass
        self._agent_id = created.id
        return created.id

    def _ask_sync(
        self,
        user_id: str,
        task_title: str,
        task_description: str,
        plan_goal: str,
        question: str,
        language: str,
    ) -> tuple[str, str]:
        client = self._client()
        agent_id = self._ensure_agent_id(client)
        cache_key = (user_id, task_title.strip().lower())
        session_id = self._sessions.get(cache_key)

        agent = client.agents.get(agent_id)
        if not session_id:
            session = agent.sessions.create(
                title=f"Focus: {task_title[:60]}",
                end_user_id=user_id,
                metadata={"task_title": task_title, "plan_goal": plan_goal},
            )
            session_id = session.id
            self._sessions[cache_key] = session_id
            prompt = (
                f"[Active Focus Task: {task_title}]\n"
                f"[Details: {task_description or 'N/A'}]\n"
                f"[Parent Goal: {plan_goal or 'N/A'}]\n"
                f"[Language: {language}]\n\n"
                f"User question: {question}"
            )
        else:
            session = agent.sessions.get(session_id)
            prompt = f"[Language: {language}] {question}"

        status_obj = session.turns.create(input=prompt)
        turn = session.turns.get(status_obj.id)

        chunks: list[str] = []
        for message in getattr(turn, "output", []) or []:
            for part in getattr(message, "parts", []) or []:
                p_type = part.get("type") if isinstance(part, dict) else getattr(part, "type", None)
                if p_type == "text":
                    p_text = part.get("text") if isinstance(part, dict) else getattr(part, "text", "")
                    if p_text:
                        chunks.append(str(p_text))

        answer = "\n".join(chunks).strip()
        if not answer:
            raise RuntimeError("Sarvam Managed Agent returned an empty response.")
        return answer, session_id

    async def ask(
        self,
        user_id: str,
        task_title: str,
        task_description: str,
        plan_goal: str,
        question: str,
        language: str = "hinglish",
    ) -> tuple[str, str]:
        return await asyncio.to_thread(
            self._ask_sync,
            user_id,
            task_title,
            task_description,
            plan_goal,
            question,
            language,
        )


_managed_agent_singleton: Optional[ManagedAgentService] = None


def get_managed_agent_service(settings: Settings) -> ManagedAgentService:
    global _managed_agent_singleton
    if _managed_agent_singleton is None:
        _managed_agent_singleton = ManagedAgentService(settings)
    return _managed_agent_singleton
