import logging
import os

import httpx
from fastapi import HTTPException

try:
    from backend.email_guard import _assert_safe_email
except ModuleNotFoundError:
    from email_guard import _assert_safe_email

logger = logging.getLogger(__name__)
# `or`, not a default= argument: the platform sets this to "" when it has no value.
EMAIL_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
EMAIL_FROM_NAME = "Carnet Gourmand"
EMAIL_REPLY_TO = None
BILLING_CODES = ("insufficient_credits", "integration_disabled", "daily_limit_reached")


async def send_email(*, to: list[str], subject: str, html: str, idempotency_key: str | None = None) -> str:
    """Send one email; `html` comes from a server-side template (G4). Returns the provider id."""
    _assert_safe_email(subject, html)
    key = os.environ.get("EMERGENT_EMAIL_KEY")
    if not key:
        raise HTTPException(503, "L'envoi d'e-mails n'est pas encore disponible.")
    payload = {"to": to, "subject": subject, "html": html, "from_name": EMAIL_FROM_NAME}
    if EMAIL_REPLY_TO:
        payload["contact_email"] = EMAIL_REPLY_TO
    if idempotency_key:
        payload["idempotency_key"] = idempotency_key
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(f"{EMAIL_BASE.rstrip('/')}/api/v1/email/send",
                                 headers={"X-Email-Key": key}, json=payload)
    if resp.status_code == 202:
        return resp.json().get("id", "")
    try:
        err = resp.json()
    except ValueError:
        err = {}
    if err.get("code") in BILLING_CODES:
        logger.warning("Email paused: %s: %s", err.get("code"), err.get("message", ""))
        raise HTTPException(503, "L'envoi d'e-mails est momentanément indisponible.")
    if resp.status_code == 422:
        logger.warning("Email rejected: %s", err.get("error") or resp.text[:200])
        raise HTTPException(422, "Cet e-mail n'a pas pu être envoyé.")
    if resp.status_code == 429:
        raise HTTPException(429, "Trop d'e-mails envoyés, réessayez dans quelques minutes.")
    logger.error("Email send failed: %s %s", resp.status_code, resp.text[:200])
    raise HTTPException(502, "L'envoi de l'e-mail a échoué.")
