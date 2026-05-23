"""
Agent tools — session context (school_id, class_id, subject_id, session_id) is
pre-bound via make_tools() so the LLM never has to pass those values.
"""

import json
import logging
import re

from agents import function_tool

from app.database import SessionLocal
from app.tools.quiz_generator import QuizGenerator
from app.tools.summary_generator import SummaryGenerator
from app.utils.token_budget import (
    CHAPTER_MAX_CHARS,
    CHROMA_N_RESULTS,
    SEARCH_MAX_CHARS,
    TOPIC_LIST_MAX,
    TOPIC_MAX_CHARS,
    cap_text,
)
from app.vector.chroma_store import ChromaStore

logger = logging.getLogger(__name__)

_chroma      = ChromaStore()
_quiz_gen    = QuizGenerator()
_summary_gen = SummaryGenerator()

_AGENT_QUIZ_QUESTIONS = 5


# ── Heading extractor (pure Python, no LLM) ───────────────────────────────────

def _extract_headings(text: str) -> list[str]:
    headings: list[str] = []
    seen: set[str] = set()
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or len(line) > 120:
            continue
        words = line.split()
        wc = len(words)
        is_heading = (
            re.match(r"^#{1,4}\s+\S", line)
            or re.match(r"^(\d+\.[\d\.]*|[A-Za-z]\.)\s+\S", line)
            or re.match(r"^(Chapter|Unit|Section|Topic|Part|Module)\s+\d+", line, re.IGNORECASE)
            or (re.match(r"^[A-Z][A-Z\s\d'''\(\)\:\-\.]+$", line) and 2 <= wc <= 8)
            or (wc <= 7 and re.match(r"^[A-Z][a-zA-Z\s\d'''\(\)\:\-\.]+:?$", line)
                and line[0].isupper() and not line.endswith("."))
        )
        if is_heading:
            clean = re.sub(r"^#{1,4}\s+", "", line).rstrip(":").strip()
            key = clean.lower()
            if key not in seen and len(clean) >= 3:
                seen.add(key)
                headings.append(clean)
    return headings


def _parse_topics_json(raw: str | None) -> list[dict]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        return data if isinstance(data, list) else []
    except (json.JSONDecodeError, TypeError):
        return []


def _normalize(s: str) -> str:
    return re.sub(r"\s+", " ", s.lower().strip())


def _compact_chapters(rows) -> list[dict]:
    return [
        {
            "i": idx,
            "id": str(r.id),
            "n": (r.chapter_name or r.title or "Chapter")[:80],
            "t": len(_parse_topics_json(r.topics_json)),
        }
        for idx, r in enumerate(rows, 1)
    ]


def _compact_quiz_for_agent(questions: list[dict]) -> list[dict]:
    """Strip explanations — agent explains after each answer; saves tool-output tokens."""
    return [
        {
            "i": i + 1,
            "q": q["question"],
            "o": q["options"],
            "a": q["correct_answer"],
        }
        for i, q in enumerate(questions[:_AGENT_QUIZ_QUESTIONS])
        if isinstance(q, dict) and q.get("question")
    ]


def _match_score(query: str, candidate: str) -> int:
    q = _normalize(query)
    c = _normalize(candidate)
    if not q or not c:
        return 0
    if q == c or q in c or c in q:
        return 100
    q_words = [w for w in q.split() if len(w) > 2]
    if not q_words:
        return 0
    return sum(1 for w in q_words if w in c) * 10


# ── Tool factory — binds session context into closures ────────────────────────

