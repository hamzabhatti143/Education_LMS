import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.school import School
from app.models.user import User
from app.utils.auth import hash_password, require_role
from app.utils.helpers import generate_school_code

router = APIRouter()


# ── Schemas ────────────────────────────────────────────────────────────────────

class SchoolRegisterBody(BaseModel):
    school_name:      str = Field(..., min_length=2, max_length=200)
    institution_type: str = Field(default="school")
    admin_email:      str
    password:         str = Field(..., min_length=8)


class SchoolUpdateBody(BaseModel):
    name:                 str  | None = None
    institution_type:     str  | None = None
    domain:               str  | None = None
    teacher_auto_approve: bool | None = None


# ── Helpers ────────────────────────────────────────────────────────────────────

def _school_out(school: School) -> dict:
    return {
        "id":                   str(school.id),
        "name":                 school.name,
        "code":                 school.code,
        "institution_type":     school.institution_type,
        "domain":               school.domain,
        "is_active":            school.is_active,
        "teacher_auto_approve": school.teacher_auto_approve,
        "created_at":           school.created_at.isoformat(),
    }


def _unique_code(base_code: str, db: Session) -> str:
    code    = base_code
    attempt = 0
    while db.query(School).filter(School.code == code).first():
        attempt += 1
        code = f"{base_code[:-1]}{attempt}"
    return code


# ── Routes ─────────────────────────────────────────────────────────────────────

@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_school(body: SchoolRegisterBody, db: Session = Depends(get_db)):
    """
    Public endpoint — create a new school and its super_admin account in one step.
    Returns the school code the admin will share with their teachers.
    """
    if db.query(User).filter(User.email == body.admin_email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    code   = _unique_code(generate_school_code(body.school_name), db)
    school = School(
        id=uuid.uuid4(),
        name=body.school_name,
        code=code,
        institution_type=body.institution_type,
        is_active=True,
        teacher_auto_approve=False,
        created_at=datetime.utcnow(),
    )
    db.add(school)
    db.flush()                  # get school.id before creating the admin user

    admin = User(
        id=uuid.uuid4(),
        email=body.admin_email,
        hashed_password=hash_password(body.password),
        full_name=f"{body.school_name} Admin",
        role="super_admin",
        is_active=True,
        is_verified=True,
        school_id=school.id,
        created_at=datetime.utcnow(),
    )
    db.add(admin)
    db.commit()

    return {
        "message":     "School registered successfully",
        "school_id":   str(school.id),
        "school_name": school.name,
        "school_code": school.code,
        "admin_email": admin.email,
    }


@router.get("/my")
def get_my_school(
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("super_admin", "teacher")),
):
    school = db.query(School).filter(School.id == current_user.school_id).first()
    if not school:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="School not found")
    return _school_out(school)


@router.put("/my")
def update_my_school(
    body: SchoolUpdateBody,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("super_admin")),
):
    school = db.query(School).filter(School.id == current_user.school_id).first()
    if not school:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="School not found")

    if body.name                 is not None: school.name                 = body.name
    if body.institution_type     is not None: school.institution_type     = body.institution_type
    if body.domain               is not None: school.domain               = body.domain
    if body.teacher_auto_approve is not None: school.teacher_auto_approve = body.teacher_auto_approve

    db.commit()
    db.refresh(school)
    return _school_out(school)
