from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session
from app.core.security import bearer_token
from app.db.session import get_session
from . import service
from .schemas import NotificationsReadAllOut

router = APIRouter(prefix="/notifications", tags=["notifications"])


class ReadState(BaseModel):
    model_config = ConfigDict(extra="forbid")
    isRead: bool = True


@router.get("")
def inbox(offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100),
          token: str = Depends(bearer_token), session: Session = Depends(get_session)):
    return service.inbox(session, token, offset, limit)


@router.post("/read-all", response_model=NotificationsReadAllOut)
def read_all(token: str = Depends(bearer_token), session: Session = Depends(get_session)):
    """Mark every unread notification of the caller as read.

    Declared before the `/{notification_id}` routes so the literal path is never captured
    by a path-parameter route. `updatedCount` counts rows actually changed, so the call is
    idempotent. `unreadCount` is re-read inside the same transaction and is NOT guaranteed
    to be 0: a notification committed concurrently, after the update and before the count,
    is still reported as unread.
    """
    return service.read_all(session, token)


@router.get("/{notification_id}")
def detail(notification_id: str, token: str = Depends(bearer_token), session: Session = Depends(get_session)):
    return service.detail(session, token, notification_id)


@router.patch("/{notification_id}")
def mark(notification_id: str, body: ReadState, token: str = Depends(bearer_token), session: Session = Depends(get_session)):
    return service.detail(session, token, notification_id, body.isRead)


@router.post("/{notification_id}/update")
def mark_over_post(notification_id: str, body: ReadState, token: str = Depends(bearer_token), session: Session = Depends(get_session)):
    """The same read-state update as the PATCH route, for clients that cannot send PATCH."""
    return service.detail(session, token, notification_id, body.isRead)
