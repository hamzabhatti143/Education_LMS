import uuid
from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Boolean, String, Table
from sqlalchemy.orm import relationship

from app.database import Base
from app.utils.types import GUID

student_subjects = Table(
    "student_subjects",
    Base.metadata,
    Column("student_id", GUID(), ForeignKey("users.id"), primary_key=True),
    Column("subject_id", GUID(), ForeignKey("subjects.id"), primary_key=True),
    Column("assigned_at", DateTime, default=datetime.utcnow),
)


class Subject(Base):
    __tablename__ = "subjects"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), nullable=False)
    class_id = Column(GUID(), ForeignKey("classes.id"), nullable=False)
    school_id = Column(GUID(), ForeignKey("schools.id"), nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    class_ = relationship("Class_", back_populates="subjects")
    school = relationship("School")
    students = relationship("User", secondary=student_subjects, backref="subjects")
    contents = relationship("Content", back_populates="subject")
