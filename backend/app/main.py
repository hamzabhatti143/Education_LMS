import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.config import get_settings
from app.database import init_db
from app.routers import auth, schools, teachers, classes, students, content, chat, analytics

# ── Rate limiter (shared across the app) ─────────────────────────────────────
limiter = Limiter(key_func=get_remote_address)

logger   = logging.getLogger(__name__)
settings = get_settings()

# ── Allowed CORS origins ──────────────────────────────────────────────────────

def _build_origins() -> list[str]:
    origins = {
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    }
    if settings.FRONTEND_URL:
        origins.add(settings.FRONTEND_URL.rstrip("/"))
    return list(origins)


# ── Lifespan (replaces deprecated @app.on_event) ─────────────────────────────

def _migrate_teacher_classes() -> None:
    """
    One-time migration: copy existing classes.teacher_id rows into the
    teacher_classes junction table so no data is lost after the schema change.
    Safe to run repeatedly — skips rows already present.
    """
    from sqlalchemy import text
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        db.execute(text("""
            INSERT INTO teacher_classes (teacher_id, class_id, assigned_at)
            SELECT teacher_id, id, created_at
            FROM classes
            WHERE teacher_id IS NOT NULL
            ON CONFLICT DO NOTHING
        """))
        db.commit()
        logger.info("teacher_classes migration complete.")
    except Exception as exc:
        db.rollback()
        logger.warning("teacher_classes migration skipped: %s", exc)
    finally:
        db.close()


def _migrate_schema_columns() -> None:
    """
    Add columns/tables introduced after the initial schema.
    Safe to run repeatedly — uses IF NOT EXISTS.
    """
    from sqlalchemy import text
    from app.database import SessionLocal

    statements = [
        # students
        "ALTER TABLE students ADD COLUMN IF NOT EXISTS parent_email VARCHAR(200)",
        "ALTER TABLE students ADD COLUMN IF NOT EXISTS streak_count INTEGER DEFAULT 0",
        "ALTER TABLE students ADD COLUMN IF NOT EXISTS last_active_date DATE",
        # contents
        "ALTER TABLE contents ADD COLUMN IF NOT EXISTS chapter_index INTEGER",
        # quiz_results
        "ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS content_id UUID",
        "ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS difficulty VARCHAR(10) DEFAULT 'medium'",
    ]

    db = SessionLocal()
    try:
        db.execute(text("""
            CREATE TABLE IF NOT EXISTS teacher_classes (
                teacher_id UUID NOT NULL REFERENCES users(id),
                class_id   UUID NOT NULL REFERENCES classes(id),
                assigned_at TIMESTAMP WITHOUT TIME ZONE DEFAULT (NOW() AT TIME ZONE 'utc'),
                PRIMARY KEY (teacher_id, class_id)
            )
        """))
        for stmt in statements:
            db.execute(text(stmt))
        db.commit()
        logger.info("schema column migration complete.")
    except Exception as exc:
        db.rollback()
        logger.warning("schema column migration skipped: %s", exc)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("EduPlatform API starting — initialising database tables…")
    try:
        init_db()
        _migrate_schema_columns()
        _migrate_teacher_classes()
        logger.info("Database tables ready.")
    except Exception as exc:
        logger.critical("Database init failed: %s", exc, exc_info=True)
        raise
    yield
    logger.info("EduPlatform API shutting down.")


# ── App ───────────────────────────────────────────────────────────────────────

app = FastAPI(
    title="EduPlatform API",
    version="1.0.0",
    description="AI-powered Learning Management System",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# ── CORS ──────────────────────────────────────────────────────────────────────

app.add_middleware(
    CORSMiddleware,
    allow_origins=_build_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID"],
)

# ── Request timing middleware ─────────────────────────────────────────────────

@app.middleware("http")
async def add_request_timing(request: Request, call_next):
    start   = time.perf_counter()
    response = await call_next(request)
    elapsed  = round((time.perf_counter() - start) * 1000, 2)
    response.headers["X-Response-Time-Ms"] = str(elapsed)
    return response

# ── Global exception handlers ─────────────────────────────────────────────────

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """422 — malformed request body / query params."""
    errors = []
    for error in exc.errors():
        errors.append({
            "field":   " → ".join(str(loc) for loc in error.get("loc", [])),
            "message": error.get("msg", ""),
            "type":    error.get("type", ""),
        })
    logger.warning("Validation error on %s %s: %s", request.method, request.url.path, errors)
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "status":  "error",
            "message": "Request validation failed.",
            "errors":  errors,
        },
    )


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    """Handles all HTTP errors raised with raise HTTPException(...)."""
    logger.warning(
        "HTTP %s on %s %s: %s",
        exc.status_code, request.method, request.url.path, exc.detail,
    )
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "status":  "error",
            "message": exc.detail,
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """500 — catch-all for unexpected server errors."""
    logger.error(
        "Unhandled exception on %s %s",
        request.method, request.url.path,
        exc_info=True,
    )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "status":  "error",
            "message": "An unexpected server error occurred. Please try again later.",
        },
    )

# ── Routers ───────────────────────────────────────────────────────────────────

app.include_router(auth.router,      prefix="/api/auth",      tags=["Auth"])
app.include_router(schools.router,   prefix="/api/schools",   tags=["Schools"])
app.include_router(teachers.router,  prefix="/api/teachers",  tags=["Teachers"])
app.include_router(classes.router,   prefix="/api/classes",   tags=["Classes"])
app.include_router(students.router,  prefix="/api/students",  tags=["Students"])
app.include_router(content.router,   prefix="/api/content",   tags=["Content"])
app.include_router(chat.router,      prefix="/api/chat",      tags=["Chat"])
app.include_router(analytics.router, prefix="/api/analytics", tags=["Analytics"])

# ── Health check ──────────────────────────────────────────────────────────────

@app.get("/", tags=["Health"], summary="Health check")
def health_check():
    return {
        "status":  "ok",
        "message": "EduPlatform API is running",
        "version": "1.0.0",
    }


@app.get("/health", tags=["Health"], summary="Detailed health check")
def detailed_health():
    from app.database import engine
    db_ok = False
    try:
        with engine.connect() as conn:
            conn.execute(__import__("sqlalchemy").text("SELECT 1"))
        db_ok = True
    except Exception:
        pass

    return {
        "status":   "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
        "version":  "1.0.0",
    }
