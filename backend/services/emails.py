"""Envoi d'e-mails par SMTP : fonctionne avec Gmail ou n'importe quel autre fournisseur."""

import asyncio
import logging
import os
import smtplib
from email.message import EmailMessage

from fastapi import HTTPException

logger = logging.getLogger(__name__)


def email_enabled() -> bool:
    return all((os.environ.get(k) or "").strip() for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"))


def _send(message: EmailMessage) -> None:
    with smtplib.SMTP_SSL(os.environ["SMTP_HOST"], int(os.environ.get("SMTP_PORT") or 465), timeout=20) as smtp:
        smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        smtp.send_message(message)


async def send_email(to: str, subject: str, text: str) -> None:
    message = EmailMessage()
    message["From"] = f"Carnet Gourmand <{os.environ.get('SMTP_FROM') or os.environ['SMTP_USER']}>"
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    try:
        await asyncio.to_thread(_send, message)
    except (OSError, smtplib.SMTPException) as exc:
        logger.error("email failed: %r", exc)
        raise HTTPException(502, "L'envoi de l'e-mail a échoué. Réessayez plus tard.")
