from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import health, imports, notebooks, notes, partner
from app.config import get_settings


def create_app() -> FastAPI:
    app = FastAPI(title="Thingly")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_settings().cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    for module in (health, notebooks, notes, partner, imports):
        app.include_router(module.router, prefix="/api")
    return app


app = create_app()
