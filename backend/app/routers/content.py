import json
import logging
import re
import shutil
import uuid
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import SessionLocal, get_db
from app.models.class_ import Class_
from app.models.content import Content
from app.models.session import QuizResult
from app.models.student import Student
from app.models.subject import Subject
from app.tools.docx_extractor import DocxExtractor
from app.tools.image_ocr import ImageOCR
from app.tools.pdf_extractor import PDFExtractor
from app.tools.quiz_generator import QuizGenerator
from app.tools.summary_generator import SummaryGenerator
from app.utils.auth import require_role
from app.utils.gmail_oauth import send_email_sync as _send_email_sync
from app.vector.chroma_store import ChromaStore

logger = logging.getLogger(__name__)
router = APIRouter()

# ── Singletons ─────────────────────────────────────────────────────────────────
_pdf     = PDFExtractor()
_docx    = DocxExtractor()
_ocr     = ImageOCR()
_quiz    = QuizGenerator()
_summary = SummaryGenerator()
_chroma  = ChromaStore()

# ── Upload directories ─────────────────────────────────────────────────────────
UPLOAD_ROOT = Path("uploads")
_EXT_DIR = {
    "pdf":  UPLOAD_ROOT / "pdfs",
    "docx": UPLOAD_ROOT / "docs",
    "doc":  UPLOAD_ROOT / "docs",
    "jpg":  UPLOAD_ROOT / "images",
    "jpeg": UPLOAD_ROOT / "images",
    "png":  UPLOAD_ROOT / "images",
}
for _d in set(_EXT_DIR.values()):
    _d.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = set(_EXT_DIR.keys())


# ── Schemas ────────────────────────────────────────────────────────────────────

class VideoLinkBody(BaseModel):
    class_id:        str
    subject_id:      str
    chapter_name:    str
    youtube_url:     str
    transcript_text: str = ""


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


def _get_subject_or_404(subject_id: str, class_id: str, school_id, db: Session) -> Subject:
    sub = (
        db.query(Subject)
        .filter(
            Subject.id == subject_id,
            Subject.class_id == class_id,
            Subject.school_id == school_id,
            Subject.is_active == True,
        )
        .first()
    )
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return sub


def _parse_topics_json(raw: str | None) -> list[dict]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        return data if isinstance(data, list) else []
    except (json.JSONDecodeError, TypeError):
        return []


def _content_out(c: Content) -> dict:
    topics = _parse_topics_json(c.topics_json)
    return {
        "id":            str(c.id),
        "title":         c.title,
        "chapter_name":  c.chapter_name,
        "chapter_index": c.chapter_index,
        "topic_count":   len(topics),
        "subject_id":    str(c.subject_id),
        "class_id":      str(c.class_id),
        "school_id":     str(c.school_id),
        "file_type":     c.file_type,
        "file_path":     c.file_path,
        "is_published":  c.is_published,
        "is_processed":  c.is_processed,
        "uploaded_by":   str(c.uploaded_by),
        "created_at":    c.created_at.isoformat(),
    }


# ── Background task ────────────────────────────────────────────────────────────

def _warm_and_index(
    db,
    content: Content,
    text: str,
    subject_name: str,
    topics: list[dict] | None = None,
) -> None:
    """Index content in ChromaDB (per-topic when available) and warm quiz+summary cache."""
    base_meta = {
        "title":        content.title or "",
        "chapter_name": content.chapter_name or "",
    }
    indexed = False
    if topics:
        for idx, topic in enumerate(topics):
            topic_text = (topic.get("text") or "").strip()
            if not topic_text:
                continue
            slug = re.sub(r"[^a-zA-Z0-9]+", "_", (topic.get("heading") or f"t{idx}"))[:30]
            chroma_result = _chroma.add_content(
                school_id=str(content.school_id),
                class_id=str(content.class_id),
                subject_id=str(content.subject_id),
                content_id=str(content.id),
                text=topic_text,
                metadata_dict={**base_meta, "topic_name": topic.get("heading") or ""},
                chunk_id_prefix=f"{content.id}_topic_{idx}_{slug}",
            )
            if chroma_result.get("error"):
                logger.warning(
                    "Chroma topic index failed for content %s: %s",
                    content.id, chroma_result["error"],
                )
            else:
                indexed = True
    if not indexed:
        chroma_result = _chroma.add_content(
            school_id=str(content.school_id),
            class_id=str(content.class_id),
            subject_id=str(content.subject_id),
            content_id=str(content.id),
            text=text,
            metadata_dict=base_meta,
        )
        if chroma_result.get("error"):
            logger.warning(
                "Chroma index failed for content %s: %s",
                content.id, chroma_result["error"],
            )
    _quiz.generate_quiz(
        text=text,
        subject_name=subject_name,
        chapter_name=content.chapter_name or content.title or "General",
        content_id=str(content.id),
        db=db,
    )
    _summary.generate_qa_summary(
        text=text,
        subject_name=subject_name,
        chapter_name=content.chapter_name or content.title or "General",
        content_id=str(content.id),
        db=db,
    )


