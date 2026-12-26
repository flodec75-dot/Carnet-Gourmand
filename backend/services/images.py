"""Images reçues du téléphone : décodage, contrôle et conversion en JPEG."""

import asyncio
import base64
import io
import logging
import threading

from fastapi import HTTPException

from config import MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS

logger = logging.getLogger(__name__)

FORMATS = ("JPEG", "PNG", "WEBP", "GIF", "HEIF")
# Une seule conversion à la fois, pour ne pas saturer la mémoire du serveur.
_one_at_a_time = threading.Lock()


def decode_b64(s: str) -> bytes:
    try:
        return base64.b64decode(s.split(",", 1)[-1] if s.startswith("data:") else s, validate=False)
    except Exception:
        raise HTTPException(400, "Image illisible. Essayez une autre photo.")


def to_jpeg(raw: bytes, max_side: int = 1600) -> bytes:
    from PIL import Image, ImageOps
    from pillow_heif import register_heif_opener
    register_heif_opener()  # iPhone HEIC/HEIF photos
    img = Image.open(io.BytesIO(raw), formats=FORMATS)
    img.draft("RGB", (max_side, max_side))  # JPEG : ouvert directement en plus petit
    if img.width * img.height > MAX_IMAGE_PIXELS:
        raise ValueError(f"image too large: {img.size}")
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=82)
    return buf.getvalue()


def to_jpeg_alone(raw: bytes, max_side: int) -> bytes:
    with _one_at_a_time:
        return to_jpeg(raw, max_side)


async def prepare_jpeg(raw: bytes, max_side: int = 1600) -> bytes:
    """Contrôle la taille puis convertit l'image, sans bloquer le serveur."""
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "Image trop lourde (15 Mo maximum).")
    try:
        return await asyncio.to_thread(to_jpeg_alone, raw, max_side)
    except Exception as exc:
        logger.warning("image conversion failed: %s", exc)
        raise HTTPException(400, "Image illisible. Essayez une autre photo.")
