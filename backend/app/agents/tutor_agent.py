"""
TutorAgent — wraps the OpenAI Agents SDK with session-aware history and DB persistence.

Token-reduction (see app.utils.token_budget):
  • Compact system prompt; English summary capped to 1–2 sentences
  • History capped (turns + per-message chars); Roman Urdu only stored
  • Session context in instructions (minimal CTX line)
  • Tool outputs capped; quiz tool omits explanations; max agent turns limited
"""

import logging
import re
from datetime import datetime

from agents import Agent, Runner, RunConfig
from agents.model_settings import ModelSettings
from agents.tracing import set_tracing_disabled
from agents.items import ItemHelpers, MessageOutputItem
from agents.models.openai_chatcompletions import OpenAIChatCompletionsModel

# Agents SDK tracing exports to OpenAI; we use Gemini only — disable to avoid 401 noise.
set_tracing_disabled(True)
from app.utils.gemini import GEMINI_CHAT_MODELS, gemini_chat_async as _gemini_chat
from app.utils.gemini import key_manager as _km
from sqlalchemy.orm import Session

from app.agents.agent_tools import make_tools
from app.utils.token_budget import (
    AGENT_MAX_OUTPUT_TOKENS,
    AGENT_MAX_TURNS,
    HISTORY_MAX_TURNS,
    REWRITE_MAX_CHARS,
    cap_history_content,
    cap_text,
)

logger = logging.getLogger(__name__)

_URDU_SCRIPT_RE = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")
_CTX_RE         = re.compile(r"^\[CTX\s", re.IGNORECASE)

_EMPTY_REPLY = (
    "[Roman Urdu]\nMujhe abhi sahi jawab nahi mila. Dobara try karo.\n"
    "---\nEN: Please try again in a moment."
)

_REWRITE_SYSTEM = (
    "Rewrite as Roman Urdu (Latin letters). No Arabic script. Keep math/markdown. "
    "Format:\n[Roman Urdu]\n---\nEN: [max 2 short English sentences]"
)

_FORMAL_REPLACEMENTS: list[tuple[str, str]] = [
    ("tamam mumkinah halaton",  "all possible cases"),
    ("tamam mumkinah halat",    "all possible cases"),
    ("tamam mumkinah",          "all possible"),
    ("mumkinah halaton",        "possible cases"),
    ("mumkinah halat",          "possible case"),
    ("ke mutabiq",              "according to"),
    ("mutabiq",                 "according to"),
    ("zahir karna",             "show karna"),
    ("zahir karta",             "show karta"),
    ("zahir karti",             "show karti"),
    ("zahir hota",              "show hota"),
    ("mukhtalif",               "different"),
    ("tamam",                   "all"),
    ("aham",                    "important"),
    ("misaal ke tor par",       "for example"),
    ("misaal ke taur par",      "for example"),
    ("misaal",                  "example"),
    ("tareeqa",                 "method"),
    ("bayanat",                 "statements"),
    ("bayan",                   "statement"),
    ("mantiqi",                 "logical"),
    ("shuroot",                 "conditions"),
    ("istemal",                 "use"),
    ("maqsad",                  "purpose"),
    ("nisbat",                  "compared to"),
    ("qawaid",                  "rules"),
    ("qaida",                   "rule"),
]


def _simplify_roman_urdu(text: str) -> str:
    lower = text.lower()
    result = text
    for formal, simple in _FORMAL_REPLACEMENTS:
        idx = lower.find(formal)
        while idx != -1:
            result = result[:idx] + simple + result[idx + len(formal):]
            lower  = result.lower()
            idx    = lower.find(formal, idx + len(simple))
    return result


def _roman_urdu_part(text: str) -> str:
    """Extract only the Roman Urdu section (before ---) for compact history storage."""
    idx = text.find("\n---\n")
    return text[:idx].strip() if idx != -1 else text


def _is_internal_echo(text: str) -> bool:
    """True when the model echoed session context or the wrapped user turn."""
    t = text.strip()
    if not t:
        return True
    if _CTX_RE.match(t):
        return True
    if t.startswith("[CTX"):
        return True
    if re.match(r"^Student:\s", t, re.IGNORECASE):
        return True
    return False


