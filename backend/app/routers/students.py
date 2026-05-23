import tempfile
import uuid
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, insert
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.class_ import Class_
from app.models.student import Student
from app.models.subject import Subject, student_subjects
from app.models.user import User
from app.tools.excel_parser import ExcelParser
from app.utils.auth import hash_password, require_role
from app.utils.helpers import generate_default_password, generate_student_id

router = APIRouter()
_excel = ExcelParser()

# ── Schemas ───────────────────────────────────────────────────────────────────

class SingleStudentBody(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=200)
    roll_no:   str = Field(..., min_length=1, max_length=50)
    class_id:  str

class SubjectAssignBody(BaseModel):
    subject_ids: list[str] = Field(..., min_length=1)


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


def _student_email(roll_no: str, school_code: str) -> str:
    slug = roll_no.lower().replace(" ", "").replace("/", "")
    code = school_code.lower().replace("-", "")
    return f"{slug}@{code}.edu"


def _create_student_user(
    full_name: str,
    roll_no: str,
    class_id,
    school_id,
    school_code: str,
    db: Session,
) -> tuple[User, Student, str]:
    """Create User + Student record. Returns (user, student, plain_password)."""
    plain_password = generate_default_password(full_name)
    email          = _student_email(roll_no, school_code)

    # Guard: unique email within school
    if db.query(User).filter(User.email == email).first():
        raise ValueError(f"Email '{email}' already exists (duplicate roll number)")

    user = User(
        id=uuid.uuid4(),
        email=email,
        hashed_password=hash_password(plain_password),
        full_name=full_name,
        role="student",
        is_active=True,
        is_verified=True,       # students are pre-created by teachers
        school_id=school_id,
        created_at=datetime.utcnow(),
    )
    db.add(user)
    db.flush()                  # get user.id before creating Student

    student = Student(
        id=uuid.uuid4(),
        user_id=user.id,
        class_id=class_id,
        roll_number=roll_no,
        created_at=datetime.utcnow(),
    )
    db.add(student)
    return user, student, plain_password


def _student_subjects_list(user_id, db: Session) -> list[dict]:
    rows = (
        db.query(Subject)
        .join(student_subjects, student_subjects.c.subject_id == Subject.id)
        .filter(student_subjects.c.student_id == user_id)
        .all()
    )
    return [{"id": str(s.id), "name": s.name} for s in rows]


def _student_out(student: Student, db: Session) -> dict:
    user      = student.user
    subjects  = _student_subjects_list(user.id, db)
    return {
        "student_id":  str(student.id),
        "user_id":     str(user.id),
        "full_name":   user.full_name,
        "email":       user.email,
        "roll_number": student.roll_number,
        "class_id":    str(student.class_id),
        "subjects":    subjects,
        "status":      "assigned" if subjects else "pending",
        "created_at":  student.created_at.isoformat(),
    }


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/add-single", status_code=status.HTTP_201_CREATED)
def add_single_student(
    body: SingleStudentBody,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    cls = _get_class_or_404(body.class_id, current_user.school_id, db)
    school = cls.school

    try:
        user, student, plain_password = _create_student_user(
            full_name=body.full_name,
            roll_no=body.roll_no,
            class_id=cls.id,
            school_id=current_user.school_id,
            school_code=school.code,
            db=db,
        )
        db.commit()
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))

    return {
        "message":  "Student created successfully",
        "student_id":     generate_student_id(school.code, body.roll_no),
        "full_name":      user.full_name,
        "email":          user.email,
        "roll_number":    student.roll_number,
        "class_name":     cls.name,
        "initial_password": plain_password,
    }


@router.post("/bulk-upload", status_code=status.HTTP_201_CREATED)
async def bulk_upload_students(
    class_id: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    cls    = _get_class_or_404(class_id, current_user.school_id, db)
    school = cls.school

    # Save upload to temp file so ExcelParser can read it by path
    suffix = Path(file.filename or "upload.xlsx").suffix or ".xlsx"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(await file.read())
        tmp_path = tmp.name

    parsed = _excel.parse_students(tmp_path)
    Path(tmp_path).unlink(missing_ok=True)

    if "error" in parsed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=parsed["error"])
    if not parsed.get("is_valid") and not parsed.get("students"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"parse_errors": parsed.get("errors", [])},
        )

    success: list[dict] = []
    errors:  list[dict] = []

    for row in parsed["students"]:
        try:
            user, student, plain_pwd = _create_student_user(
                full_name=row["full_name"],
                roll_no=row["roll_no"],
                class_id=cls.id,
                school_id=current_user.school_id,
                school_code=school.code,
                db=db,
            )
            db.flush()
            success.append({
                "full_name":        user.full_name,
                "roll_number":      student.roll_number,
                "email":            user.email,
                "initial_password": plain_pwd,
            })
        except ValueError as exc:
            errors.append({"row": row, "error": str(exc)})
        except Exception as exc:
            db.rollback()
            errors.append({"row": row, "error": f"Unexpected error: {exc}"})

    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))

    # Include any row-level parse errors from ExcelParser validation
    errors.extend([
        {"row": e.get("row"), "error": "; ".join(e.get("issues", []))}
        for e in parsed.get("errors", [])
    ])

    return {
        "created":       len(success),
        "failed":        len(errors),
        "success":       success,
        "errors":        errors,
        "class_name":    cls.name,
    }


