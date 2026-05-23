import uuid
from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, String
from sqlalchemy.orm import relationship

from app.database import Base
from app.utils.types import GUID


class School(Base):
    __tablename__ = "schools"

    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    name = Column(String(200), nullable=False)
    code = Column(String(50), unique=True, nullable=False)
    institution_type = Column(String(50))           # school / college / university
    domain = Column(String(200))
    is_active = Column(Boolean, default=True)
    teacher_auto_approve = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    teachers = relationship("User", back_populates="school", foreign_keys="User.school_id")
    classes = relationship("Class_", back_populates="school")
