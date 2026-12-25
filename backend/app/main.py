from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as api_router
from app.core.config import get_settings

settings = get_settings()

app = FastAPI(
    title="DOIT - AI Backend",
    description="AI-powered Personal Execution Agent powered by Sarvam AI & Supabase",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/")
async def root() -> dict:
    return {
        "name": "DOIT - AI",
        "tagline": "Stop managing tasks. Start getting them done.",
        "docs": "/docs",
        "health": "/api/health",
    }