def _extract_agent_reply(result) -> str:
    """Prefer final_output; fall back to the last non-echo assistant message."""
    out = result.final_output
    if isinstance(out, str):
        text = out.strip()
        if text and not _is_internal_echo(text):
            return text
    for item in reversed(result.new_items):
        if isinstance(item, MessageOutputItem):
            text = ItemHelpers.text_message_output(item).strip()
            if text and not _is_internal_echo(text):
                return text
    return ""


# ── System prompt ─────────────────────────────────────────────────────────────

SYSTEM_PROMPT = """
EduBot — tutor for Pakistani students. Roman Urdu (Latin letters) only; no Arabic script.
Use English for hard words (different, example, rule, all, show). Math symbols OK.

Reply format (always):
[Roman Urdu answer — concise, use ## headings if long]
---
EN: [1–2 short English sentences only, not a full translation]

Tools (subject pre-bound): list_chapters_tool for chapter lists; search_syllabus_tool before teaching;
get_topic_content_tool / get_chapter_content_tool for detail; get_topics_* for topic lists;
get_books_tool→get_chapters_tool→get_quiz_tool or get_summary_tool (format: short_notes|key_definitions|qa_pairs) for quiz/notes.
save_session_memory_tool when topic changes.

Teach from tool text; cover key points. Missing topic → not in material. Quiz: one MCQ at a time (A–D), then sahi/galat + brief why; score at end.
Never quote internal CTX. Greet by name only if first=1.
""".strip()


# ── TutorAgent ────────────────────────────────────────────────────────────────

