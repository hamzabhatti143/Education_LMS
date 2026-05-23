import uuid
from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base
from app.utils.types import GUID


class Content(Base):
    __tablename__ = "contents"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    title = Column(String(200))
    chapter_name = Column(String(200))
    subject_id = Column(GUID(), ForeignKey("subjects.id"), nullable=False)
    class_id = Column(GUID(), ForeignKey("classes.id"), nullable=False)
    school_id = Column(GUID(), ForeignKey("schools.id"), nullable=False)
    file_type = Column(String(20))                  # pdf | docx | image | video_link
    file_path = Column(String(500))
    extracted_text = Column(Text, nullable=True)
    topics_json    = Column(Text, nullable=True)      # JSON: [{heading, text, word_count}, ...]
    chapter_index  = Column(Integer, nullable=True)   # order within the same book (0-based)
    is_published = Column(Boolean, default=False)
    is_processed = Column(Boolean, default=False)
    uploaded_by = Column(GUID(), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    subject = relationship("Subject", back_populates="contents")
    class_ = relationship("Class_")
    school = relationship("School")
    uploader = relationship("User", foreign_keys=[uploaded_by])
