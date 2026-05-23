from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import get_settings

settings = get_settings()

engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {},
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _register_models() -> None:
    """Import every model so SQLAlchemy's mapper can resolve all string-based relationships."""
    from app.models import school, user, class_, subject, content, session, cache  # noqa: F401


# Register at import time so any router that does `from app.database import get_db`
# already has all relationships resolved before the first query.
_register_models()


def _migrate_schema() -> None:
    """Add columns introduced after initial deploy (SQLite-safe)."""
    from sqlalchemy import inspect, text

    insp = inspect(engine)
    if not insp.has_table("contents"):
        return
    cols = {c["name"] for c in insp.get_columns("contents")}
    if "topics_json" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE contents ADD COLUMN topics_json TEXT"))


def init_db() -> None:
    _register_models()
    Base.metadata.create_all(bind=engine)
    _migrate_schema()
