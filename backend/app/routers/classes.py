import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.class_ import Class_, teacher_classes
from app.models.student import Student
from app.models.subject import Subject
from app.models.user import User
from app.utils.auth import require_role

router = APIRouter()

# ── Schemas ───────────────────────────────────────────────────────────────────

class ClassCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)

class ClassUpdate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)

class SubjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_class_or_404(class_id: str, school_id, db: Session) -> Class_:
    cls = (
        db.query(Class_)
        .filter(Class_.id == class_id, Class_.school_id == school_id, Class_.is_active == True)
        .first()
    )
    if not cls:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class not found")
    return cls


def _teacher_assigned(class_id, teacher_id, db: Session) -> bool:
    row = db.execute(
        teacher_classes.select().where(
            teacher_classes.c.class_id   == class_id,
            teacher_classes.c.teacher_id == teacher_id,
        )
    ).first()
    return row is not None


def _class_out(cls: Class_, db: Session) -> dict:
    student_count = db.query(Student).filter(Student.class_id == cls.id).count()
    subjects = (
        db.query(Subject)
        .filter(Subject.class_id == cls.id, Subject.is_active == True)
        .all()
    )
    assigned_teachers = [
        {"id": str(t.id), "full_name": t.full_name, "email": t.email}
        for t in cls.teachers
        if t.is_active
    ]
    return {
        "id":               str(cls.id),
        "name":             cls.name,
        "school_id":        str(cls.school_id),
        "is_active":        cls.is_active,
        "created_at":       cls.created_at.isoformat(),
        "student_count":    student_count,
        "subjects":         [{"id": str(s.id), "name": s.name} for s in subjects],
        "assigned_teachers": assigned_teachers,
    }


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/", status_code=status.HTTP_201_CREATED)
def create_class(
    body: ClassCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    existing = (
        db.query(Class_)
        .filter(
            Class_.name == body.name,
            Class_.school_id == current_user.school_id,
            Class_.is_active == True,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A class named '{body.name}' already exists in your school",
        )

    cls = Class_(
        id=uuid.uuid4(),
        name=body.name,
        school_id=current_user.school_id,
        teacher_id=current_user.id,     # creator reference (legacy field)
        is_active=True,
        created_at=datetime.utcnow(),
    )
    db.add(cls)
    db.flush()  # get cls.id before inserting junction row

    # Assign creator to the class via junction table
    db.execute(
        teacher_classes.insert().values(
            teacher_id=current_user.id,
            class_id=cls.id,
            assigned_at=datetime.utcnow(),
        )
    )
    db.commit()
    db.refresh(cls)
    return _class_out(cls, db)


@router.get("/")
def list_classes(
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    query = db.query(Class_).filter(
        Class_.school_id == current_user.school_id,
        Class_.is_active == True,
    )
    if current_user.role == "teacher":
        # Teacher sees only classes they are assigned to
        assigned = (
            db.query(teacher_classes.c.class_id)
            .filter(teacher_classes.c.teacher_id == current_user.id)
            .scalar_subquery()
        )
        query = query.filter(Class_.id.in_(assigned))

    classes = query.order_by(Class_.created_at.desc()).all()
    return [_class_out(c, db) for c in classes]


@router.get("/{class_id}")
def get_class(
    class_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    cls = _get_class_or_404(class_id, str(current_user.school_id), db)
    return _class_out(cls, db)


@router.put("/{class_id}")
def update_class(
    class_id: str,
    body: ClassUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    cls = _get_class_or_404(class_id, str(current_user.school_id), db)
    cls.name = body.name
    db.commit()
    db.refresh(cls)
    return _class_out(cls, db)


@router.delete("/{class_id}", status_code=status.HTTP_200_OK)
def delete_class(
    class_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    cls = _get_class_or_404(class_id, str(current_user.school_id), db)
    cls.is_active = False
    db.commit()
    return {"message": f"Class '{cls.name}' deactivated successfully"}


# ── Teacher assignment (admin only) ───────────────────────────────────────────

@router.post("/{class_id}/teachers/{teacher_id}", status_code=status.HTTP_200_OK)
def assign_teacher(
    class_id:   str,
    teacher_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("super_admin")),
):
    """Assign a teacher to a class (admin only). Idempotent."""
    cls = _get_class_or_404(class_id, str(current_user.school_id), db)

    teacher = (
        db.query(User)
        .filter(User.id == teacher_id, User.school_id == current_user.school_id,
                User.role == "teacher", User.is_active == True)
        .first()
    )
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")

    if not _teacher_assigned(cls.id, teacher.id, db):
        db.execute(
            teacher_classes.insert().values(
                teacher_id=teacher.id,
                class_id=cls.id,
                assigned_at=datetime.utcnow(),
            )
        )
        db.commit()

    db.refresh(cls)
    return _class_out(cls, db)


@router.delete("/{class_id}/teachers/{teacher_id}", status_code=status.HTTP_200_OK)
def unassign_teacher(
    class_id:   str,
    teacher_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("super_admin")),
):
    """Remove a teacher from a class (admin only)."""
    cls = _get_class_or_404(class_id, str(current_user.school_id), db)

    db.execute(
        teacher_classes.delete().where(
            teacher_classes.c.class_id   == cls.id,
            teacher_classes.c.teacher_id == teacher_id,
        )
    )
    db.commit()
    db.refresh(cls)
    return _class_out(cls, db)


# ── Subject management ────────────────────────────────────────────────────────

@router.post("/{class_id}/subjects", status_code=status.HTTP_201_CREATED)
def add_subject(
    class_id: str,
    body: SubjectCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    cls = _get_class_or_404(class_id, str(current_user.school_id), db)
    existing = (
        db.query(Subject)
        .filter(Subject.class_id == cls.id, Subject.name == body.name, Subject.is_active == True)
        .first()
    )
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT,
                            detail=f"Subject '{body.name}' already exists in this class")

    subject = Subject(
        id=uuid.uuid4(),
        name=body.name,
        class_id=cls.id,
        school_id=cls.school_id,
        is_active=True,
        created_at=datetime.utcnow(),
    )
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return _class_out(cls, db)


@router.delete("/{class_id}/subjects/{subject_id}", status_code=status.HTTP_200_OK)
def remove_subject(
    class_id:   str,
    subject_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    _get_class_or_404(class_id, str(current_user.school_id), db)
    subject = (
        db.query(Subject)
        .filter(Subject.id == subject_id, Subject.class_id == class_id)
        .first()
    )
    if not subject:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    subject.is_active = False
    db.commit()
    return {"message": f"Subject '{subject.name}' removed"}
