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
        "message": "VenueFlow Deterministic Engine v2.0",
        "engine": "Little's Law Crowd-Flow"
    }


def test_unknown_api_route_returns_404():
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
