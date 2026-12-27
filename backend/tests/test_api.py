import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health_check():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "message": "VenueFlow Offline Operations Platform v5.0",
        "engine": "Standalone Browser Engine + Jülich/MADRAS Physics Model"
    }


def test_unknown_api_route_returns_404():
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404


def test_cors_origins_env_parsing(monkeypatch):
    from main import _get_allowed_origins

    monkeypatch.setenv("CORS_ORIGINS", "https://venueflow.vercel.app/, https://ops.example.com")
    monkeypatch.setenv("FRONTEND_URL", "https://preview.venueflow.vercel.app/")
    assert _get_allowed_origins() == [
        "https://venueflow.vercel.app",
        "https://ops.example.com",
        "https://preview.venueflow.vercel.app",
    ]