def _warm_and_index_safe(
    db, content: Content, text: str, subject_name: str, topics: list[dict] | None = None,
) -> None:
    """Best-effort index/cache — never raises (processing already committed)."""
    try:
        _warm_and_index(db, content, text, subject_name, topics=topics)
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.error("warm/index failed for content %s: %s", content.id, exc, exc_info=True)


def _book_siblings(content: Content, db: Session) -> list[Content]:
    """All chapters of the same uploaded book (same title + subject)."""
    return (
        db.query(Content)
        .filter(
            Content.title      == content.title,
            Content.subject_id == content.subject_id,
            Content.school_id  == content.school_id,
        )
        .all()
    )


def _reindex_published_content(content: Content, db: Session) -> None:
    """Re-index in Chroma when publishing (covers failed embedding during upload)."""
    text = (content.extracted_text or "").strip()
    if not text:
        return
    sub = db.query(Subject).filter(Subject.id == content.subject_id).first()
    subject_name = sub.name if sub else "General"
    topics = _parse_topics_json(content.topics_json)
    _warm_and_index(db, content, text, subject_name, topics=topics or None)


def _save_processed_chapter(
    db: Session,
    content: Content,
    text: str,
    subject_name: str,
    *,
    chapter_name: str | None = None,
    chapter_index: int | None = None,
    topics: list[dict] | None = None,
) -> None:
    """Persist extracted text + is_processed, then index in background-safe path."""
    if chapter_name is not None:
        content.chapter_name = chapter_name
    if chapter_index is not None:
        content.chapter_index = chapter_index
    if topics is not None:
        content.topics_json = json.dumps(topics) if topics else None
    content.extracted_text = text
    content.is_processed = True
    db.commit()
    db.refresh(content)
    _warm_and_index_safe(db, content, text, subject_name, topics=topics)


def _next_chapter_index(db: Session, content: Content) -> int:
    """Assign sequential chapter_index for PDFs under the same book (title)."""
    siblings = (
        db.query(Content)
        .filter(
            Content.title == content.title,
            Content.subject_id == content.subject_id,
            Content.school_id == content.school_id,
            Content.id != content.id,
        )
        .all()
    )
    indices = [c.chapter_index for c in siblings if c.chapter_index is not None]
    return (max(indices) + 1) if indices else 0


