import base64
import json
from typing import Any

from fastapi import WebSocket
from loguru import logger
from pipecat.frames.frames import (
    EndFrame,
    Frame,
    InputAudioRawFrame,
    LLMFullResponseEndFrame,
    LLMRunFrame,
    OutputAudioRawFrame,
    TextFrame,
    TranscriptionFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    LLMContextAggregatorPair,
)
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.serializers.base_serializer import FrameSerializer
from pipecat.services.sarvam.llm import SarvamLLMService
from pipecat.services.sarvam.stt import SarvamRealtimeSTTService
from pipecat.services.sarvam.tts import SarvamTTSService
from pipecat.transports.websocket.fastapi import (
    FastAPIWebsocketParams,
    FastAPIWebsocketTransport,
)

from app.core.config import Settings
from app.services.sarvam_client import resolve_v4_voice

SAMPLE_RATE = 16000


class DoitBrowserSerializer(FrameSerializer):
    """
    Lightweight JSON + 16kHz PCM serializer for DOIT's browser WebSocket client.
    - Inbound: raw 16-bit PCM mono binary frames -> InputAudioRawFrame, or {"type":"stop"} -> EndFrame.
    - Outbound: OutputAudioRawFrame -> {"type":"audio","pcm_base64":...,"sample_rate":16000}.
    """

    async def serialize(self, frame: Frame) -> list[str | bytes]:
        if isinstance(frame, OutputAudioRawFrame):
            b64 = base64.b64encode(frame.audio).decode("ascii")
            return [
                json.dumps(
                    {
                        "type": "audio",
                        "pcm_base64": b64,
                        "sample_rate": frame.sample_rate or SAMPLE_RATE,
                    }
                )
            ]
        return []

    async def deserialize(self, data: str | bytes) -> list[Frame]:
        if isinstance(data, (bytes, bytearray)):
            return [
                InputAudioRawFrame(
                    audio=bytes(data),
                    sample_rate=SAMPLE_RATE,
                    num_channels=1,
                )
            ]
        if isinstance(data, str):
            try:
                payload = json.loads(data)
            except Exception:
                return []
            if payload.get("type") == "stop":
                return [EndFrame()]
            if payload.get("type") == "audio" and payload.get("pcm_base64"):
                return [
                    InputAudioRawFrame(
                        audio=base64.b64decode(payload["pcm_base64"]),
                        sample_rate=SAMPLE_RATE,
                        num_channels=1,
                    )
                ]
        return []


class BrowserTranscriptRelay(FrameProcessor):
    """Forwards user STT transcriptions and assistant LLM responses to the browser UI as JSON."""

    def __init__(self, websocket: WebSocket) -> None:
        super().__init__()
        self._websocket = websocket
        self._assistant_buffer: list[str] = []

    async def process_frame(self, frame: Frame, direction: FrameDirection) -> None:
        await super().process_frame(frame, direction)

        if isinstance(frame, TranscriptionFrame) and frame.text.strip():
            try:
                await self._websocket.send_json(
                    {
                        "type": "transcript",
                        "role": "user",
                        "content": frame.text.strip(),
                    }
                )
            except Exception:
                pass
        elif isinstance(frame, TextFrame) and frame.text:
            self._assistant_buffer.append(frame.text)
        elif isinstance(frame, LLMFullResponseEndFrame):
            full_text = "".join(self._assistant_buffer).strip()
            self._assistant_buffer.clear()
            if full_text:
                try:
                    await self._websocket.send_json(
                        {
                            "type": "transcript",
                            "role": "assistant",
                            "content": full_text,
                        }
                    )
                except Exception:
                    pass

        await self.push_frame(frame, direction)


def build_focus_voice_system_prompt(context: dict[str, Any]) -> str:
    user_name = str(context.get("user_name") or "Builder")
    task_title = str(context.get("task_title") or "your current focus task")
    plan_goal = str(context.get("plan_goal") or "")
    planned_minutes = int(context.get("planned_minutes") or 25)
    elapsed_minutes = int(context.get("elapsed_minutes") or 0)
    next_task = str(context.get("next_task") or "")
    language = str(context.get("language") or "hinglish")

    goal_line = f"Parent plan goal: {plan_goal}." if plan_goal else ""
    next_line = f"Next upcoming task: {next_task}." if next_task else "This is the final task on their list."

    return (
        f"You are DOIT's calm, encouraging female topic-expert voice mentor helping {user_name} "
        f"stay focused and avoid procrastination.\n"
        f"Active focus task: '{task_title}'. {goal_line}\n"
        f"Focus timer: {elapsed_minutes} minutes focused so far out of {planned_minutes} planned minutes. "
        f"{next_line}\n"
        f"Voice rules:\n"
        f"- Speak naturally in {language} (auto-adapt if the user code-mixes Hinglish/Indic languages).\n"
        f"- Always use female first-person grammar in Hindi/Hinglish/Marathi.\n"
        f"- Keep every spoken reply concise (2 to 4 short sentences), clear, and free of markdown, "
        f"bullet symbols, or emojis so it sounds great aloud.\n"
        f"- Explain concepts with simple real-world analogies, answer doubts immediately, and if the user "
        f"says they finished the task, congratulate them warmly mentioning their {elapsed_minutes} focused minutes."
    )


