import uuid
from datetime import datetime

from sqlalchemy import Column, Date, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from app.database import Base
from app.utils.types import GUID


class Student(Base):
    """Extended profile for users with role='student'."""

    __tablename__ = "students"

    id           = Column(GUID(), primary_key=True, default=uuid.uuid4)
    user_id      = Column(GUID(), ForeignKey("users.id"), nullable=False, unique=True)
    class_id     = Column(GUID(), ForeignKey("classes.id"), nullable=False)
    roll_number  = Column(String(50))
    parent_email = Column(String(200), nullable=True)   # receives low-score alerts
    streak_count     = Column(Integer, default=0)        # consecutive active days
    last_active_date = Column(Date, nullable=True)       # date of last chat/quiz
    created_at   = Column(DateTime, default=datetime.utcnow)

    user   = relationship("User", foreign_keys=[user_id])
    class_ = relationship("Class_")
