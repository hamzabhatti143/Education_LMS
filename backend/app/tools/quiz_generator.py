import json
import logging
import uuid

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

_DIFFICULTY_PROMPTS = {
    "easy":   "simple recall and basic understanding",
    "medium": "application and analysis",
    "hard":   "evaluation, synthesis, and multi-step reasoning",
}

SYSTEM_PROMPT = (
    "Generate {num_questions} MCQs ({difficulty}: {difficulty_desc}) for {subject_name} — {chapter_name}. "
    "JSON array only. Each item: question, options[4], correct_answer (exact option text), explanation (one short sentence)."
)


class QuizGenerator:

    def generate_quiz(
        self,
        text: str,
        subject_name: str,
        chapter_name: str,
        content_id: str,
        db: Session,
        difficulty: str = "medium",
        num_questions: int = 10,
    ) -> dict:
        """
        Return cached quiz for the requested difficulty, generating on cache miss.
        questions stored as {difficulty: [list]} to reuse the same cache row per content.
        """
        from app.models.cache import QuizCache

        difficulty = difficulty if difficulty in _DIFFICULTY_PROMPTS else "medium"

        cached = db.query(QuizCache).filter(QuizCache.content_id == content_id).first()
        if cached:
            questions_map = cached.questions
            # backward-compat: old format stored a list directly
            if isinstance(questions_map, list):
                questions_map = {"medium": questions_map}
            if difficulty in questions_map:
                logger.info("Quiz cache hit content=%s difficulty=%s", content_id, difficulty)
                return {"questions": questions_map[difficulty], "from_cache": True, "error": None}

            # Generate missing difficulty and patch cache
            questions, error = self._call_llm(text, subject_name, chapter_name, difficulty, num_questions)
            if error:
                return {"questions": [], "from_cache": False, "error": error}
            questions_map[difficulty] = questions
            cached.questions = questions_map
            try:
                db.commit()
            except Exception as exc:
                db.rollback()
                logger.warning("Quiz cache update failed: %s", exc)
            return {"questions": questions, "from_cache": False, "error": None}

        # Full cache miss — generate and create row
        logger.info("Quiz cache miss content=%s difficulty=%s", content_id, difficulty)
        questions, error = self._call_llm(text, subject_name, chapter_name, difficulty, num_questions)
        if error:
            return {"questions": [], "from_cache": False, "error": error}

        try:
            record = QuizCache(
                id=uuid.uuid4(),
                content_id=content_id,
                subject_name=subject_name,
                chapter_name=chapter_name,
                num_questions=num_questions,
                questions={difficulty: questions},
            )
            db.add(record)
            db.commit()
        except Exception as exc:
            db.rollback()
            logger.warning("Failed to cache quiz: %s", exc)

        return {"questions": questions, "from_cache": False, "error": None}

    def _call_llm(
        self,
        text: str,
        subject_name: str,
        chapter_name: str,
        difficulty: str,
        num_questions: int,
    ) -> tuple[list, str | None]:
        try:
            from app.utils.gemini import gemini_chat_sync
            from app.utils.token_budget import GENERATOR_TEXT_CHARS, cap_text

            system = SYSTEM_PROMPT.format(
                num_questions=num_questions,
                difficulty=difficulty,
                difficulty_desc=_DIFFICULTY_PROMPTS[difficulty],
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

            if isinstance(parsed, list):
                questions = parsed
            elif isinstance(parsed, dict):
                questions = next((v for v in parsed.values() if isinstance(v, list)), [])
            else:
                return [], "LLM returned unexpected format"

            questions = self._validate_questions(questions)
            return questions, None

        except json.JSONDecodeError as exc:
            logger.error("Quiz JSON parse error: %s", exc)
            return [], f"JSON parse error: {exc}"
        except Exception as exc:
            logger.error("Quiz LLM error: %s", exc)
            return [], str(exc)

    @staticmethod
    def _validate_questions(raw: list) -> list:
        clean = []
        for item in raw:
            if not isinstance(item, dict):
                continue
            if not all(k in item for k in ("question", "options", "correct_answer", "explanation")):
                continue
            if not isinstance(item["options"], list) or len(item["options"]) != 4:
                continue
            if item["correct_answer"] not in item["options"]:
                continue
            clean.append({
                "question":       str(item["question"]),
                "options":        [str(o) for o in item["options"]],
                "correct_answer": str(item["correct_answer"]),
                "explanation":    str(item["explanation"]),
            })
        return clean
