import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.school import School
from app.models.user import User
from app.utils.auth import (
    authenticate_user,
    create_access_token,
    get_current_user,
    hash_password,
)

router = APIRouter()


# ── Schemas ────────────────────────────────────────────────────────────────────

class TeacherRegisterBody(BaseModel):
    full_name:   str = Field(..., min_length=2, max_length=200)
    email:       str
    school_code: str
    password:    str = Field(..., min_length=8)


# ── Routes ─────────────────────────────────────────────────────────────────────

@router.post("/login")
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    user = authenticate_user(db, form_data.username, form_data.password)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is deactivated")
    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account pending admin approval. Please wait.",
        )

    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {"access_token": token, "token_type": "bearer", "role": user.role}


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_teacher(body: TeacherRegisterBody, db: Session = Depends(get_db)):
    """Teacher self-registers using a school code. Requires admin approval unless auto-approve is on."""
    school = (
        db.query(School)
        .filter(School.code == body.school_code, School.is_active == True)
        .first()
    )
    if not school:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="School not found. Check the school code.",
        )

    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    auto_approve = school.teacher_auto_approve
    user = User(
        id=uuid.uuid4(),
        email=body.email,
        hashed_password=hash_password(body.password),
        full_name=body.full_name,
        role="teacher",
        is_active=True,
        is_verified=auto_approve,
        school_id=school.id,
        created_at=datetime.utcnow(),
    )
    db.add(user)
    db.commit()

    return {
        "message": (
            "Registration approved automatically. You can now log in."
            if auto_approve
            else "Registration submitted. Waiting for admin approval."
        ),
        "email":       user.email,
        "is_verified": user.is_verified,
    }


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    """Return the authenticated user's own profile."""
    return {
        "id":          str(current_user.id),
        "email":       current_user.email,
        "full_name":   current_user.full_name,
        "role":        current_user.role,
        "is_active":   current_user.is_active,
        "is_verified": current_user.is_verified,
        "school_id":   str(current_user.school_id) if current_user.school_id else None,
    }
