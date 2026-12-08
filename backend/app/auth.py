"""Who is making the request. In local mode it is always the one local user;
hosted mode will replace this dependency with real session/token auth."""

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import User


def current_user(db: Session = Depends(get_db)) -> User:
    settings = get_settings()
    if not settings.local_mode:
        raise HTTPException(status_code=501, detail="Hosted auth is not implemented yet")
    query = select(User).where(User.email == settings.local_user_email)
    user = db.scalar(query)
    if user is None:
        db.add(User(email=settings.local_user_email))
        try:
            db.commit()
        except IntegrityError:
            # Another request created the user at the same moment (e.g. the app's first two calls).
            db.rollback()
        user = db.scalar(query)
    return user
