import asyncio
import json
from typing import Any, Optional
import httpx

from app.core.config import Settings, get_settings
from app.models.schemas import DraftPlan
from app.services.prompts import DOIT_SYSTEM_PROMPT, PLAN_GENERATION_PROMPT

# Live-verified female bulbul:v4-flash persona IDs (from sarvamai/skills text-to-speech v4.3)
# Short names like "anushka" or "shubh" return 400 on bulbul:v4-flash.
V4_PERSONA_BY_LANGUAGE: dict[str, tuple[str, str]] = {
    "en-in": ("en-IN", "aparna_en_companion"),
    "hinglish": ("hi-IN", "simran_enhi_customer"),
    "hi-en": ("hi-IN", "simran_enhi_customer"),
    "codemix": ("hi-IN", "simran_enhi_customer"),
    "hi-in": ("hi-IN", "aparna_hi_customer"),
    "mr-in": ("mr-IN", "ishita_mr_conversational"),
}

# 3 Female DOIT Coach Personas mapped to live-verified bulbul:v4-flash speakers
COACH_PERSONA_SPEAKERS: dict[str, dict[str, tuple[str, str]]] = {
    "hinglish_buddy": {
        "en-in": ("en-IN", "simran_en_customer"),
        "hinglish": ("hi-IN", "simran_enhi_customer"),
        "hi-in": ("hi-IN", "aparna_hi_customer"),
        "mr-in": ("mr-IN", "ishita_mr_conversational"),
    },
    "calm_companion": {
        "en-in": ("en-IN", "aparna_en_companion"),
        "hinglish": ("hi-IN", "aparna_hi_customer"),
        "hi-in": ("hi-IN", "aparna_hi_customer"),
        "mr-in": ("mr-IN", "ishita_mr_conversational"),
    },
    "strict_coach": {
        "en-in": ("en-IN", "simran_en_sales"),
        "hinglish": ("hi-IN", "simran_hi_recovery"),
        "hi-in": ("hi-IN", "simran_hi_recovery"),
        "mr-in": ("mr-IN", "ishita_mr_conversational"),
    },
}


class SarvamServiceError(Exception):
    pass


