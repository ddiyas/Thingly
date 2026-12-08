from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db import get_db
from app.llm import LLMProvider, OllamaProvider

router = APIRouter()


def get_llm() -> LLMProvider:
    return OllamaProvider()


@router.get("/health")
async def health(db: Session = Depends(get_db), llm: LLMProvider = Depends(get_llm)) -> dict:
    try:
        db.execute(text("SELECT 1"))
        database = {"ok": True}
    except SQLAlchemyError as e:  # report, don't crash, so the UI can show what's wrong
        database = {"ok": False, "error": str(e)}
    llm_status = await llm.health()
    return {"ok": database["ok"] and llm_status["ok"], "database": database, "llm": llm_status}
