"""
Shared character/token budgets for Gemini chat and agent tools.

Rough rule: ~4 chars per token for English/Roman Urdu. Limits are conservative
to keep per-request cost low while preserving teaching quality.
"""

# ── Agent retrieval (injected back into model context on tool calls) ─────────
SEARCH_MAX_CHARS = 4000
TOPIC_MAX_CHARS = 4500
CHAPTER_MAX_CHARS = 5500
CHROMA_N_RESULTS = 4
TOPIC_LIST_MAX = 40

# ── EduBot chat ──────────────────────────────────────────────────────────────
HISTORY_MAX_TURNS = 8
HISTORY_MSG_MAX_CHARS = 480
AGENT_MAX_TURNS = 8
AGENT_MAX_OUTPUT_TOKENS = 1800
REWRITE_MAX_CHARS = 2400

# ── Background quiz/summary generation (cached; not per chat message) ────────
GENERATOR_TEXT_CHARS = 4000


def cap_text(text: str, limit: int, suffix: str = "\n...[truncated]") -> str:
    text = (text or "").strip()
    if len(text) <= limit:
        return text
    return text[: max(0, limit - len(suffix))] + suffix


def cap_history_content(content: str) -> str:
    return cap_text(content, HISTORY_MSG_MAX_CHARS, " …")
