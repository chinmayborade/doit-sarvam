from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["service"] == "doit-ai-backend"
    assert data["chat_model"] == "sarvam-105b"
    assert data["stt_model"] == "saaras:v4"
    assert data["tts_model"] == "bulbul:v4-flash"


def test_protected_endpoint_requires_auth():
    resp = client.get("/api/me")
    assert resp.status_code == 401
