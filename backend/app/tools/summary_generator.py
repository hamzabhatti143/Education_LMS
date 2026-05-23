import json
import logging
import uuid

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = (
    "Study notes JSON for {subject_name} — {chapter_name}. Keys: "
    "qa_pairs (5+ {{question,answer}}), key_definitions ({{term,definition}}), short_notes (brief strings). JSON only."
)

FORMAT_FIELDS = {"qa_pairs", "key_definitions", "short_notes"}


class SummaryGenerator:

    def generate_qa_summary(
        self,
        text: str,
        subject_name: str,
        chapter_name: str,
        content_id: str,
        db: Session,
    ) -> dict:
        """
        Return cached summary if available, otherwise call LLM once and cache result.
        Always returns: {qa_pairs, key_definitions, short_notes, from_cache, error}
        """
        from app.models.cache import SummaryCache

        empty = {"qa_pairs": [], "key_definitions": [], "short_notes": []}

        # ── 1. Cache check ────────────────────────────────────────────────────
        cached = db.query(SummaryCache).filter(SummaryCache.content_id == content_id).first()
        if cached:
            logger.info("Summary cache hit for content_id=%s", content_id)
            return {
                "qa_pairs":        cached.qa_pairs,
                "key_definitions": cached.key_definitions,
                "short_notes":     cached.short_notes,
                "from_cache":      True,
                "error":           None,
            }

        # ── 2. LLM call ───────────────────────────────────────────────────────
        logger.info("Summary cache miss — calling LLM for content_id=%s", content_id)
        data, error = self._call_llm(text, subject_name, chapter_name)

        if error:
            return {**empty, "from_cache": False, "error": error}

        # ── 3. Persist to cache ───────────────────────────────────────────────
        try:
            record = SummaryCache(
                id=uuid.uuid4(),
                content_id=content_id,
                subject_name=subject_name,
                chapter_name=chapter_name,
                qa_pairs=data["qa_pairs"],
                key_definitions=data["key_definitions"],
                short_notes=data["short_notes"],
            )
            db.add(record)
            db.commit()
        except Exception as exc:
            db.rollback()
            logger.warning("Failed to cache summary: %s", exc)

        return {**data, "from_cache": False, "error": None}

    def get_summary_by_format(
        self,
        content_id: str,
        format: str,
        db: Session,
    ) -> dict:
        """
        Zero LLM calls — returns one field from cache.
        format must be one of: qa_pairs | key_definitions | short_notes
        """
        from app.models.cache import SummaryCache

        if format not in FORMAT_FIELDS:
            return {"error": f"Invalid format '{format}'. Choose from: {', '.join(FORMAT_FIELDS)}"}

        cached = db.query(SummaryCache).filter(SummaryCache.content_id == content_id).first()
        if not cached:
            return {"error": "No summary cached for this content. Call generate_qa_summary first."}

        return {"data": getattr(cached, format), "format": format, "error": None}

    # ------------------------------------------------------------------

    def _call_llm(
        self,
        text: str,
        subject_name: str,
        chapter_name: str,
    ) -> tuple[dict, str | None]:
        try:
            from app.utils.gemini import gemini_chat_sync
            from app.utils.token_budget import GENERATOR_TEXT_CHARS, cap_text

            system = SYSTEM_PROMPT.format(
                subject_name=subject_name,
                chapter_name=chapter_name,
            )

            response = gemini_chat_sync(
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": cap_text(text, GENERATOR_TEXT_CHARS)},
                ],
                temperature=0.3,
                response_format={"type": "json_object"},
            )

            raw = response.choices[0].message.content
            parsed = json.loads(raw)

            data = self._validate_summary(parsed)
            return data, None

        except json.JSONDecodeError as exc:
            logger.error("Summary JSON parse error: %s", exc)
            return {}, f"JSON parse error: {exc}"
        except Exception as exc:
            logger.error("Summary LLM error: %s", exc)
            return {}, str(exc)

    @staticmethod
    def _validate_summary(raw: dict) -> dict:
        """Normalise and sanitise LLM output to expected shape."""
        qa_pairs = []
        for item in raw.get("qa_pairs", []):
            if isinstance(item, dict) and "question" in item and "answer" in item:
                qa_pairs.append({"question": str(item["question"]), "answer": str(item["answer"])})

        key_definitions = []
        for item in raw.get("key_definitions", []):
            if isinstance(item, dict) and "term" in item and "definition" in item:
                key_definitions.append({"term": str(item["term"]), "definition": str(item["definition"])})

        short_notes = [str(n) for n in raw.get("short_notes", []) if n]

        return {
            "qa_pairs":        qa_pairs,
            "key_definitions": key_definitions,
            "short_notes":     short_notes,
        }
