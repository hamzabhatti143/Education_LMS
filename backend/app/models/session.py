import uuid
from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import relationship

from app.database import Base
from app.utils.types import GUID


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    student_id = Column(GUID(), ForeignKey("users.id"), nullable=False)
    subject_id = Column(GUID(), ForeignKey("subjects.id"), nullable=True)
    class_id = Column(GUID(), ForeignKey("classes.id"), nullable=False)
    school_id = Column(GUID(), ForeignKey("schools.id"), nullable=False)
    messages = Column(JSON, default=list)           # [{role, content, timestamp}]
    current_topic = Column(String(200), nullable=True)
    topics_covered = Column(JSON, default=list)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    student = relationship("User", foreign_keys=[student_id])
    subject = relationship("Subject")
    class_ = relationship("Class_")
    school = relationship("School")


class QuizResult(Base):
    __tablename__ = "quiz_results"

    id         = Column(GUID(), primary_key=True, default=uuid.uuid4)
    student_id = Column(GUID(), ForeignKey("users.id"), nullable=False)
    content_id = Column(GUID(), ForeignKey("contents.id"), nullable=True)   # which chapter
    subject_id = Column(GUID(), ForeignKey("subjects.id"), nullable=False)
    class_id   = Column(GUID(), ForeignKey("classes.id"), nullable=False)
    school_id  = Column(GUID(), ForeignKey("schools.id"), nullable=False)
    score      = Column(Integer, nullable=False)
    total      = Column(Integer, nullable=False)
    difficulty = Column(String(10), default="medium")   # easy | medium | hard
    weak_topics = Column(JSON, default=list)
    created_at  = Column(DateTime, default=datetime.utcnow)

    student = relationship("User", foreign_keys=[student_id])
    subject = relationship("Subject")
    class_ = relationship("Class_")
    school = relationship("School")