def make_tools(
    school_id:    str,
    class_id:     str,
    subject_id:   str,
    subject_name: str,
    session_id:   str,
) -> list:
    """Return function_tool objects with school/class/subject/session pre-bound."""

    def _published_rows(db):
        from app.models.content import Content
        return (
            db.query(Content)
            .filter(
                Content.subject_id == subject_id,
                Content.school_id == school_id,
                Content.class_id == class_id,
                Content.is_published == True,
                Content.is_processed == True,
            )
            .order_by(Content.chapter_index.asc().nulls_last(), Content.created_at.asc())
            .all()
        )

    def _find_topic_text(search_query: str) -> tuple[str, str]:
        """Return (label, full topic text) for best-matching topic, or ('', '')."""
        db = SessionLocal()
        try:
            best_score, best_label, best_text = 0, "", ""
            for row in _published_rows(db):
                for topic in _parse_topics_json(row.topics_json):
                    heading = (topic.get("heading") or "").strip()
                    text = (topic.get("text") or "").strip()
                    if not heading or not text:
                        continue
                    label = f"{row.chapter_name or 'Chapter'} — {heading}"
                    score = _match_score(search_query, heading)
                    if score > best_score:
                        best_score, best_label, best_text = score, label, text
            if best_score >= 10:
                return best_label, best_text
            return "", ""
        finally:
            db.close()

    def _find_chapter_text(search_query: str) -> tuple[str, str]:
        """Return (label, full chapter text) for best-matching PDF chapter."""
        db = SessionLocal()
        try:
            best_score, best_label, best_text = 0, "", ""
            for row in _published_rows(db):
                chapter = (row.chapter_name or "").strip()
                text = (row.extracted_text or "").strip()
                if not text:
                    continue
                score = _match_score(search_query, chapter)
                if score > best_score:
                    best_score = score
                    best_label = chapter or row.title or "Chapter"
                    best_text = text
            if best_score >= 10:
                return best_label, best_text
            return "", ""
        finally:
            db.close()

    def _db_syllabus_fallback(search_query: str) -> str:
        """Use published chapter text from DB when Chroma has no vectors."""
        topic_label, topic_text = _find_topic_text(search_query)
        if topic_text:
            return cap_text(f"[Topic: {topic_label}]\n\n{topic_text}", TOPIC_MAX_CHARS)

        chapter_label, chapter_text = _find_chapter_text(search_query)
        if chapter_text:
            return cap_text(f"[Chapter: {chapter_label}]\n\n{chapter_text}", SEARCH_MAX_CHARS)

        db = SessionLocal()
        try:
            rows = _published_rows(db)
            if not rows:
                return ""
            terms = [t.lower() for t in search_query.split() if len(t) > 2]
            best_score, best_text = 0, ""
            for row in rows:
                text = row.extracted_text or ""
                if not text.strip():
                    continue
                score = sum(1 for t in terms if t in text.lower()) if terms else 1
                if score >= best_score:
                    best_score = score
                    best_text = text
            if not best_text and rows:
                best_text = rows[0].extracted_text or ""
            return cap_text(best_text, SEARCH_MAX_CHARS)
        except Exception as exc:
            logger.warning("db syllabus fallback: %s", exc)
            return ""
        finally:
            db.close()

    @function_tool
    def search_syllabus_tool(query: str) -> str:
        """Search syllabus; returns capped topic/chapter excerpt."""
        topic_label, topic_text = _find_topic_text(query)
        if topic_text:
            return cap_text(f"[Topic: {topic_label}]\n\n{topic_text}", TOPIC_MAX_CHARS)

        chapter_label, chapter_text = _find_chapter_text(query)
        if chapter_text:
            return cap_text(f"[Chapter: {chapter_label}]\n\n{chapter_text}", SEARCH_MAX_CHARS)

        chunks = _chroma.search(
            school_id=school_id, class_id=class_id,
            subject_id=subject_id, query=query, n_results=CHROMA_N_RESULTS,
        )
        if chunks:
            return cap_text("\n\n---\n\n".join(chunks), SEARCH_MAX_CHARS)

        fallback = _db_syllabus_fallback(query)
        if fallback:
            return fallback
        return "No relevant content found."

    @function_tool
    def get_topic_content_tool(content_id: str, topic_name: str) -> str:
        """Full text for one topic in a chapter (capped)."""
        from app.models.content import Content
        db = SessionLocal()
        try:
            content = db.query(Content).filter(Content.id == content_id).first()
            if not content:
                return "Content not found."
            for topic in _parse_topics_json(content.topics_json):
                if _match_score(topic_name, topic.get("heading", "")) >= 10:
                    text = (topic.get("text") or "").strip()
                    return cap_text(text, TOPIC_MAX_CHARS) if text else "Topic text is empty."
            return "Topic not found in this chapter."
        finally:
            db.close()

    @function_tool
    def get_chapter_content_tool(content_id: str) -> str:
        """Full chapter text (capped)."""
        from app.models.content import Content
        db = SessionLocal()
        try:
            content = db.query(Content).filter(Content.id == content_id).first()
            if not content:
                return "Content not found."
            text = (content.extracted_text or "").strip()
            return cap_text(text, CHAPTER_MAX_CHARS) if text else "Chapter text is empty."
        finally:
            db.close()

    @function_tool
    def get_topics_tool() -> list[str]:
        """Topic headings across subject (capped list)."""
        db = SessionLocal()
        try:
            all_topics: list[str] = []
            seen: set[str] = set()
            for row in _published_rows(db):
                chapter = (row.chapter_name or row.title or "Chapter").strip()
                topics = _parse_topics_json(row.topics_json)
                if topics:
                    for t in topics:
                        heading = (t.get("heading") or "").strip()
                        if not heading:
                            continue
                        label = f"{chapter} — {heading}"
                        key = label.lower()
                        if key not in seen:
                            seen.add(key)
                            all_topics.append(label)
                else:
                    for h in _extract_headings(row.extracted_text or ""):
                        label = f"{chapter} — {h}"
                        key = label.lower()
                        if key not in seen:
                            seen.add(key)
                            all_topics.append(label)
            if len(all_topics) > TOPIC_LIST_MAX:
                return all_topics[:TOPIC_LIST_MAX] + [
                    f"...+{len(all_topics) - TOPIC_LIST_MAX} more; use get_topics_for_chapter_tool"
                ]
            return all_topics
        except Exception as exc:
            logger.error("get_topics_tool: %s", exc)
            return []
        finally:
            db.close()

    @function_tool
    def get_topics_for_chapter_tool(content_id: str) -> list[str]:
        """Topic headings for one chapter."""
        from app.models.content import Content
        db = SessionLocal()
        try:
            content = db.query(Content).filter(Content.id == content_id).first()
            if not content:
                return []
            topics = _parse_topics_json(content.topics_json)
            if topics:
                headings = [(t.get("heading") or "").strip() for t in topics if t.get("heading")]
            else:
                headings = _extract_headings(content.extracted_text or "")
            if len(headings) > TOPIC_LIST_MAX:
                return headings[:TOPIC_LIST_MAX] + [f"...+{len(headings) - TOPIC_LIST_MAX} more"]
            return headings
        except Exception as exc:
            logger.error("get_topics_for_chapter_tool: %s", exc)
            return []
        finally:
            db.close()

    @function_tool
    def save_session_memory_tool(topic: str) -> bool:
        """Save current topic to session memory."""
        from datetime import datetime
        from app.models.session import ChatSession
        db = SessionLocal()
        try:
            session = db.query(ChatSession).filter(ChatSession.id == session_id).first()
            if not session:
                return False
            session.current_topic = topic
            session.updated_at = datetime.utcnow()
            covered = list(session.topics_covered or [])
            if topic not in covered:
                covered.append(topic)
            session.topics_covered = covered
            db.commit()
            return True
        except Exception as exc:
            db.rollback()
            logger.error("save_session_memory_tool: %s", exc)
            return False
        finally:
            db.close()

    @function_tool
    def list_chapters_tool() -> list[dict]:
        """All chapters for current subject (compact)."""
        db = SessionLocal()
        try:
            rows = _published_rows(db)
            return _compact_chapters(rows)
        except Exception as exc:
            logger.error("list_chapters_tool: %s", exc)
            return []
        finally:
            db.close()

    @function_tool
    def get_books_tool() -> list[dict]:
        """Book titles for quiz/notes."""
        from sqlalchemy import func
        from app.models.content import Content
        db = SessionLocal()
        try:
            rows = (
                db.query(Content.title, func.count(Content.id).label("cc"))
                .filter(
                    Content.subject_id == subject_id, Content.school_id == school_id,
                    Content.class_id == class_id,
                    Content.is_published == True, Content.is_processed == True,
                )
                .group_by(Content.title).order_by(Content.title).all()
            )
            return [{"t": r.title, "n": r.cc} for r in rows]
        except Exception as exc:
            logger.error("get_books_tool: %s", exc)
            return []
        finally:
            db.close()

    @function_tool
    def get_chapters_tool(book_title: str) -> list[dict]:
        """Chapters for a book (compact)."""
        db = SessionLocal()
        try:
            rows = [
                r for r in _published_rows(db)
                if (r.title or "") == book_title
            ]
            return _compact_chapters(rows)
        except Exception as exc:
            logger.error("get_chapters_tool: %s", exc)
            return []
        finally:
            db.close()

    @function_tool
    def get_quiz_tool(content_id: str, chapter_name: str, difficulty: str = "medium") -> list[dict]:
        """MCQs for chapter (compact; no explanations). Ask one question at a time."""
        from app.models.content import Content
        db = SessionLocal()
        try:
            content = db.query(Content).filter(Content.id == content_id).first()
            if not content:
                return []
            result = _quiz_gen.generate_quiz(
                text=content.extracted_text or "",
                subject_name=subject_name,
                chapter_name=chapter_name,
                content_id=content_id,
                db=db,
                difficulty=difficulty,
                num_questions=_AGENT_QUIZ_QUESTIONS,
            )
            return _compact_quiz_for_agent(result.get("questions", []))
        except Exception as exc:
            logger.error("get_quiz_tool: %s", exc)
            return []
        finally:
            db.close()

    @function_tool
    def get_summary_tool(content_id: str, format: str) -> dict | list:
        """One notes field only: qa_pairs|key_definitions|short_notes."""
        from app.models.content import Content
        db = SessionLocal()
        try:
            cached = _summary_gen.get_summary_by_format(content_id, format, db)
            if cached.get("error") is None:
                return cached.get("data") or []
            content = db.query(Content).filter(Content.id == content_id).first()
            if not content:
                return {"err": "not found"}
            _summary_gen.generate_qa_summary(
                text=content.extracted_text or "",
                subject_name=subject_name,
                chapter_name=content.chapter_name or "Unknown",
                content_id=content_id,
                db=db,
            )
            refreshed = _summary_gen.get_summary_by_format(content_id, format, db)
            return refreshed.get("data") or []
        except Exception as exc:
            logger.error("get_summary_tool: %s", exc)
            return {"err": str(exc)}
        finally:
            db.close()

    return [
        search_syllabus_tool,
        get_topic_content_tool,
        get_chapter_content_tool,
        get_topics_tool,
        get_topics_for_chapter_tool,
        save_session_memory_tool,
        list_chapters_tool,
        get_books_tool,
        get_chapters_tool,
        get_quiz_tool,
        get_summary_tool,
    ]