@router.get("/credentials/{class_id}")
def get_class_credentials(
    class_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    """Return all student credentials for this class (for printing / distribution)."""
    _get_class_or_404(class_id, current_user.school_id, db)

    students = (
        db.query(Student)
        .filter(Student.class_id == class_id)
        .join(User, User.id == Student.user_id)
        .order_by(Student.roll_number)
        .all()
    )

    credentials = []
    for stu in students:
        user = stu.user
        credentials.append({
            "full_name":         user.full_name,
            "roll_number":       stu.roll_number,
            "email":             user.email,
            # Deterministic initial password — only valid if student has not changed it
            "initial_password":  generate_default_password(user.full_name or ""),
        })

    return {
        "class_id":    class_id,
        "total":       len(credentials),
        "note":        "Passwords shown are initial defaults. Students who changed their password must use their new one.",
        "credentials": credentials,
    }


@router.get("/{class_id}/students")
def list_students_in_class(
    class_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    _get_class_or_404(class_id, current_user.school_id, db)

    students = (
        db.query(Student)
        .filter(Student.class_id == class_id)
        .join(User, User.id == Student.user_id)
        .filter(User.is_active == True)
        .order_by(Student.roll_number)
        .all()
    )
    return [_student_out(s, db) for s in students]


@router.post("/{student_id}/assign-subjects", status_code=status.HTTP_200_OK)
def assign_subjects_to_student(
    student_id: str,
    body: SubjectAssignBody,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    # student_id here is User.id
    user = (
        db.query(User)
        .filter(User.id == student_id, User.school_id == current_user.school_id, User.role == "student")
        .first()
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

    # Validate all subject_ids belong to the same school
    valid_subjects = (
        db.query(Subject)
        .filter(Subject.id.in_(body.subject_ids), Subject.school_id == current_user.school_id, Subject.is_active == True)
        .all()
    )
    valid_ids = {str(s.id) for s in valid_subjects}
    invalid   = [sid for sid in body.subject_ids if sid not in valid_ids]
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Subject(s) not found or not in your school: {invalid}",
        )

    # Replace existing assignments with the new list
    db.execute(delete(student_subjects).where(student_subjects.c.student_id == user.id))
    if valid_ids:
        db.execute(
            insert(student_subjects),
            [{"student_id": user.id, "subject_id": sid, "assigned_at": datetime.utcnow()}
             for sid in valid_ids],
        )
    db.commit()

    return {
        "message":          "Subjects assigned successfully",
        "user_id":          str(user.id),
        "full_name":        user.full_name,
        "subjects_assigned": [{"id": str(s.id), "name": s.name} for s in valid_subjects],
    }


@router.post("/{class_id}/apply-subjects-all", status_code=status.HTTP_200_OK)
def apply_subjects_to_all_students(
    class_id: str,
    body: SubjectAssignBody,
    db: Session = Depends(get_db),
    current_user=Depends(require_role("teacher", "super_admin")),
):
    _get_class_or_404(class_id, current_user.school_id, db)

    valid_subjects = (
        db.query(Subject)
        .filter(Subject.id.in_(body.subject_ids), Subject.school_id == current_user.school_id, Subject.is_active == True)
        .all()
    )
    if not valid_subjects:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No valid subjects found")

    valid_ids = [str(s.id) for s in valid_subjects]

    all_students = db.query(Student).filter(Student.class_id == class_id).all()
    if not all_students:
        return {"message": "No students in this class", "updated": 0}

    updated = 0
    for student in all_students:
        uid = student.user_id
        # Clear existing, then insert new
        db.execute(delete(student_subjects).where(student_subjects.c.student_id == uid))
        db.execute(
            insert(student_subjects),
            [{"student_id": uid, "subject_id": sid, "assigned_at": datetime.utcnow()}
             for sid in valid_ids],
        )
        updated += 1

    db.commit()

    return {
        "message":  f"Subjects applied to all {updated} student(s) in class",
        "updated":  updated,
        "subjects": [{"id": str(s.id), "name": s.name} for s in valid_subjects],
    }