class TutorAgent:

    def __init__(self) -> None:
        # Store Gemini clients once; Agent objects are created per-request
        # so each call gets tools pre-bound to that session's context.
        self._clients = _km.make_async_clients()
        if not self._clients:
            raise RuntimeError("No Gemini API keys configured")

    # ── Public API ─────────────────────────────────────────────────────────────

    async def chat(
        self,
        student_name: str,
        message: str,
        session_id: str,
        school_id: str,
        class_id: str,
        subject_id: str,
        db: Session,
    ) -> str:
        from app.models.session import ChatSession
        from app.models.subject import Subject

        db_session = db.query(ChatSession).filter(ChatSession.id == session_id).first()
        if not db_session:
            logger.error("chat: session %s not found", session_id)
            return "Session not found. Please start a new conversation."

        # Resolve human-readable subject name for tool pre-binding
        sub = db.query(Subject).filter(Subject.id == subject_id).first() if subject_id else None
        subject_name = sub.name if sub else "General"

        history: list[dict] = list(db_session.messages or [])
        is_first = not history

        # Build per-request tools with session context pre-bound
        session_tools = make_tools(
            school_id=school_id,
            class_id=class_id,
            subject_id=subject_id,
            subject_name=subject_name,
            session_id=session_id,
        )

        # Only fetch subject list on the very first message; agent knows it from history after that
        if is_first:
            available_subjects = self._fetch_subjects(str(db_session.student_id), db)
        else:
            available_subjects = []

        context_block = self._build_ctx(
            student_name=student_name,
            session=db_session,
            subject_name=subject_name,
            available_subjects=available_subjects,
            is_first=is_first,
        )

        # Student message stays plain; session context goes in instructions (not user turn).
        sdk_input = self._build_sdk_input(history, message)
        agent_instructions = f"{SYSTEM_PROMPT}\nCTX:{context_block}"

        # Build Agent per-request; rotate models then keys on failure (same as gemini.py)
        reply_text = ""
        models  = GEMINI_CHAT_MODELS
        n_keys  = len(self._clients)
        n_models = len(models)
        m_start = _km.current_model_idx() % n_models
        k_start = _km.current_idx() % n_keys
        succeeded = False
        last_exc: str | None = None

        for m_attempt in range(n_models):
            model = models[(m_start + m_attempt) % n_models]
            for attempt in range(n_keys):
                idx    = (k_start + attempt) % n_keys
                client = self._clients[idx]
                agent  = Agent(
                    name="EduBot",
                    instructions=agent_instructions,
                    model=OpenAIChatCompletionsModel(model=model, openai_client=client),
                    tools=session_tools,
                    model_settings=ModelSettings(
                        max_tokens=AGENT_MAX_OUTPUT_TOKENS,
                        temperature=0.4,
                    ),
                )
                try:
                    result     = await Runner.run(
                        agent,
                        input=sdk_input,
                        max_turns=AGENT_MAX_TURNS,
                        run_config=RunConfig(tracing_disabled=True),
                    )
                    reply_text = _extract_agent_reply(result)
                    if not reply_text:
                        logger.warning(
                            "Empty or echoed agent reply session=%s model=%s",
                            session_id, model,
                        )
                        reply_text = _EMPTY_REPLY
                    _km.on_success(idx, model)
                    result.release_agents()
                    succeeded = True
                    break
                except Exception as exc:
                    last_exc = str(exc)
                    _km.on_failure(idx, last_exc)
            if succeeded:
                break
            if last_exc is not None:
                _km.on_model_failure(model, last_exc)

        if not succeeded:
            logger.error("All Gemini keys and models exhausted")
            return "I encountered an error. Please try again in a moment."

        if _URDU_SCRIPT_RE.search(reply_text):
            logger.warning("Urdu script detected — rewriting")
            reply_text = await self._to_roman_urdu(cap_text(reply_text, REWRITE_MAX_CHARS))

        reply_text = _simplify_roman_urdu(reply_text)

        # Store only the Roman Urdu section in history — halves assistant message size.
        # The full reply (with English translation) is still returned to the user.
        stored_reply = _roman_urdu_part(reply_text)

        now = datetime.utcnow().isoformat()
        history.append({"role": "user",      "content": message,       "timestamp": now})
        history.append({"role": "assistant",  "content": stored_reply,  "timestamp": now})

        try:
            db_session.messages   = history
            db_session.updated_at = datetime.utcnow()
            db.commit()
        except Exception as exc:
            db.rollback()
            logger.warning("Failed to persist messages: %s", exc)

        return reply_text

    # ── Helpers ────────────────────────────────────────────────────────────────

    @staticmethod
    def _build_ctx(
        student_name: str,
        session,
        subject_name: str,
        available_subjects: list[dict],
        is_first: bool,
    ) -> str:
        """
        Compact context block.  school_id / class_id / subject_id are NOT included —
        they are pre-bound inside the tool closures so the LLM never needs to see them.
        avail= is only sent on the first message; the agent knows it from history after that.
        done= is capped at 5 most-recent topics to prevent unbounded growth.
        """
        covered = session.topics_covered or []
        done    = ",".join(covered[-5:]) if covered else "-"
        parts   = [
            f"n={student_name}",
            f"sub={subject_name}",
            f"topic={session.current_topic or '-'}",
            f"done={done}",
            f"first={1 if is_first else 0}",
        ]
        if is_first and available_subjects:
            avail = ",".join(s["subject_name"] for s in available_subjects)
            parts.append(f"avail={avail}")
        return "[CTX " + " ".join(parts) + "]"

    @staticmethod
    def _build_sdk_input(
        history: list[dict],
        new_user_message: str,
        max_history: int = HISTORY_MAX_TURNS,
    ) -> list[dict] | str:
        if not history:
            return new_user_message
        recent = history[-max_history:]
        turns  = [
            {
                "role": m["role"],
                "content": cap_history_content(m["content"]),
            }
            for m in recent
            if m.get("role") in ("user", "assistant") and m.get("content")
        ]
        turns.append({"role": "user", "content": new_user_message})
        return turns

    @staticmethod
    async def _to_roman_urdu(text: str) -> str:
        try:
            r = await _gemini_chat(
                messages=[
                    {"role": "system", "content": _REWRITE_SYSTEM},
                    {"role": "user",   "content": text},
                ],
                temperature=0,
            )
            return _simplify_roman_urdu(r.choices[0].message.content or text)
        except Exception as exc:
            logger.warning("Roman Urdu rewrite failed: %s", exc)
            return text

    @staticmethod
    def _fetch_subjects(student_id: str, db: Session) -> list[dict]:
        try:
            from app.models.content import Content
            from app.models.subject import Subject, student_subjects
            enrolled = (
                db.query(student_subjects.c.subject_id)
                .filter(student_subjects.c.student_id == student_id)
                .scalar_subquery()
            )
            rows = (
                db.query(Subject.id, Subject.name)
                .join(Content, Content.subject_id == Subject.id)
                .filter(
                    Subject.id.in_(enrolled), Subject.is_active == True,
                    Content.is_published == True, Content.is_processed == True,
                )
                .distinct().all()
            )
            return [{"subject_id": str(r.id), "subject_name": r.name} for r in rows]
        except Exception as exc:
            logger.warning("_fetch_subjects error: %s", exc)
            return []


# ── Singleton ─────────────────────────────────────────────────────────────────

tutor_agent = TutorAgent()