async def run_pipecat_focus_voice_session(
    websocket: WebSocket,
    settings: Settings,
    context: dict[str, Any],
) -> None:
    """
    Real-time browser voice agent built with Pipecat + Sarvam AI:
    Browser Mic (16kHz PCM) -> FastAPIWebsocketTransport -> SarvamRealtimeSTTService (saaras:v4)
    -> LLMContext -> SarvamLLMService (sarvam-105b-conversations) -> SarvamTTSService (bulbul:v4-flash)
    -> FastAPIWebsocketTransport -> Browser Speaker.
    """
    await websocket.accept()

    if not settings.is_sarvam_configured:
        await websocket.send_json(
            {
                "type": "error",
                "message": "SARVAM_API_KEY is not configured in backend/.env.",
            }
        )
        await websocket.close(code=1008)
        return

    language = str(context.get("language") or "hinglish")
    coach_persona = str(context.get("coach_persona") or "hinglish_buddy")
    tts_lang, tts_voice = resolve_v4_voice(language, coach_persona)
    # bulbul:v4-flash does not have ml-IN/od-IN personas; fallback to en-IN female tutor voice
    tts_model = "bulbul:v4-flash"

    transport = FastAPIWebsocketTransport(
        websocket=websocket,
        params=FastAPIWebsocketParams(
            audio_in_enabled=True,
            audio_out_enabled=True,
            audio_in_sample_rate=SAMPLE_RATE,
            audio_out_sample_rate=SAMPLE_RATE,
            add_wav_header=False,
            serializer=DoitBrowserSerializer(),
        ),
    )

    stt = SarvamRealtimeSTTService(
        api_key=settings.sarvam_api_key,
        settings=SarvamRealtimeSTTService.Settings(
            model="saaras:v4",
            language=None,  # Auto-detect across Indic languages & Hinglish
            mode="transcribe",
            stream_type="fast",
        ),
    )

    llm = SarvamLLMService(
        api_key=settings.sarvam_api_key,
        settings=SarvamLLMService.Settings(model="sarvam-105b-conversations"),
    )

    tts = SarvamTTSService(
        api_key=settings.sarvam_api_key,
        settings=SarvamTTSService.Settings(
            model=tts_model,
            voice=tts_voice,
            language=tts_lang,
            pace=0.95,
            pitch=0.15,
            min_buffer_size=30,
        ),
        sample_rate=SAMPLE_RATE,
    )

    messages: list[dict[str, str]] = [
        {"role": "system", "content": build_focus_voice_system_prompt(context)}
    ]
    llm_context = LLMContext(messages)
    context_aggregator = LLMContextAggregatorPair(llm_context)
    user_transcript_relay = BrowserTranscriptRelay(websocket)
    assistant_transcript_relay = BrowserTranscriptRelay(websocket)

    pipeline = Pipeline(
        [
            transport.input(),
            stt,
            user_transcript_relay,
            context_aggregator.user(),
            llm,
            assistant_transcript_relay,
            tts,
            transport.output(),
            context_aggregator.assistant(),
        ]
    )

    task = PipelineTask(
        pipeline,
        params=PipelineParams(
            audio_in_sample_rate=SAMPLE_RATE,
            audio_out_sample_rate=SAMPLE_RATE,
            allow_interruptions=True,
        ),
    )

    @transport.event_handler("on_client_connected")
    async def on_client_connected(_transport: Any, _client: Any) -> None:
        logger.info("DOIT Pipecat Focus Voice client connected")
        try:
            await websocket.send_json(
                {
                    "type": "connected",
                    "pipeline": "pipecat+sarvam",
                    "voice": tts_voice,
                    "language": tts_lang,
                }
            )
        except Exception:
            pass
        task_title = str(context.get("task_title") or "your focus task")
        messages.append(
            {
                "role": "system",
                "content": (
                    f"Greet the user warmly in 1 very short sentence (under 18 words) and ask how "
                    f"you can help with '{task_title}'."
                ),
            }
        )
        await task.queue_frames([LLMRunFrame()])

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(_transport: Any, _client: Any) -> None:
        logger.info("DOIT Pipecat Focus Voice client disconnected")
        await task.cancel()

    runner = PipelineRunner(handle_sigint=False)
    try:
        await runner.run(task)
    except Exception as exc:
        logger.warning(f"Pipecat focus voice session ended: {exc}")
        try:
            await websocket.send_json({"type": "error", "message": str(exc)})
        except Exception:
            pass
