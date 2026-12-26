import base64
import json
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import SecretStr
from sarvam_conv_ai_sdk import (
    AsyncSamvaadAgent,
    InteractionConfig,
    InteractionType,
    Role,
    ServerAudioChunkMsg,
    ServerTranscriptMsg,
)
from sarvam_conv_ai_sdk.messages.types import UserIdentifierType

from app.core.config import Settings

LANG_CODE_TO_SAMVAAD_NAME: dict[str, str] = {
    "en-in": "English",
    "hinglish": "Hindi",
    "hi-in": "Hindi",
    "mr-in": "Marathi",
    "bn-in": "Bengali",
    "gu-in": "Gujarati",
    "kn-in": "Kannada",
    "ml-in": "Malayalam",
    "od-in": "Odia",
    "pa-in": "Punjabi",
    "ta-in": "Tamil",
    "te-in": "Telugu",
}


async def proxy_samvaad_focus_session(
    websocket: WebSocket,
    settings: Settings,
    user_id: str,
    context: dict[str, Any],
) -> None:
    """
    Headless backend proxy for Sarvam Samvaad Voice Agents (`sarvam-conv-ai-sdk`).
    - Terminates browser WebSocket (16-bit PCM mono 16kHz binary frames) on FastAPI.
    - Keeps SARVAM_API_KEY strictly server-side.
    - Seeds live Focus Mode context (user_name, task_title, plan_goal, elapsed_minutes,
      planned_minutes, next_task) into `agent_variables`.
    - Relays live transcripts & bot audio chunks back to the browser.
    """
    await websocket.accept()

    if not settings.is_samvaad_configured:
        await websocket.send_json(
            {
                "type": "error",
                "message": (
                    "Samvaad Voice Agent is not configured yet. Set SARVAM_VOICE_ORG_ID, "
                    "SARVAM_VOICE_WORKSPACE_ID, and SARVAM_VOICE_APP_ID in backend/.env."
                ),
            }
        )
        await websocket.close(code=1008)
        return

    lang_key = str(context.get("language", "hinglish")).lower()
    initial_lang = LANG_CODE_TO_SAMVAAD_NAME.get(lang_key, "Hindi")

    async def handle_transcript(msg: ServerTranscriptMsg) -> None:
        try:
            await websocket.send_json(
                {
                    "type": "transcript",
                    "role": "user" if msg.role == Role.USER else "assistant",
                    "content": msg.content,
                }
            )
        except Exception:
            pass

    async def handle_audio(msg: ServerAudioChunkMsg) -> None:
        try:
            audio_raw = getattr(msg, "audio", None) or getattr(msg, "data", None)
            if isinstance(audio_raw, (bytes, bytearray)):
                b64 = base64.b64encode(bytes(audio_raw)).decode("ascii")
            elif isinstance(audio_raw, str):
                b64 = audio_raw
            else:
                return
            await websocket.send_json({"type": "audio", "pcm_base64": b64, "sample_rate": 16000})
        except Exception:
            pass

    config = InteractionConfig(
        user_identifier_type=UserIdentifierType.CUSTOM,
        user_identifier=user_id,
        org_id=settings.sarvam_voice_org_id,
        workspace_id=settings.sarvam_voice_workspace_id,
        app_id=settings.sarvam_voice_app_id,
        interaction_type=InteractionType.CALL,
        sample_rate=16000,
        initial_language_name=initial_lang,
        agent_variables={
            "user_name": str(context.get("user_name", "Builder")),
            "task_title": str(context.get("task_title", "")),
            "plan_goal": str(context.get("plan_goal", "")),
            "planned_minutes": str(context.get("planned_minutes", 25)),
            "elapsed_minutes": str(context.get("elapsed_minutes", 0)),
            "next_task": str(context.get("next_task", "")),
        },
    )

    agent = AsyncSamvaadAgent(
        api_key=SecretStr(settings.sarvam_api_key),
        config=config,
        transcript_callback=handle_transcript,
        audio_callback=handle_audio,
    )

    try:
        await agent.start()
        await agent.wait_for_connect(timeout=8.0)
        await websocket.send_json(
            {
                "type": "connected",
                "interaction_id": agent.get_interaction_id(),
                "language": initial_lang,
            }
        )

        while True:
            incoming = await websocket.receive()
            if incoming.get("type") == "websocket.disconnect":
                break
            if incoming.get("bytes"):
                await agent.send_audio(incoming["bytes"])
            elif incoming.get("text"):
                try:
                    payload = json.loads(incoming["text"])
                    if payload.get("type") == "stop":
                        break
                    if payload.get("type") == "audio" and payload.get("pcm_base64"):
                        await agent.send_audio(base64.b64decode(payload["pcm_base64"]))
                except Exception:
                    pass
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        try:
            await websocket.send_json({"type": "error", "message": str(exc)})
        except Exception:
            pass
    finally:
        try:
            await agent.stop()
        except Exception:
            pass
