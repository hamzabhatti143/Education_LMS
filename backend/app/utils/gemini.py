"""
Gemini API key + model manager — circular rotation with email alert on key failure.

Key rotation:
  - One global "active key" index, shared across all callers.
  - When a key fails: index advances by 1 (wraps key-3 → key-1).
  - Next request always starts from the current active key.
  - A failed key is tried again only after the others are exhausted.

Model rotation (same pattern, lower priority than keys within a request):
  - Tries each configured chat model in priority order with all keys before
    advancing to the next model.
  - On success, both the active key and model indices are updated.

Email alert:
  - Sent in a background daemon thread (non-blocking).
  - Requires GMAIL_CLIENT_ID, GMAIL_REFRESH_TOKEN, and ADMIN_EMAIL in .env.
  - Silently skipped if any of those are missing.
"""
import logging
import threading

from openai import AsyncOpenAI, OpenAI

logger = logging.getLogger(__name__)

GEMINI_BASE_URL   = "https://generativelanguage.googleapis.com/v1beta/openai/"
# Chat models tried in order; first success becomes the active model until it fails.
GEMINI_CHAT_MODELS = [
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-2.5-pro",
    "gemini-2.0-flash-lite",
    "gemini-1.5-flash",
    "gemini-1.5-pro",
]
GEMINI_MODEL = GEMINI_CHAT_MODELS[0]
# Text embeddings via Gemini OpenAI-compatible API (see ai.google.dev/gemini-api/docs/openai)
GEMINI_EMBED_MODEL = "gemini-embedding-001"
EMBED_BATCH       = 100