def _process_content(content_id: str) -> None:
    """
    Extract text → one row per PDF (chapter) with headings as topics →
    index in ChromaDB → warm quiz+summary cache → mark done.
    Runs in FastAPI BackgroundTasks (same process, separate thread).
    """
    db = SessionLocal()
    try:
        content = db.query(Content).filter(Content.id == content_id).first()
        if not content:
            logger.error("_process_content: content %s not found", content_id)
            return

        sub          = db.query(Subject).filter(Subject.id == content.subject_id).first()
        subject_name = sub.name if sub else "General"
        file_type    = content.file_type or ""

        # ── PDF: one chapter per file; headings inside PDF = topics ────────────
        if file_type == "pdf":
            topic_result = _pdf.extract_by_topic(content.file_path)
            topics       = topic_result.get("chapters", [])  # keys kept for compat

            if topics:
                full_text = "\n\n".join(
                    f"## {t['heading']}\n\n{t['text']}" for t in topics if t.get("text")
                )
                chapter_label = content.chapter_name or Path(content.file_path).stem
                _save_processed_chapter(
                    db, content, full_text, subject_name,
                    chapter_name=chapter_label,
                    chapter_index=_next_chapter_index(db, content),
                    topics=topics,
                )
                logger.info(
                    "_process_content: PDF %s → 1 chapter, %d topic(s)",
                    content_id, len(topics),
                )
                return

            result    = _pdf.extract_text(content.file_path)
            extracted = result.get("full_text", "")

        # ── Other file types ───────────────────────────────────────────────────
        elif file_type in ("docx", "doc"):
            result    = _docx.extract_text(content.file_path)
            extracted = result.get("full_text", "")
        elif file_type in ("jpg", "jpeg", "png"):
            result    = _ocr.extract_text(content.file_path)
            extracted = result.get("extracted_text", "")
        elif file_type == "video_link":
            extracted = content.extracted_text or ""
        else:
            extracted = ""

        if not extracted.strip():
            logger.warning("_process_content: no text from %s (%s)", content_id, file_type)
            return

        _save_processed_chapter(db, content, extracted, subject_name)
        logger.info("_process_content: complete for %s", content_id)

    except Exception as exc:
        logger.error("_process_content error (%s): %s", content_id, exc, exc_info=True)
        try:
            db.rollback()
        except Exception:
            pass
    finally:
        db.close()


# ── Routes ─────────────────────────────────────────────────────────────────────

@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_content(
    background_tasks: BackgroundTasks,
    class_id:     str        = Form(...),
    subject_id:   str        = Form(...),
    chapter_name: str        = Form(""),   # optional: auto-detected for PDFs
    title:        str        = Form(""),   # optional: defaults to original filename
    file:         UploadFile = File(...),
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    cls = _get_class_or_404(class_id, current_user.school_id, db)
    sub = _get_subject_or_404(subject_id, class_id, current_user.school_id, db)

    original_filename = file.filename or "file"
    suffix = Path(original_filename).suffix.lstrip(".").lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '.{suffix}'. Allowed: {sorted(ALLOWED_EXTENSIONS)}",
        )

    # title = book name (shared across PDFs); chapter_name = this PDF/chapter label
    book_title    = title.strip()
    pdf_stem      = Path(original_filename).stem
    chapter_label = chapter_name.strip() or pdf_stem

    if not book_title:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Book title is required. All PDFs for the same book must use the same title.",
        )

    # Persist file with a collision-safe name
    unique_name = f"{uuid.uuid4().hex}_{original_filename}"
    dest_path   = _EXT_DIR[suffix] / unique_name
    with dest_path.open("wb") as fh:
        shutil.copyfileobj(file.file, fh)

    content = Content(
        id=uuid.uuid4(),
        title=book_title,
        chapter_name=chapter_label,
        chapter_index=None,
        subject_id=sub.id,
        class_id=cls.id,
        school_id=current_user.school_id,
        file_type=suffix,
        file_path=str(dest_path),
        is_published=False,
        is_processed=False,
        uploaded_by=current_user.id,
        created_at=datetime.utcnow(),
    )
    db.add(content)
    db.commit()
    db.refresh(content)

    background_tasks.add_task(_process_content, str(content.id))

    return {
        **_content_out(content),
        "message": (
            "File uploaded as a chapter. Topics will be auto-detected from headings."
            if suffix == "pdf" else
            "File uploaded. Processing started in background."
        ),
    }


