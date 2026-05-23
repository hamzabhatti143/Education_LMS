"""
Gmail email sender via OAuth2 (refresh-token flow).

No SMTP involved — all sending goes through the Gmail REST API.
Requires these values in .env:
    GMAIL_CLIENT_ID
    GMAIL_CLIENT_SECRET
    GMAIL_REFRESH_TOKEN
    GMAIL_SENDER_EMAIL   (the Gmail address that owns the credentials)

How to get the refresh token once:
  1. Google Cloud Console → create OAuth 2.0 Client ID (Desktop app type).
  2. Add the Gmail send scope: https://www.googleapis.com/auth/gmail.send
  3. Run the one-time consent flow (see docs/gmail_oauth_setup.md or ask admin).
  4. Paste the refresh_token into .env — it never expires unless revoked.
"""
import base64
import logging
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

import httpx

logger = logging.getLogger(__name__)

_TOKEN_URL = "https://oauth2.googleapis.com/token"
_SEND_URL  = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"


# ── Token helpers ─────────────────────────────────────────────────────────────

def _get_access_token_sync(client_id: str, client_secret: str, refresh_token: str) -> str:
    r = httpx.post(
        _TOKEN_URL,
        data={
            "grant_type":    "refresh_token",
            "client_id":     client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
        },
        timeout=10,
    )
    r.raise_for_status()
    return r.json()["access_token"]


async def _get_access_token_async(client_id: str, client_secret: str, refresh_token: str) -> str:
    async with httpx.AsyncClient() as client:
        r = await client.post(
            _TOKEN_URL,
            data={
                "grant_type":    "refresh_token",
                "client_id":     client_id,
                "client_secret": client_secret,
                "refresh_token": refresh_token,
            },
            timeout=10,
        )
        r.raise_for_status()
        return r.json()["access_token"]


# ── MIME builder ──────────────────────────────────────────────────────────────

def _build_mime(
    from_addr: str,
    to_email: str,
    subject: str,
    body: str,
    html: bool,
    attachments: list[dict] | None,
) -> MIMEMultipart | MIMEText:
    if attachments:
        root = MIMEMultipart("mixed")
        alt  = MIMEMultipart("alternative")
        alt.attach(MIMEText(body, "html" if html else "plain", "utf-8"))
        root.attach(alt)
        for att in attachments:
            part = MIMEApplication(att["data"], Name=att["filename"])
            part["Content-Disposition"] = f'attachment; filename="{att["filename"]}"'
            root.attach(part)
        msg = root
    elif html:
        msg = MIMEMultipart("alternative")
        msg.attach(MIMEText(body, "html", "utf-8"))
    else:
        msg = MIMEText(body, "plain", "utf-8")

    msg["From"]    = from_addr
    msg["To"]      = to_email
    msg["Subject"] = subject
    return msg


def _encode(msg) -> str:
    """Base64url-encode a MIME message for the Gmail API."""
    return base64.urlsafe_b64encode(msg.as_bytes()).decode()


# ── Public senders ────────────────────────────────────────────────────────────

def send_email_sync(
    to_email: str,
    subject: str,
    body: str,
    html: bool = False,
    attachments: list[dict] | None = None,
) -> None:
    """
    Send an email synchronously via the Gmail API.
    Raises on failure — caller decides whether to swallow.
    attachments: list of {"filename": str, "data": bytes}
    """
    from app.config import get_settings
    cfg = get_settings()

    token = _get_access_token_sync(cfg.GMAIL_CLIENT_ID, cfg.GMAIL_CLIENT_SECRET, cfg.GMAIL_REFRESH_TOKEN)
    msg   = _build_mime(cfg.GMAIL_SENDER_EMAIL, to_email, subject, body, html, attachments)

    r = httpx.post(
        _SEND_URL,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        json={"raw": _encode(msg)},
        timeout=15,
    )
    r.raise_for_status()
    logger.info("Email sent to %s — %s", to_email, subject)


async def send_email_async(
    to_email: str,
    subject: str,
    body: str,
    html: bool = False,
    attachments: list[dict] | None = None,
) -> None:
    """
    Async version — use inside FastAPI route handlers.
    attachments: list of {"filename": str, "data": bytes}
    """
    from app.config import get_settings
    cfg = get_settings()

    token = await _get_access_token_async(cfg.GMAIL_CLIENT_ID, cfg.GMAIL_CLIENT_SECRET, cfg.GMAIL_REFRESH_TOKEN)
    msg   = _build_mime(cfg.GMAIL_SENDER_EMAIL, to_email, subject, body, html, attachments)

    async with httpx.AsyncClient() as client:
        r = await client.post(
            _SEND_URL,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json={"raw": _encode(msg)},
            timeout=15,
        )
        r.raise_for_status()
    logger.info("Email sent to %s — %s", to_email, subject)