class GeminiKeyManager:
    """Thread-safe, circular key rotation with failure notifications."""

    def __init__(self) -> None:
        self._idx        = 0     # index of the currently active key
        self._model_idx  = 0     # index of the currently active chat model
        self._lock       = threading.Lock()

    # ── Key access ─────────────────────────────────────────────────────────────

    def keys(self) -> list[str]:
        from app.config import get_settings
        cfg = get_settings()
        return [
            k for k in [cfg.GEMINI_API_KEY, cfg.GEMINI_API_KEY_2, cfg.GEMINI_API_KEY_3]
            if k
        ]

    def current_idx(self) -> int:
        return self._idx

    def current_model_idx(self) -> int:
        return self._model_idx

    def chat_models(self) -> list[str]:
        return list(GEMINI_CHAT_MODELS)

    # ── State updates ──────────────────────────────────────────────────────────

    def on_success(self, idx: int, model: str | None = None) -> None:
        with self._lock:
            self._idx = idx
            if model and model in GEMINI_CHAT_MODELS:
                self._model_idx = GEMINI_CHAT_MODELS.index(model)

    def on_failure(self, failed_idx: int, error: str) -> None:
        """Advance active key (circular) and email the admin."""
        keys = self.keys()
        if not keys:
            return
        with self._lock:
            # Only advance once even if concurrent callers hit the same failure
            if self._idx == failed_idx:
                self._idx = (failed_idx + 1) % len(keys)
                next_key_num = self._idx + 1
            else:
                next_key_num = self._idx + 1

        logger.warning(
            "Gemini key #%d failed — switched to key #%d. Error: %s",
            failed_idx + 1, next_key_num, error,
        )

        # Non-blocking email alert
        threading.Thread(
            target=self._send_alert,
            args=(failed_idx + 1, next_key_num, error),
            daemon=True,
        ).start()

    def on_model_failure(self, failed_model: str, error: str) -> None:
        """Advance active model (circular) after all keys failed for that model."""
        with self._lock:
            if GEMINI_CHAT_MODELS[self._model_idx % len(GEMINI_CHAT_MODELS)] == failed_model:
                self._model_idx = (self._model_idx + 1) % len(GEMINI_CHAT_MODELS)
            next_model = GEMINI_CHAT_MODELS[self._model_idx % len(GEMINI_CHAT_MODELS)]

        logger.warning(
            "Gemini model %s failed — switched to %s. Error: %s",
            failed_model, next_model, error,
        )

    # ── Email ──────────────────────────────────────────────────────────────────

    def _send_alert(self, failed_key_num: int, next_key_num: int, error: str) -> None:
        from app.config import get_settings
        from app.utils.gmail_oauth import send_email_sync

        cfg = get_settings()
        admin_email = getattr(cfg, "ADMIN_EMAIL", "")
        if not admin_email or not cfg.GMAIL_CLIENT_ID or not cfg.GMAIL_REFRESH_TOKEN:
            logger.debug("Alert email skipped — ADMIN_EMAIL or Gmail OAuth not configured")
            return

        env_var = "GEMINI_API_KEY" if failed_key_num == 1 else f"GEMINI_API_KEY_{failed_key_num}"
        subject = (
            f"[EduBot Alert] Gemini Key #{failed_key_num} Failed "
            f"— Switched to Key #{next_key_num}"
        )
        body = (
            f"EduBot — Gemini API Key Alert\n"
            f"{'=' * 45}\n\n"
            f"Key #{failed_key_num} has FAILED and the system automatically\n"
            f"switched to Key #{next_key_num}.\n\n"
            f"Error:\n  {error}\n\n"
            f"Action required:\n"
            f"  Replace {env_var} in your .env file with a valid key.\n"
        )
        try:
            send_email_sync(to_email=admin_email, subject=subject, body=body)
            logger.info("Key failure alert sent to %s (key #%d)", admin_email, failed_key_num)
        except Exception as exc:
            logger.warning("Could not send key failure alert email: %s", exc)

    # ── Chat helpers ────────────────────────────────────────────────────────────

    async def chat_async(self, messages: list[dict], **kwargs) -> object:
        """
        Async Gemini call with model + key fallback.
        For each model (starting at the active model), tries every key (starting
        at the active key) before advancing to the next model.
        """
        keys = self.keys()
        if not keys:
            raise RuntimeError("No Gemini API keys configured")

        n_keys   = len(keys)
        n_models = len(GEMINI_CHAT_MODELS)
        k_start  = self._idx % n_keys
        m_start  = self._model_idx % n_models
        last_exc: Exception | None = None

        for m_attempt in range(n_models):
            model = GEMINI_CHAT_MODELS[(m_start + m_attempt) % n_models]
            for k_attempt in range(n_keys):
                idx = (k_start + k_attempt) % n_keys
                try:
                    client = AsyncOpenAI(api_key=keys[idx], base_url=GEMINI_BASE_URL)
                    result = await client.chat.completions.create(
                        model=model, messages=messages, **kwargs
                    )
                    self.on_success(idx, model)
                    return result
                except Exception as exc:
                    last_exc = exc
                    self.on_failure(idx, str(exc))
            if last_exc is not None:
                self.on_model_failure(model, str(last_exc))

        raise RuntimeError("All Gemini API keys and models failed")

    def chat_sync(self, messages: list[dict], **kwargs) -> object:
        """Sync version — used by QuizGenerator and SummaryGenerator."""
        keys = self.keys()
        if not keys:
            raise RuntimeError("No Gemini API keys configured")

        n_keys   = len(keys)
        n_models = len(GEMINI_CHAT_MODELS)
        k_start  = self._idx % n_keys
        m_start  = self._model_idx % n_models
        last_exc: Exception | None = None

        for m_attempt in range(n_models):
            model = GEMINI_CHAT_MODELS[(m_start + m_attempt) % n_models]
            for k_attempt in range(n_keys):
                idx = (k_start + k_attempt) % n_keys
                try:
                    client = OpenAI(api_key=keys[idx], base_url=GEMINI_BASE_URL)
                    result = client.chat.completions.create(
                        model=model, messages=messages, **kwargs
                    )
                    self.on_success(idx, model)
                    return result
                except Exception as exc:
                    last_exc = exc
                    self.on_failure(idx, str(exc))
            if last_exc is not None:
                self.on_model_failure(model, str(last_exc))

        raise RuntimeError("All Gemini API keys and models failed")

    def make_async_clients(self) -> list[AsyncOpenAI]:
        """One AsyncOpenAI client per configured key — used to pre-build agents."""
        return [AsyncOpenAI(api_key=k, base_url=GEMINI_BASE_URL) for k in self.keys()]

    def embed_batch(self, texts: list[str]) -> list[list[float]]:
        """Embed texts via Gemini (OpenAI-compatible embeddings API) with key rotation."""
        if not texts:
            return []

        keys = self.keys()
        if not keys:
            raise RuntimeError("No Gemini API keys configured")

        all_embeddings: list[list[float]] = []
        n     = len(keys)
        start = self._idx % n

        for start_i in range(0, len(texts), EMBED_BATCH):
            batch = [t.replace("\n", " ") for t in texts[start_i : start_i + EMBED_BATCH]]
            last_exc: Exception | None = None

            for attempt in range(n):
                idx = (start + attempt) % n
                try:
                    client = OpenAI(api_key=keys[idx], base_url=GEMINI_BASE_URL)
                    response = client.embeddings.create(
                        model=GEMINI_EMBED_MODEL,
                        input=batch,
                    )
                    all_embeddings.extend([item.embedding for item in response.data])
                    self.on_success(idx)
                    last_exc = None
                    break
                except Exception as exc:
                    last_exc = exc
                    self.on_failure(idx, str(exc))

            if last_exc is not None:
                raise last_exc

        return all_embeddings


# ── Module-level singleton ────────────────────────────────────────────────────

key_manager = GeminiKeyManager()

# Convenience aliases so existing imports keep working
def get_gemini_keys() -> list[str]:           return key_manager.keys()
def make_async_clients() -> list[AsyncOpenAI]: return key_manager.make_async_clients()
async def gemini_chat_async(messages, **kw):  return await key_manager.chat_async(messages, **kw)
def gemini_chat_sync(messages, **kw):         return key_manager.chat_sync(messages, **kw)
def gemini_embed_batch(texts: list[str]):     return key_manager.embed_batch(texts)
