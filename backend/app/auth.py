"""Who is making the request. In local mode it is always the one local user;
hosted mode will replace this dependency with real session/token auth."""

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import User


def current_user(db: Session = Depends(get_db)) -> User:
    settings = get_settings()
    if not settings.local_mode:
        raise HTTPException(status_code=501, detail="Hosted auth is not implemented yet")
    user = db.scalar(select(User).where(User.email == settings.local_user_email))
    if user is None:
        user = User(email=settings.local_user_email)
        db.add(user)
        db.commit()
    return user
