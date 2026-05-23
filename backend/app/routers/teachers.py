from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.tools.email_tool import EmailTool
from app.utils.auth import get_current_user, hash_password, require_role

router = APIRouter()
_email = EmailTool()

# ── Schemas ───────────────────────────────────────────────────────────────────

class TeacherCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=200)
    email:     str = Field(..., min_length=5)
    password:  str = Field(..., min_length=6)


class RejectBody(BaseModel):
    reason: str = Field(..., min_length=10, max_length=500)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _teacher_out(teacher: User) -> dict:
    return {
        "id":          str(teacher.id),
        "full_name":   teacher.full_name,
        "email":       teacher.email,
        "role":        teacher.role,
        "is_active":   teacher.is_active,
        "is_verified": teacher.is_verified,
        "school_id":   str(teacher.school_id) if teacher.school_id else None,
        "created_at":  teacher.created_at.isoformat(),
    }


def _get_teacher_in_school(teacher_id: str, school_id, db: Session) -> User:
    teacher = (
        db.query(User)
        .filter(
            User.id == teacher_id,
            User.school_id == school_id,
            User.role == "teacher",
        )
        .first()
    )
    if not teacher:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Teacher not found")
    return teacher


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/", status_code=201)
def create_teacher(
    body: TeacherCreate,
    db: Session = Depends(get_db),
    current_user = Depends(require_role("super_admin")),
):
    """Admin creates a teacher directly — account is pre-approved."""
    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status_code=409, detail="Email already registered")

    teacher = User(
        full_name=body.full_name,
        email=body.email,
        hashed_password=hash_password(body.password),
        role="teacher",
        school_id=current_user.school_id,
        is_active=True,
        is_verified=True,
    )
    db.add(teacher)
    db.commit()
    db.refresh(teacher)
    return _teacher_out(teacher)


@router.delete("/{teacher_id}", status_code=200)
def remove_teacher(
    teacher_id: str,
    db: Session = Depends(get_db),
    current_user = Depends(require_role("super_admin")),
):
    """Deactivate a teacher account."""
    teacher = _get_teacher_in_school(teacher_id, current_user.school_id, db)
    teacher.is_active = False
    db.commit()
    return {"message": f"Teacher '{teacher.full_name}' removed"}


@router.get("/")
def list_teachers(
    db: Session = Depends(get_db),
    current_user=Depends(require_role("super_admin", "teacher")),
):
    """Return all active, verified teachers in the current school."""
    teachers = (
        db.query(User)
        .filter(
            User.school_id == current_user.school_id,
            User.role == "teacher",
            User.is_active == True,
            User.is_verified == True,
        )
        .order_by(User.created_at.desc())
        .all()
    )
    return [_teacher_out(t) for t in teachers]


@router.get("/pending")
def list_pending_teachers(
    db: Session = Depends(get_db),
    current_user=Depends(require_role("super_admin")),
):
    """Return teachers who have registered but not yet been approved."""
    teachers = (
        db.query(User)
        .filter(
            User.school_id == current_user.school_id,
            User.role == "teacher",
            User.is_verified == False,
            User.is_active == True,
        )
        .order_by(User.created_at.asc())
        .all()
    )
    return [_teacher_out(t) for t in teachers]


@router.post("/{teacher_id}/approve", status_code=status.HTTP_200_OK)
async def approve_teacher(
    teacher_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("super_admin")),
):
    teacher = _get_teacher_in_school(teacher_id, current_user.school_id, db)

    if teacher.is_verified:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Teacher is already approved",
        )

    teacher.is_verified = True
    db.commit()

    # Non-blocking email — failure does not roll back the approval
    try:
        await _email.send_teacher_approval(
            teacher_email=teacher.email,
            teacher_name=teacher.full_name or "Teacher",
        )
    except Exception:
        pass

    return {"message": f"Teacher '{teacher.full_name}' approved successfully", "teacher": _teacher_out(teacher)}


@router.post("/{teacher_id}/reject", status_code=status.HTTP_200_OK)
async def reject_teacher(
    teacher_id: str,
    body: RejectBody,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("super_admin")),
):
    teacher = _get_teacher_in_school(teacher_id, current_user.school_id, db)

    email   = teacher.email
    name    = teacher.full_name or "Teacher"

    # Hard-delete unverified teacher accounts
    db.delete(teacher)
    db.commit()

    try:
        await _email.send_teacher_rejection(
            teacher_email=email,
            reason=body.reason,
        )
    except Exception:
        pass

    return {"message": f"Teacher '{name}' rejected and removed", "reason": body.reason}
