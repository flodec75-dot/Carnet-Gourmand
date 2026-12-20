"""Images reçues du téléphone : décodage, contrôle et conversion en JPEG."""

import asyncio
import base64
import io
import logging

from fastapi import HTTPException

from config import MAX_IMAGE_BYTES

logger = logging.getLogger(__name__)


def decode_b64(s: str) -> bytes:
    try:
        return base64.b64decode(s.split(",", 1)[-1] if s.startswith("data:") else s, validate=False)
    except Exception:
        raise HTTPException(400, "Image illisible. Essayez une autre photo.")


def to_jpeg(raw: bytes, max_side: int = 1600) -> bytes:
    from PIL import Image, ImageOps
    from pillow_heif import register_heif_opener
    register_heif_opener()  # iPhone HEIC/HEIF photos
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
    img.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=82)
    return buf.getvalue()


async def prepare_jpeg(raw: bytes, max_side: int = 1600) -> bytes:
    """Contrôle la taille puis convertit l'image, sans bloquer le serveur."""
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "Image trop lourde (15 Mo maximum).")
    try:
        return await asyncio.to_thread(to_jpeg, raw, max_side)
    except Exception as exc:
        logger.warning("image conversion failed: %s", exc)
        raise HTTPException(400, "Image illisible. Essayez une autre photo.")
