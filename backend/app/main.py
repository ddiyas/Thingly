from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import demo, health, imports, insights, notebooks, notes, notion, partner, search
from app.api.health import get_llm
from app.config import get_settings
from app.db import SessionLocal, engine
from app.services import search as search_service
from app.services.worker import Worker


def build_worker() -> Worker:
    from app.services.insights import scan_after_index

    return Worker(SessionLocal, get_llm, after_index=scan_after_index)


@asynccontextmanager
async def lifespan(app: FastAPI):
    with engine.begin() as conn:
        search_service.ensure_schema(conn)
    worker = getattr(app.state, "worker", None)
    if worker is None:
        worker = app.state.worker = build_worker()
    if get_settings().background_worker:
        worker.start()
    yield
    await worker.stop()


def create_app() -> FastAPI:
    app = FastAPI(title="Thingly", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_settings().cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    for module in (health, notebooks, notes, partner, imports, search, insights, notion, demo):
        app.include_router(module.router, prefix="/api")
    return app


app = create_app()