class SarvamClient:
    """Async client for Sarvam AI (sarvam-105b, saaras:v4, bulbul:v4-flash)."""

    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()
        self.base_url = self.settings.sarvam_base_url.rstrip("/")

    def _headers(self, json_body: bool = True) -> dict[str, str]:
        if not self.settings.is_sarvam_configured:
            raise SarvamServiceError(
                "Sarvam API key is not configured. Set SARVAM_API_KEY in backend/.env."
            )
        # Official Sarvam auth uses api-subscription-key (NOT Authorization: Bearer)
        headers = {"api-subscription-key": self.settings.sarvam_api_key}
        if json_body:
            headers["Content-Type"] = "application/json"
        return headers

    async def chat_completion(
        self,
        messages: list[dict[str, Any]],
        tools: Optional[list[dict[str, Any]]] = None,
        temperature: float = 0.3,
        max_tokens: Optional[int] = 2048,
        reasoning_effort: Optional[str] = "low",
        model: Optional[str] = None,
    ) -> dict[str, Any]:
        selected_model = model or self.settings.sarvam_chat_model
        payload: dict[str, Any] = {
            "model": selected_model,
            "messages": messages,
            "temperature": temperature,
        }
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens
        if selected_model != "sarvam-105b-conversations" and reasoning_effort is not None:
            payload["reasoning_effort"] = reasoning_effort
        if tools:
            payload["tools"] = tools
            payload["tool_choice"] = "auto"

        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                f"{self.base_url}/v1/chat/completions",
                headers=self._headers(json_body=True),
                json=payload,
            )
            if resp.status_code >= 400:
                raise SarvamServiceError(
                    f"Sarvam chat request failed ({resp.status_code}): {resp.text[:200]}"
                )
            return resp.json()

    async def generate_draft_plan(
        self,
        user_goal: str,
        available_minutes: Optional[int] = None,
        language: str = "en-IN",
    ) -> DraftPlan:
        constraint = (
            f"User available time: {available_minutes} minutes."
            if available_minutes
            else "Infer a practical available_minutes total (e.g., 60-180 minutes) from the prompt."
        )
        messages = [
            {"role": "system", "content": f"{DOIT_SYSTEM_PROMPT}\n\n{PLAN_GENERATION_PROMPT}"},
            {
                "role": "user",
                "content": f"Language preference: {language}\n{constraint}\nGoal: {user_goal}",
            },
        ]
        data = await self.chat_completion(
            messages=messages, temperature=0.2, max_tokens=2048, reasoning_effort="low"
        )
        msg = data["choices"][0]["message"]
        raw_content = (msg.get("content") or msg.get("reasoning_content") or "").strip()

        if raw_content.startswith("```"):
            lines = raw_content.splitlines()
            raw_content = "\n".join(lines[1:-1] if lines[-1].startswith("```") else lines[1:])

        try:
            parsed = json.loads(raw_content)
            return DraftPlan.model_validate(parsed)
        except Exception as exc:
            raise SarvamServiceError(f"Failed to validate generated task plan: {exc}") from exc

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        filename: str = "recording.webm",
        content_type: str = "audio/webm",
        language_code: str = "hinglish",
    ) -> dict[str, Any]:
        is_hinglish = language_code.lower() in ("hinglish", "hi-en", "codemix")
        sarvam_lang = "unknown" if is_hinglish else language_code
        mode = "codemix" if is_hinglish else "transcribe"

        files = {"file": (filename, audio_bytes, content_type)}
        data: dict[str, str] = {
            "model": self.settings.sarvam_stt_model,
            "mode": mode,
            "language_code": sarvam_lang,
        }

        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                f"{self.base_url}/speech-to-text",
                headers=self._headers(json_body=False),
                files=files,
                data=data,
            )
            if resp.status_code >= 400:
                raise SarvamServiceError(
                    f"Sarvam STT request failed ({resp.status_code}): {resp.text[:200]}"
                )
            return resp.json()

    async def synthesize_speech(
        self,
        text: str,
        language_code: str = "hinglish",
        speaker: Optional[str] = None,
        coach_persona: str = "hinglish_buddy",
    ) -> dict[str, Any]:
        key = language_code.lower()
        if key in ("hi-en", "codemix"):
            key = "hinglish"
        persona_map = COACH_PERSONA_SPEAKERS.get(coach_persona, V4_PERSONA_BY_LANGUAGE)
        tts_lang, default_persona = persona_map.get(
            key, V4_PERSONA_BY_LANGUAGE.get(key, (language_code, "simran_enhi_customer"))
        )
        resolved_speaker = speaker if (speaker and "_" in speaker) else default_persona

        payload = {
            "text": text[:2400],
            "language_code": tts_lang,
            "model": self.settings.sarvam_tts_model,
            "speaker": resolved_speaker,
            "enable_preprocessing": True,
        }
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                f"{self.base_url}/text-to-speech",
                headers=self._headers(json_body=True),
                json=payload,
            )
            if resp.status_code >= 400:
                raise SarvamServiceError(
                    f"Sarvam TTS request failed ({resp.status_code}): {resp.text[:200]}"
                )
            return resp.json()

    async def decide(
        self,
        state: Any,
        questions: dict[str, Any],
        model: str = "sarvam-prism",
    ) -> dict[str, Any]:
        """
        Call Sarvam Decisions API (POST /v2/systemone) using sarvam-prism.
        Returns calibrated probabilities with 0 output tokens.
        """
        payload = {
            "model": model,
            "state": state,
            "questions": questions,
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{self.base_url}/v2/systemone",
                headers=self._headers(json_body=True),
                json=payload,
            )
            if resp.status_code >= 400:
                raise SarvamServiceError(
                    f"Sarvam Prism request failed ({resp.status_code}): {resp.text[:200]}"
                )
            return resp.json()

    async def extract_document_plan(
        self,
        file_bytes: bytes,
        filename: str,
        content_type: str,
        available_minutes: int = 120,
        language: str = "en-IN",
        instructions: str = "",
    ) -> dict[str, Any]:
        """
        Use Sarvam Vision (Document AI /doc-ai/v1/job/extract) to parse a PDF, image,
        or DOCX (syllabus, assignment, notes) into structured actionable tasks.
        """
        doc_lang = "hi-IN" if language.lower() in ("hinglish", "hi-en", "codemix") else language
        focus_hint = f" User instruction: {instructions.strip()}." if instructions.strip() else ""
        schema = {
            "type": "object",
            "properties": {
                "document_title": {
                    "type": "string",
                    "description": f"Short title summarizing the document or goal.{focus_hint}",
                },
                "summary": {
                    "type": "string",
                    "description": f"Concise 1-2 sentence summary aligned with user goal.{focus_hint}",
                },
                "action_items": {
                    "type": "array",
                    "description": f"Concrete actionable tasks extracted from the document.{focus_hint}",
                    "items": {
                        "type": "object",
                        "properties": {
                            "title": {"type": "string", "description": "Actionable task title"},
                            "description": {"type": "string", "description": "Brief task details"},
                            "estimated_minutes": {
                                "type": "integer",
                                "description": "Realistic estimated duration in minutes (10 to 120)",
                            },
                            "priority": {
                                "type": "string",
                                "description": "One of high, medium, or low",
                            },
                        },
                    },
                },
            },
        }

        files = [("file", (filename, file_bytes, content_type))]
        data = {
            "language": doc_lang,
            "output_format": "json",
            "mode": "basic",
            "schema": json.dumps(schema),
        }

        async with httpx.AsyncClient(timeout=60.0) as client:
            submit = await client.post(
                f"{self.base_url}/doc-ai/v1/job/extract",
                headers=self._headers(json_body=False),
                files=files,
                data=data,
            )
            if submit.status_code >= 400:
                raise SarvamServiceError(
                    f"Sarvam Vision submit failed ({submit.status_code}): {submit.text[:200]}"
                )
            job_id = submit.json().get("job_id")
            if not job_id:
                raise SarvamServiceError("Sarvam Vision did not return a job_id.")

            terminal = {"completed", "partially_completed", "failed", "rejected"}
            status_val = "pending"
            for _ in range(30):
                st = await client.get(
                    f"{self.base_url}/doc-ai/v1/job/{job_id}/status",
                    headers=self._headers(json_body=False),
                )
                if st.status_code >= 400:
                    raise SarvamServiceError(f"Sarvam Vision status failed ({st.status_code}).")
                status_val = str(st.json().get("status", "")).lower()
                if status_val in terminal:
                    break
                await asyncio.sleep(2)

            if status_val not in ("completed", "partially_completed"):
                raise SarvamServiceError(f"Sarvam Vision job ended with status '{status_val}'.")

            res = await client.get(
                f"{self.base_url}/doc-ai/v1/job/{job_id}/results",
                headers=self._headers(json_body=False),
            )
            if res.status_code >= 400:
                raise SarvamServiceError(f"Sarvam Vision results failed ({res.status_code}).")
            payload = res.json()
            extracted = payload.get("result") or payload

        raw_items = extracted.get("action_items") or []
        tasks = []
        for idx, item in enumerate(raw_items[:10]):
            t_title = str(item.get("title") or "").strip()
            if not t_title:
                continue
            prio = str(item.get("priority") or "medium").lower()
            if prio not in ("low", "medium", "high"):
                prio = "medium"
            est = int(item.get("estimated_minutes") or 30)
            est = max(10, min(240, est))
            tasks.append(
                {
                    "title": t_title[:200],
                    "description": str(item.get("description") or "")[:300],
                    "estimated_minutes": est,
                    "priority": prio,
                    "sort_order": idx,
                }
            )

        if not tasks:
            tasks = [
                {
                    "title": f"Review {filename} and outline first step",
                    "description": str(extracted.get("summary") or "Extracted via Sarvam Vision"),
                    "estimated_minutes": min(30, available_minutes),
                    "priority": "high",
                    "sort_order": 0,
                }
            ]

        total_est = sum(t["estimated_minutes"] for t in tasks)
        conflict_note = (
            f"Extracted tasks total {total_est} min vs. {available_minutes} min available. "
            "Trim or adjust durations below before approving."
            if total_est > available_minutes
            else None
        )

        draft = DraftPlan.model_validate(
            {
                "title": str(extracted.get("document_title") or f"Plan from {filename}")[:200],
                "goal": str(extracted.get("summary") or f"Execute action items from {filename}"),
                "available_minutes": available_minutes,
                "tasks": tasks,
                "conflict_note": conflict_note,
            }
        )
        return {
            "job_id": job_id,
            "extracted_summary": str(extracted.get("summary") or ""),
            "draft_plan": draft,
        }
