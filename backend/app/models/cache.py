import uuid
from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String

from app.database import Base
from app.utils.types import GUID


class QuizCache(Base):
    __tablename__ = "quiz_cache"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    content_id = Column(GUID(), ForeignKey("contents.id"), nullable=False, unique=True, index=True)
    subject_name = Column(String(100))
    chapter_name = Column(String(200))
    num_questions = Column(Integer, default=10)
    questions = Column(JSON, nullable=False)        # list[{question, options, correct_answer, explanation}]
    created_at = Column(DateTime, default=datetime.utcnow)


class SummaryCache(Base):
    __tablename__ = "summary_cache"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    content_id = Column(GUID(), ForeignKey("contents.id"), nullable=False, unique=True, index=True)
    subject_name = Column(String(100))
    chapter_name = Column(String(200))
    qa_pairs = Column(JSON, default=list)           # [{question, answer}]
    key_definitions = Column(JSON, default=list)    # [{term, definition}]
    short_notes = Column(JSON, default=list)        # [string]
    created_at = Column(DateTime, default=datetime.utcnow)
