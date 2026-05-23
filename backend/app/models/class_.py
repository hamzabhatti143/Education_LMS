import uuid
from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, String, Table
from sqlalchemy.orm import relationship

from app.database import Base
from app.utils.types import GUID

# Many-to-many: multiple teachers can be assigned to the same class
teacher_classes = Table(
    "teacher_classes",
    Base.metadata,
    Column("teacher_id", GUID(), ForeignKey("users.id"),   nullable=False, primary_key=True),
    Column("class_id",   GUID(), ForeignKey("classes.id"), nullable=False, primary_key=True),
    Column("assigned_at", DateTime, default=datetime.utcnow),
)


class Class_(Base):
    __tablename__ = "classes"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), nullable=False)
    school_id = Column(GUID(), ForeignKey("schools.id"), nullable=False)
    # kept nullable — used only as "created by" reference, not for access control
    teacher_id = Column(GUID(), ForeignKey("users.id"), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    school    = relationship("School", back_populates="classes")
    subjects  = relationship("Subject", back_populates="class_")
    # All teachers assigned to this class
    teachers  = relationship("User", secondary=teacher_classes, backref="assigned_classes")
