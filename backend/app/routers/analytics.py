from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.class_ import Class_
from app.models.content import Content
from app.models.session import ChatSession, QuizResult
from app.models.student import Student
from app.models.subject import Subject
from app.models.user import User
from app.utils.auth import require_role

router = APIRouter()


# ── Helpers ────────────────────────────────────────────────────────────────────

def _get_class_or_404(class_id: str, school_id, db: Session) -> Class_:
    cls = (
        db.query(Class_)
        .filter(Class_.id == class_id, Class_.school_id == school_id, Class_.is_active == True)
        .first()
    )
    if not cls:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class not found")
    return cls


def _pct(score: int, total: int) -> float:
    return round(score / total * 100, 1) if total else 0.0


def _top_weak(quiz_results: list, limit: int = 10) -> list[dict]:
    freq: dict = defaultdict(int)
    for qr in quiz_results:
        for t in (qr.weak_topics or []):
            freq[t] += 1
    return [
        {"topic": t, "frequency": f}
        for t, f in sorted(freq.items(), key=lambda x: -x[1])[:limit]
    ]


# ── Routes ─────────────────────────────────────────────────────────────────────

@router.get("/class/{class_id}")
def class_analytics(
    class_id: str,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    """
    Class-level summary for a teacher.
    Returns average quiz score per subject, per-student breakdown, and class-wide weak topics.
    """
    _get_class_or_404(class_id, current_user.school_id, db)

    students = db.query(Student).filter(Student.class_id == class_id).all()

    quiz_results = (
        db.query(QuizResult)
        .filter(
            QuizResult.class_id  == class_id,
            QuizResult.school_id == current_user.school_id,
        )
        .all()
    )

    # Average score per subject
    subject_scores: dict = defaultdict(list)
    for qr in quiz_results:
        subject_scores[str(qr.subject_id)].append(_pct(qr.score, qr.total))

    avg_by_subject: dict[str, float] = {}
    for sid, scores in subject_scores.items():
        sub = db.query(Subject).filter(Subject.id == sid).first()
        label = sub.name if sub else sid
        avg_by_subject[label] = round(sum(scores) / len(scores), 1)

    # Per-student breakdown
    student_rows = []
    for stu in students:
        user = db.query(User).filter(User.id == stu.user_id).first()
        if not user:
            continue
        results = [qr for qr in quiz_results if qr.student_id == stu.user_id]
        scores  = [_pct(qr.score, qr.total) for qr in results]
        student_rows.append({
            "student_id":    str(stu.id),
            "user_id":       str(stu.user_id),
            "full_name":     user.full_name,
            "roll_number":   stu.roll_number,
            "quiz_count":    len(results),
            "average_score": round(sum(scores) / len(scores), 1) if scores else None,
        })

    return {
        "class_id":                 class_id,
        "total_students":           len(students),
        "average_score_by_subject": avg_by_subject,
        "students":                 student_rows,
        "top_weak_topics":          _top_weak(quiz_results),
    }


@router.get("/student/{student_id}")
def student_analytics(
    student_id: str,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin", "student")),
):
    """
    Individual student progress.
    Students can only see their own data; teachers can see any student in their school.
    """
    if current_user.role == "student" and str(current_user.id) != student_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    user = (
        db.query(User)
        .filter(
            User.id        == student_id,
            User.school_id == current_user.school_id,
            User.role      == "student",
        )
        .first()
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

    stu = db.query(Student).filter(Student.user_id == user.id).first()
    if not stu:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student record not found")

    quiz_results = (
        db.query(QuizResult)
        .filter(QuizResult.student_id == user.id)
        .order_by(QuizResult.created_at.desc())
        .all()
    )

    # Bulk-resolve subjects and content used in quiz results (avoids N+1)
    sub_ids = list({str(qr.subject_id) for qr in quiz_results})
    subj_map: dict[str, str] = {}
    if sub_ids:
        for s in db.query(Subject).filter(Subject.id.in_(sub_ids)).all():
            subj_map[str(s.id)] = s.name

    cnt_ids = list({str(qr.content_id) for qr in quiz_results if qr.content_id})
    cnt_map: dict[str, dict] = {}
    if cnt_ids:
        for c in db.query(Content).filter(Content.id.in_(cnt_ids)).all():
            cnt_map[str(c.id)] = {
                "chapter_name": c.chapter_name or c.title,
                "book_title":   c.title,
            }

    scores_list = [_pct(qr.score, qr.total) for qr in quiz_results]
    avg_score   = round(sum(scores_list) / len(scores_list), 1) if scores_list else None

    quiz_history = [
        {
            "quiz_id":      str(qr.id),
            "subject_name": subj_map.get(str(qr.subject_id), "Unknown"),
            "chapter_name": cnt_map.get(str(qr.content_id), {}).get("chapter_name") if qr.content_id else None,
            "book_title":   cnt_map.get(str(qr.content_id), {}).get("book_title")   if qr.content_id else None,
            "difficulty":   qr.difficulty or "medium",
            "score":        qr.score,
            "total":        qr.total,
            "percentage":   _pct(qr.score, qr.total),
            "weak_topics":  qr.weak_topics or [],
            "date":         qr.created_at.isoformat(),
        }
        for qr in quiz_results
    ]

    # Aggregate weak spots
    weak_freq: dict = defaultdict(int)
    for qr in quiz_results:
        for t in (qr.weak_topics or []):
            weak_freq[t] += 1
    weak_spots = [
        {"topic": t, "count": c}
        for t, c in sorted(weak_freq.items(), key=lambda x: -x[1])
    ]

    # Chat session stats
    sessions = (
        db.query(ChatSession)
        .filter(ChatSession.student_id == user.id)
        .order_by(ChatSession.updated_at.desc())
        .all()
    )

    # Bulk-resolve subjects used in sessions
    sess_sub_ids = list({str(s.subject_id) for s in sessions if s.subject_id})
    for sid in sess_sub_ids:
        if sid not in subj_map:
            sub = db.query(Subject).filter(Subject.id == sid).first()
            if sub:
                subj_map[sid] = sub.name

    topics_covered: set = set()
    total_messages  = 0
    for s in sessions:
        topics_covered.update(s.topics_covered or [])
        total_messages += len(s.messages or [])

    session_details = [
        {
            "id":             str(s.id),
            "subject_name":   subj_map.get(str(s.subject_id), "General") if s.subject_id else "General",
            "date":           s.created_at.isoformat(),
            "last_active":    s.updated_at.isoformat(),
            "message_count":  len(s.messages or []),
            "topics_covered": s.topics_covered or [],
        }
        for s in sessions
    ]

    return {
        "student_id":          str(stu.id),
        "user_id":             student_id,
        "full_name":           user.full_name,
        "email":               user.email,
        "roll_number":         stu.roll_number,
        "class_id":            str(stu.class_id),
        "streak_count":        stu.streak_count or 0,
        "quiz_count":          len(quiz_results),
        "avg_score":           avg_score,
        "quiz_history":        quiz_history,
        "weak_spots":          weak_spots,
        "topics_covered":      sorted(topics_covered),
        "total_chat_messages": total_messages,
        "total_sessions":      len(sessions),
        "sessions":            session_details,
    }


@router.get("/admin/overview")
def admin_overview(
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("super_admin")),
):
    """School-wide stats for the Super Admin dashboard."""
    teachers = (
        db.query(User)
        .filter(
            User.school_id == current_user.school_id,
            User.role      == "teacher",
            User.is_active == True,
            User.is_verified == True,
        )
        .order_by(User.created_at.desc())
        .all()
    )

    classes = (
        db.query(Class_)
        .filter(Class_.school_id == current_user.school_id, Class_.is_active == True)
        .all()
    )
    class_ids = [c.id for c in classes]

    total_students = (
        db.query(Student).filter(Student.class_id.in_(class_ids)).count()
        if class_ids else 0
    )

    all_content = (
        db.query(Content)
        .filter(Content.school_id == current_user.school_id)
        .order_by(Content.created_at.desc())
        .all()
    )

    # Map class_id → class name for quick lookup
    class_map = {str(c.id): c.name for c in classes}

    # Per-class student breakdown (2 bulk queries, no N+1)
    all_students = (
        db.query(Student).filter(Student.class_id.in_(class_ids)).all()
        if class_ids else []
    )
    student_user_ids = [s.user_id for s in all_students]
    student_users = (
        db.query(User).filter(User.id.in_(student_user_ids)).all()
        if student_user_ids else []
    )
    user_map = {str(u.id): u for u in student_users}

    students_by_class: dict = defaultdict(list)
    for stu in all_students:
        u = user_map.get(str(stu.user_id))
        if u:
            students_by_class[str(stu.class_id)].append({
                "id":          str(stu.id),
                "user_id":     str(stu.user_id),
                "full_name":   u.full_name,
                "roll_number": stu.roll_number,
            })

    class_details = [
        {
            "id":            str(cls.id),
            "name":          cls.name,
            "student_count": len(students_by_class.get(str(cls.id), [])),
            "students":      students_by_class.get(str(cls.id), []),
        }
        for cls in classes
    ]

    # Group content by uploader
    content_by_teacher: dict = defaultdict(list)
    for c in all_content:
        content_by_teacher[str(c.uploaded_by)].append({
            "id":           str(c.id),
            "title":        c.title or c.chapter_name,
            "class_name":   class_map.get(str(c.class_id), "Unknown"),
            "file_type":    c.file_type,
            "is_published": c.is_published,
            "date":         c.created_at.isoformat(),
        })

    teacher_rows = []
    for t in teachers:
        teacher_classes = [c for c in classes if str(c.teacher_id) == str(t.id)]
        uploads         = content_by_teacher.get(str(t.id), [])
        teacher_rows.append({
            "id":               str(t.id),
            "full_name":        t.full_name,
            "email":            t.email,
            "created_at":       t.created_at.isoformat(),
            "classes_count":    len(teacher_classes),
            "classes":          [{"id": str(c.id), "name": c.name} for c in teacher_classes],
            "content_count":    len(uploads),
            "content_uploaded": uploads,
        })

    recent_activity = []
    for c in all_content[:10]:
        uploader = db.query(User).filter(User.id == c.uploaded_by).first()
        recent_activity.append({
            "title":      c.title or c.chapter_name,
            "teacher":    uploader.full_name if uploader else "Unknown",
            "class_name": class_map.get(str(c.class_id), "Unknown"),
            "file_type":  c.file_type,
            "date":       c.created_at.isoformat(),
        })

    return {
        "total_teachers":  len(teachers),
        "total_students":  total_students,
        "total_classes":   len(classes),
        "total_content":   len(all_content),
        "classes":         class_details,
        "teachers":        teacher_rows,
        "recent_activity": recent_activity,
    }


@router.get("/teacher/dashboard")
def teacher_dashboard(
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    """High-level summary for the teacher: classes, students, content, recent activity."""
    query = db.query(Class_).filter(
        Class_.school_id == current_user.school_id,
        Class_.is_active  == True,
    )
    if current_user.role == "teacher":
        query = query.filter(Class_.teacher_id == current_user.id)

    classes   = query.all()
    class_ids = [c.id for c in classes]

    total_students = (
        db.query(Student).filter(Student.class_id.in_(class_ids)).count()
        if class_ids else 0
    )
    total_content = (
        db.query(Content)
        .filter(
            Content.class_id  .in_(class_ids),
            Content.school_id == current_user.school_id,
        )
        .count()
        if class_ids else 0
    )

    recent_content = (
        db.query(Content)
        .filter(
            Content.class_id  .in_(class_ids),
            Content.school_id == current_user.school_id,
        )
        .order_by(Content.created_at.desc())
        .limit(5)
        .all()
    ) if class_ids else []

    recent_activity = [
        {
            "type":      "content_upload",
            "title":     c.title or c.chapter_name,
            "class_id":  str(c.class_id),
            "file_type": c.file_type,
            "date":      c.created_at.isoformat(),
        }
        for c in recent_content
    ]

    return {
        "total_classes":          len(classes),
        "total_students":         total_students,
        "total_content_uploaded": total_content,
        "classes": [{"id": str(c.id), "name": c.name} for c in classes],
        "recent_activity":        recent_activity,
    }
