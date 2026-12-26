from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.main import app


def _override_user() -> AuthenticatedUser:
    return AuthenticatedUser(id="user-voice-1", email="voice@doit.ai", name="Voice Tester")


def test_voice_transcribe_rejects_unsupported_mime_type():
    app.dependency_overrides[get_current_user] = _override_user
    try:
        client = TestClient(app)
        resp = client.post(
            "/api/voice/transcribe",
            files={"file": ("malware.exe", b"not-audio", "application/octet-stream")},
            data={"language_code": "hinglish"},
        )
        assert resp.status_code == 400
        assert "Unsupported audio format" in resp.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_voice_transcribe_rejects_empty_audio():
    app.dependency_overrides[get_current_user] = _override_user
    try:
        client = TestClient(app)
        resp = client.post(
            "/api/voice/transcribe",
            files={"file": ("empty.webm", b"", "audio/webm")},
            data={"language_code": "hinglish"},
        )
        assert resp.status_code == 400
        assert "empty" in resp.json()["detail"].lower()
    finally:
        app.dependency_overrides.clear()


def test_bulbul_v4_personas_are_valid_voice_language_style_ids():
    from app.services.sarvam_client import V4_PERSONA_BY_LANGUAGE

    expected = (
        "en-in",
        "hinglish",
        "hi-in",
        "mr-in",
        "bn-in",
        "gu-in",
        "kn-in",
        "ml-in",
        "od-in",
        "pa-in",
        "ta-in",
        "te-in",
    )
    for key in expected:
        lang_code, speaker = V4_PERSONA_BY_LANGUAGE[key]
        assert lang_code.endswith("-IN")
        # bulbul:v4-flash rejects short names; persona IDs always have 3 underscore-separated tokens
        assert len(speaker.split("_")) == 3
    assert V4_PERSONA_BY_LANGUAGE["hinglish"] == ("hi-IN", "simran_enhi_customer")


def test_all_three_female_coach_personas_have_valid_bulbul_v4_speakers():
    from app.services.sarvam_client import COACH_PERSONA_SPEAKERS

    assert set(COACH_PERSONA_SPEAKERS.keys()) == {
        "hinglish_buddy",
        "calm_companion",
        "strict_coach",
    }
    for persona, langs in COACH_PERSONA_SPEAKERS.items():
        for lang_key in ("en-in", "hinglish", "hi-in", "mr-in"):
            lang_code, speaker = langs[lang_key]
            assert lang_code in ("en-IN", "hi-IN", "mr-IN")
            assert len(speaker.split("_")) == 3, f"Invalid v4 speaker for {persona}/{lang_key}"
