from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings, get_settings
from app.main import app


def _override_user() -> AuthenticatedUser:
    return AuthenticatedUser(id="user-focus-1", email="focus@doit.ai", name="Chinmay")


def test_focus_voice_config_reports_pipecat_ready_with_sarvam_key():
    app.dependency_overrides[get_settings] = lambda: Settings(sarvam_api_key="sk_test_key")
    try:
        client = TestClient(app)
        resp = client.get("/api/focus/voice/config")
        assert resp.status_code == 200
        data = resp.json()
        assert data["pipecat_ready"] is True
        assert data["pipeline"] == "pipecat+sarvam"
        assert data["sample_rate"] == 16000
    finally:
        app.dependency_overrides.clear()


def test_pipecat_focus_prompt_and_serializer_work_offline():
    import asyncio
    from pipecat.frames.frames import InputAudioRawFrame, OutputAudioRawFrame
    from app.services.pipecat_voice import DoitBrowserSerializer, build_focus_voice_system_prompt

    prompt = build_focus_voice_system_prompt(
        {
            "user_name": "Chinmay",
            "task_title": "Python loops",
            "plan_goal": "Learn Python",
            "planned_minutes": 30,
            "elapsed_minutes": 18,
            "next_task": "Python functions",
            "language": "hinglish",
        }
    )
    assert "Python loops" in prompt
    assert "18 minutes focused" in prompt
    assert "Python functions" in prompt

    serializer = DoitBrowserSerializer()
    in_frames = asyncio.run(serializer.deserialize(b"\x00\x01\x02\x03"))
    assert len(in_frames) == 1
    assert isinstance(in_frames[0], InputAudioRawFrame)
    assert in_frames[0].sample_rate == 16000

    out_payloads = asyncio.run(
        serializer.serialize(OutputAudioRawFrame(audio=b"\x01\x02", sample_rate=16000, num_channels=1))
    )
    assert len(out_payloads) == 1
    assert '"type": "audio"' in out_payloads[0]


def test_focus_celebrate_returns_message_and_audio_without_live_credits():
    app.dependency_overrides[get_current_user] = _override_user
    app.dependency_overrides[get_settings] = lambda: Settings(sarvam_api_key="sk_test_key")

    mock_chat = AsyncMock(
        return_value={
            "choices": [
                {
                    "message": {
                        "content": "Shabash Chinmay! Tumne 25 minutes focus karke Python loops complete kar liya."
                    }
                }
            ]
        }
    )
    mock_tts = AsyncMock(return_value={"audios": ["UklGRiQAAABXQVZF"]})

    try:
        with (
            patch("app.api.routes.SarvamClient.chat_completion", mock_chat),
            patch("app.api.routes.SarvamClient.synthesize_speech", mock_tts),
        ):
            client = TestClient(app)
            resp = client.post(
                "/api/focus/expert/celebrate",
                json={
                    "task_title": "Python loops",
                    "planned_minutes": 25,
                    "actual_minutes": 25,
                    "next_task_title": "Python functions",
                    "remaining_tasks_count": 2,
                    "language": "hinglish",
                    "coach_persona": "hinglish_buddy",
                    "include_audio": True,
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert data["actual_minutes"] == 25
            assert data["planned_minutes"] == 25
            assert "25 minutes" in data["message"]
            assert data["audio_base64"] == "UklGRiQAAABXQVZF"
            mock_chat.assert_awaited_once()
            mock_tts.assert_awaited_once()
    finally:
        app.dependency_overrides.clear()


def test_focus_expert_ask_injects_live_timer_context():
    app.dependency_overrides[get_current_user] = _override_user
    # Disable sarvam_api_key so it skips ManagedAgentService and hits the mocked chat_completion fallback
    app.dependency_overrides[get_settings] = lambda: Settings(sarvam_api_key="")

    mock_chat = AsyncMock(
        return_value={
            "choices": [
                {"message": {"content": "For loop sequence pe chalta hai, while loop condition pe."}}
            ]
        }
    )

    try:
        with patch("app.api.routes.SarvamClient.chat_completion", mock_chat):
            client = TestClient(app)
            resp = client.post(
                "/api/focus/expert/ask",
                json={
                    "task_title": "Python loops",
                    "plan_goal": "Learn Python basics",
                    "planned_minutes": 30,
                    "elapsed_minutes": 14,
                    "session_status": "running",
                    "next_task_title": "Python functions",
                    "question": "Difference between for and while loop?",
                    "language": "hinglish",
                },
            )
            assert resp.status_code == 200
            data = resp.json()
            assert "For loop" in data["answer"]
            sent_messages = mock_chat.call_args.kwargs["messages"]
            system_prompt = sent_messages[0]["content"]
            assert "elapsed=14m / planned=30m" in system_prompt
            assert "next_task='Python functions'" in system_prompt
    finally:
        app.dependency_overrides.clear()
