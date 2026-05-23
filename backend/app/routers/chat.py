import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy.orm import Session

from app.agents.tutor_agent import tutor_agent
from app.database import get_db
from app.models.content import Content
from app.models.session import ChatSession
from app.models.student import Student
from app.models.subject import Subject, student_subjects
from app.utils.auth import require_role

limiter = Limiter(key_func=get_remote_address)

router = APIRouter()


# ── Schemas ────────────────────────────────────────────────────────────────────

class MessageBody(BaseModel):
    message:    str
    subject_id: str | None = None
    session_id: str | None = None


# ── Helpers ────────────────────────────────────────────────────────────────────

def _get_student_record(user_id, db: Session) -> Student:
    stu = db.query(Student).filter(Student.user_id == user_id).first()
    if not stu:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student profile not found. Contact your teacher.",
        )
    return stu


def _session_out(s: ChatSession) -> dict:
    return {
        "session_id":     str(s.id),
        "subject_id":     str(s.subject_id) if s.subject_id else None,
        "class_id":       str(s.class_id),
        "current_topic":  s.current_topic,
        "topics_covered": s.topics_covered or [],
        "message_count":  len(s.messages or []),
        "is_active":      s.is_active,
        "created_at":     s.created_at.isoformat(),
        "updated_at":     s.updated_at.isoformat() if s.updated_at else None,
    }


def _make_session(user_id, school_id, class_id, subject_id, db: Session) -> ChatSession:
    session = ChatSession(
        id=uuid.uuid4(),
        student_id=user_id,
        subject_id=subject_id or None,
        class_id=class_id,
        school_id=school_id,
        messages=[],
        current_topic=None,
        topics_covered=[],
        is_active=True,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


# ── Routes ─────────────────────────────────────────────────────────────────────

@router.get("/subjects")
def get_available_subjects(
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    """Return subjects where student is enrolled AND has published + processed content."""
    enrolled_sub = (
        db.query(student_subjects.c.subject_id)
        .filter(student_subjects.c.student_id == current_user.id)
        .subquery()
    )
    rows = (
        db.query(Subject)
        .join(Content, Content.subject_id == Subject.id)
        .filter(
            Subject.id.in_(enrolled_sub),
            Subject.school_id == current_user.school_id,
            Subject.is_active  == True,
            Content.is_published == True,
            Content.is_processed == True,
        )
        .distinct()
        .all()
    )
    return [{"subject_id": str(s.id), "subject_name": s.name} for s in rows]


@router.post("/session/new", status_code=status.HTTP_201_CREATED)
def new_session(
    subject_id: str | None = None,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    """Open a fresh chat session (deactivates any existing active session for the same subject)."""
    stu = _get_student_record(current_user.id, db)

    if subject_id:
        db.query(ChatSession).filter(
            ChatSession.student_id == current_user.id,
            ChatSession.subject_id == subject_id,
            ChatSession.is_active  == True,
        ).update({"is_active": False})
        db.commit()

    session = _make_session(
        user_id=current_user.id,
        school_id=current_user.school_id,
        class_id=stu.class_id,
        subject_id=subject_id,
        db=db,
    )
    return _session_out(session)


def _update_streak(stu: Student, db: Session) -> None:
    """Increment streak if student is active today; reset if a day was skipped."""
    today = date.today()
    if stu.last_active_date == today:
        return
    if stu.last_active_date and (today - stu.last_active_date).days == 1:
        stu.streak_count = (stu.streak_count or 0) + 1
    else:
        stu.streak_count = 1
    stu.last_active_date = today


@router.post("/message")
@limiter.limit("30/minute")
async def send_message(
    request: Request,
    body: MessageBody,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    stu = _get_student_record(current_user.id, db)

    # Resolve or create session
    if body.session_id:
        session = (
            db.query(ChatSession)
            .filter(
                ChatSession.id         == body.session_id,
                ChatSession.student_id == current_user.id,
            )
            .first()
        )
        if not session:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
    else:
        session = _make_session(
            user_id=current_user.id,
            school_id=current_user.school_id,
            class_id=stu.class_id,
            subject_id=body.subject_id,
            db=db,
        )

    # Sync subject_id if the student is switching subjects mid-conversation
    if body.subject_id and str(session.subject_id or "") != body.subject_id:
        session.subject_id = body.subject_id
        db.commit()

    _update_streak(stu, db)
    db.commit()

    # Use the subject's class for vector search (matches where content was uploaded)
    class_id = str(stu.class_id)
    if session.subject_id:
        sub = db.query(Subject).filter(Subject.id == session.subject_id).first()
        if sub:
            class_id = str(sub.class_id)

    reply = await tutor_agent.chat(
        student_name=current_user.full_name or "Student",
        message=body.message,
        session_id=str(session.id),
        school_id=str(current_user.school_id),
        class_id=class_id,
        subject_id=str(session.subject_id) if session.subject_id else "",
        db=db,
    )

    return {
        "session_id": str(session.id),
        "reply":      reply,
    }


@router.get("/session/{session_id}")
def get_session(
    session_id: str,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    session = (
        db.query(ChatSession)
        .filter(
            ChatSession.id         == session_id,
            ChatSession.student_id == current_user.id,
        )
        .first()
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")

    return {
        **_session_out(session),
        "messages": session.messages or [],
    }


@router.get("/streak")
def get_streak(
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    """Return the student's current study streak."""
    stu = _get_student_record(current_user.id, db)
    return {
        "streak_count":     stu.streak_count or 0,
        "last_active_date": stu.last_active_date.isoformat() if stu.last_active_date else None,
    }


@router.get("/sessions")
def list_sessions(
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    sessions = (
        db.query(ChatSession)
        .filter(ChatSession.student_id == current_user.id)
        .order_by(ChatSession.updated_at.desc())
        .limit(20)
        .all()
    )
    return [_session_out(s) for s in sessions]