@router.post("/video-link", status_code=status.HTTP_201_CREATED)
def add_video_link(
    body: VideoLinkBody,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    cls = _get_class_or_404(body.class_id, current_user.school_id, db)
    sub = _get_subject_or_404(body.subject_id, body.class_id, current_user.school_id, db)

    content = Content(
        id=uuid.uuid4(),
        title=body.chapter_name,
        chapter_name=body.chapter_name,
        subject_id=sub.id,
        class_id=cls.id,
        school_id=current_user.school_id,
        file_type="video_link",
        file_path=body.youtube_url,
        extracted_text=body.transcript_text or None,
        is_published=False,
        is_processed=bool(body.transcript_text.strip()),
        uploaded_by=current_user.id,
        created_at=datetime.utcnow(),
    )
    db.add(content)
    db.commit()
    db.refresh(content)
    return _content_out(content)


# ── Student-facing endpoints ────────────────────────────────────────────────────

class QuizResultBody(BaseModel):
    content_id:  str
    score:       int
    total:       int
    weak_topics: list[str] = []
    difficulty:  str       = "medium"


class PublishBookBody(BaseModel):
    title:      str
    subject_id: str
    publish:    bool = True


@router.get("/student/quiz-history")
def student_quiz_history(
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    """Return the student's quiz attempt history ordered newest first."""
    results = (
        db.query(QuizResult)
        .filter(QuizResult.student_id == current_user.id)
        .order_by(QuizResult.created_at.desc())
        .limit(50)
        .all()
    )
    out = []
    for r in results:
        content = db.query(Content).filter(Content.id == r.content_id).first() if r.content_id else None
        out.append({
            "quiz_result_id": str(r.id),
            "content_id":     str(r.content_id) if r.content_id else None,
            "chapter_name":   content.chapter_name if content else None,
            "book_title":     content.title if content else None,
            "subject_id":     str(r.subject_id),
            "score":          r.score,
            "total":          r.total,
            "percentage":     round(r.score / r.total * 100, 1) if r.total else 0,
            "difficulty":     r.difficulty or "medium",
            "weak_topics":    r.weak_topics or [],
            "created_at":     r.created_at.isoformat(),
        })
    return out


@router.get("/student/{subject_id}")
def student_list_content(
    subject_id: str,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    """Return published+processed content for a subject the student is enrolled in."""
    from app.models.subject import student_subjects

    enrolled = db.execute(
        __import__("sqlalchemy").select(student_subjects).where(
            student_subjects.c.student_id == current_user.id,
            student_subjects.c.subject_id == subject_id,
        )
    ).first()
    if not enrolled:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enrolled in this subject")

    contents = (
        db.query(Content)
        .filter(
            Content.subject_id   == subject_id,
            Content.school_id    == current_user.school_id,
            Content.is_published == True,
            Content.is_processed == True,
        )
        .order_by(Content.created_at.asc())
        .all()
    )
    return [_content_out(c) for c in contents]


@router.get("/student/summary/{content_id}")
def student_get_summary(
    content_id: str,
    format:     str      = "qa_pairs",
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    """Return a specific summary format (qa_pairs | key_definitions | short_notes) for a content item."""
    content = (
        db.query(Content)
        .filter(
            Content.id           == content_id,
            Content.school_id    == current_user.school_id,
            Content.is_published == True,
            Content.is_processed == True,
        )
        .first()
    )
    if not content:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content not found or not ready")

    result = _summary.get_summary_by_format(content_id=content_id, format=format, db=db)
    if result.get("error"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=result["error"])
    return result


@router.get("/student/quiz/{content_id}")
def student_get_quiz(
    content_id: str,
    difficulty: str  = "medium",
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    """Return cached quiz questions for a content item."""
    content = (
        db.query(Content)
        .filter(
            Content.id           == content_id,
            Content.school_id    == current_user.school_id,
            Content.is_published == True,
            Content.is_processed == True,
        )
        .first()
    )
    if not content:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content not found or not ready")

    sub = db.query(Subject).filter(Subject.id == content.subject_id).first()
    result = _quiz.generate_quiz(
        text=content.extracted_text or "",
        subject_name=sub.name if sub else "General",
        chapter_name=content.chapter_name or "General",
        content_id=content_id,
        db=db,
        difficulty=difficulty,
    )
    if result.get("error"):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=result["error"])
    return {"questions": result["questions"]}


def _alert_parent(
    parent_email: str,
    student_name: str,
    chapter_name: str,
    subject_name: str,
    score: int,
    total: int,
    percentage: float,
    weak_topics: list,
) -> None:
    """Background: email parent when student scores below 50 %."""
    weak_str = ", ".join(weak_topics) if weak_topics else "N/A"
    body = (
        f"<p>Dear Parent,</p>"
        f"<p><b>{student_name}</b> scored <b>{score}/{total} ({percentage:.0f}%)</b> "
        f"on the quiz for <b>{chapter_name}</b> ({subject_name}).</p>"
        f"<p>Weak topics: {weak_str}</p>"
        f"<p>Please encourage them to review these topics.</p>"
    )
    try:
        _send_email_sync(
            to=parent_email,
            subject=f"Low quiz score alert — {student_name}",
            body=body,
            html=True,
        )
    except Exception as exc:
        logger.warning("Parent email failed for %s: %s", parent_email, exc)


@router.post("/student/quiz-result", status_code=status.HTTP_201_CREATED)
def student_submit_quiz_result(
    body: QuizResultBody,
    background_tasks: BackgroundTasks,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("student")),
):
    """Persist a quiz attempt result; email parent if score < 50 %."""
    content = db.query(Content).filter(Content.id == body.content_id).first()
    if not content:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content not found")

    record = QuizResult(
        id=uuid.uuid4(),
        student_id=current_user.id,
        content_id=content.id,
        subject_id=content.subject_id,
        class_id=content.class_id,
        school_id=content.school_id,
        score=body.score,
        total=body.total,
        difficulty=body.difficulty,
        weak_topics=body.weak_topics,
        created_at=datetime.utcnow(),
    )
    db.add(record)
    db.commit()

    percentage = round(body.score / body.total * 100, 1) if body.total else 0

    if percentage < 50:
        stu = db.query(Student).filter(Student.user_id == current_user.id).first()
        if stu and stu.parent_email:
            sub = db.query(Subject).filter(Subject.id == content.subject_id).first()
            background_tasks.add_task(
                _alert_parent,
                parent_email=stu.parent_email,
                student_name=current_user.full_name or "Student",
                chapter_name=content.chapter_name or content.title or "Chapter",
                subject_name=sub.name if sub else "Subject",
                score=body.score,
                total=body.total,
                percentage=percentage,
                weak_topics=body.weak_topics,
            )

    return {"message": "Result saved", "score": body.score, "total": body.total, "percentage": percentage}


# ── Teacher-facing content list ──────────────────────────────────────────────────

@router.get("/status/{content_id}")
def get_content_status(
    content_id: str,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    """Return processing status for all chapters of the book that contains this content."""
    root = (
        db.query(Content)
        .filter(Content.id == content_id, Content.school_id == current_user.school_id)
        .first()
    )
    if not root:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content not found")

    siblings = (
        db.query(Content)
        .filter(
            Content.title      == root.title,
            Content.subject_id == root.subject_id,
            Content.school_id  == root.school_id,
        )
        .order_by(Content.chapter_index.asc())
        .all()
    )
    all_done = all(c.is_processed for c in siblings)
    return {
        "book_title":    root.title,
        "is_processed":  all_done,
        "chapter_count": len(siblings),
        "chapters": [
            {
                "content_id":    str(c.id),
                "chapter_name":  c.chapter_name,
                "chapter_index": c.chapter_index,
                "topic_count":   len(_parse_topics_json(c.topics_json)),
                "is_processed":  c.is_processed,
                "is_published":  c.is_published,
            }
            for c in siblings
        ],
    }


@router.patch("/publish-book")
def publish_book(
    body: PublishBookBody,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    """Publish or unpublish all processed chapters of a book at once."""
    updated = (
        db.query(Content)
        .filter(
            Content.title      == body.title,
            Content.subject_id == body.subject_id,
            Content.school_id  == current_user.school_id,
            Content.is_processed == True,
        )
        .all()
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No processed chapters found for this book")

    for c in updated:
        c.is_published = body.publish
        if body.publish and c.extracted_text:
            _reindex_published_content(c, db)
    db.commit()
    return {
        "book_title":      body.title,
        "chapters_updated": len(updated),
        "is_published":    body.publish,
    }


@router.get("/{class_id}/{subject_id}/analytics")
def chapter_analytics(
    class_id:   str,
    subject_id: str,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    """Aggregate quiz results per chapter for a subject (teacher view)."""
    from sqlalchemy import func

    results = (
        db.query(QuizResult)
        .filter(
            QuizResult.subject_id == subject_id,
            QuizResult.class_id   == class_id,
            QuizResult.school_id  == current_user.school_id,
        )
        .all()
    )

    by_chapter: dict[str, dict] = {}
    for r in results:
        cid = str(r.content_id) if r.content_id else "__none__"
        if cid not in by_chapter:
            content = db.query(Content).filter(Content.id == r.content_id).first() if r.content_id else None
            by_chapter[cid] = {
                "content_id":    cid,
                "chapter_name":  content.chapter_name if content else "Unknown",
                "book_title":    content.title if content else None,
                "attempt_count": 0,
                "total_score":   0,
                "total_possible": 0,
                "weak_topics":   [],
            }
        entry = by_chapter[cid]
        entry["attempt_count"] += 1
        entry["total_score"]   += r.score
        entry["total_possible"] += r.total
        entry["weak_topics"].extend(r.weak_topics or [])

    out = []
    for entry in by_chapter.values():
        poss = entry["total_possible"]
        # deduplicate + keep top weak topics by frequency
        from collections import Counter
        top_weak = [t for t, _ in Counter(entry["weak_topics"]).most_common(5)]
        out.append({
            "content_id":    entry["content_id"],
            "chapter_name":  entry["chapter_name"],
            "book_title":    entry["book_title"],
            "attempt_count": entry["attempt_count"],
            "avg_score_pct": round(entry["total_score"] / poss * 100, 1) if poss else 0,
            "weak_topics":   top_weak,
        })
    out.sort(key=lambda x: x["chapter_name"])
    return out


@router.get("/{class_id}/{subject_id}")
def list_content(
    class_id:   str,
    subject_id: str,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    _get_class_or_404(class_id, current_user.school_id, db)

    contents = (
        db.query(Content)
        .filter(
            Content.class_id  == class_id,
            Content.subject_id == subject_id,
            Content.school_id  == current_user.school_id,
        )
        .order_by(Content.title.asc(), Content.chapter_index.asc().nulls_last(), Content.created_at.asc())
        .all()
    )
    return [_content_out(c) for c in contents]


@router.patch("/{content_id}/publish")
def toggle_publish(
    content_id: str,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    content = (
        db.query(Content)
        .filter(Content.id == content_id, Content.school_id == current_user.school_id)
        .first()
    )
    if not content:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content not found")

    new_state = not content.is_published
    if new_state and not content.is_processed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Content is still processing. Wait until it shows Processed, then publish.",
        )

    siblings = _book_siblings(content, db)
    updated_ids: list[str] = []
    for c in siblings:
        if new_state and not c.is_processed:
            continue
        c.is_published = new_state
        updated_ids.append(str(c.id))
        if new_state and c.extracted_text:
            _reindex_published_content(c, db)

    db.commit()
    return {
        "content_id":      content_id,
        "is_published":    new_state,
        "chapters_updated": len(updated_ids),
        "message":         "Published" if new_state else "Unpublished",
    }


@router.delete("/{content_id}", status_code=status.HTTP_200_OK)
def delete_content(
    content_id: str,
    db: Session  = Depends(get_db),
    current_user = Depends(require_role("teacher", "super_admin")),
):
    content = (
        db.query(Content)
        .filter(Content.id == content_id, Content.school_id == current_user.school_id)
        .first()
    )
    if not content:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content not found")

    # Remove physical file (skip for video links — file_path is a URL)
    if content.file_type != "video_link" and content.file_path:
        try:
            Path(content.file_path).unlink(missing_ok=True)
        except Exception as exc:
            logger.warning("Could not delete file %s: %s", content.file_path, exc)

    # Remove vectors from ChromaDB
    _chroma.delete_content(
        school_id=str(content.school_id),
        class_id=str(content.class_id),
        subject_id=str(content.subject_id),
        content_id=str(content.id),
    )

    db.delete(content)
    db.commit()
    return {"message": "Content deleted", "content_id": content_id}
