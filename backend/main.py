from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import os

app = FastAPI(
    title="VenueFlow API",
    description="Optional static host for the standalone VenueFlow v5 offline crowd-safety platform.",
    version="5.0.0"
)

# Configure CORS via environment variables for cloud deployments (Vercel + Render/Cloud Run)
DEFAULT_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


def _get_allowed_origins() -> list[str]:
    env_origins = os.getenv("CORS_ORIGINS") or os.getenv("ALLOWED_ORIGINS") or ""
    origins = [origin.strip().rstrip("/") for origin in env_origins.split(",") if origin.strip()]
    frontend_url = (os.getenv("FRONTEND_URL") or "").strip().rstrip("/")
    if frontend_url:
        origins.append(frontend_url)
    return list(dict.fromkeys(origins)) if origins else DEFAULT_ORIGINS


app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check():
    """Health check endpoint."""
    return {
        "status": "ok",
        "message": "VenueFlow Offline Operations Platform v5.0",
        "engine": "Standalone Browser Engine + Jülich/MADRAS Physics Model"
    }


# Serve frontend static files (when built)
frontend_build = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend", "dist"))
if os.path.exists(frontend_build):
    assets_dir = os.path.join(frontend_build, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")

        requested = os.path.abspath(os.path.join(frontend_build, full_path))
        if full_path and requested.startswith(frontend_build + os.sep) and os.path.isfile(requested):
            return FileResponse(requested)

        return FileResponse(os.path.join(frontend_build, "index.html"))
