from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite:///./eduplatform.db"
    FRONTEND_URL: str = "http://localhost:3000"

    OPENAI_API_KEY:   str = ""
    GEMINI_API_KEY:   str = ""
    GEMINI_API_KEY_2: str = ""
    GEMINI_API_KEY_3: str = ""
    ADMIN_EMAIL:      str = ""   # receives alerts when a Gemini key fails

    JWT_SECRET_KEY: str = "change-this-to-a-random-secret-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 10080  # 7 days

    # Gmail OAuth2 (replaces SMTP — see app/utils/gmail_oauth.py for setup)
    GMAIL_CLIENT_ID:     str = ""
    GMAIL_CLIENT_SECRET: str = ""
    GMAIL_REFRESH_TOKEN: str = ""
    GMAIL_SENDER_EMAIL:  str = ""   # the Gmail address that owns the credentials

    CHROMA_HOST:     str = "api.trychroma.com"
    CHROMA_API_KEY:  str = ""
    CHROMA_TENANT:   str = ""
    CHROMA_DATABASE: str = "default"

    MAX_FILE_SIZE_MB: int = 50
    ALLOWED_FILE_TYPES: List[str] = ["pdf", "docx", "jpg", "jpeg", "png"]

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


@lru_cache()
def get_settings() -> Settings:
    return Settings()
