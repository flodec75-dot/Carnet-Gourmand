"""Extraction d'une recette par l'IA. Pour changer de fournisseur, seul ce fichier est à modifier."""

import json
import logging
import os
import uuid
from typing import Optional

from emergentintegrations.llm.chat import ImageContent, LlmChat, UserMessage
from fastapi import HTTPException

from config import CATEGORIES

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = f"""Tu es un assistant culinaire. On te donne le contenu brut d'une page web, d'une publication Facebook/Instagram ou d'une photo.
Extrais LA recette et renvoie UNIQUEMENT un objet JSON valide (sans texte autour, sans markdown) avec exactement ces clés :
{{"is_recipe": bool, "title": str, "description": str (1 phrase courte), "servings": int, "prep_time": int|null (minutes), "cook_time": int|null (minutes),
"category": une valeur parmi {CATEGORIES}, "ingredients": [{{"quantity": number|null, "unit": str, "name": str}}], "steps": [str]}}
Règles : tout en français (traduis si besoin). Quantités en nombre décimal (1/2 -> 0.5). unit courte (g, kg, ml, cl, l, c. à soupe, c. à café, pincée, ou "" si à l'unité).
Chaque étape est une phrase claire et autonome. Si aucune recette n'est présente, renvoie {{"is_recipe": false}}. Si le nombre de portions est inconnu, mets 4."""


def parse_json(text: str) -> dict:
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("no json")
    return json.loads(text[start:end + 1])


async def ai_extract(user_text: str, image_b64: Optional[str] = None) -> dict:
    chat = LlmChat(
        api_key=os.environ["EMERGENT_LLM_KEY"],
        session_id=f"extract_{uuid.uuid4().hex}",
        system_message=SYSTEM_PROMPT,
    ).with_model("openai", "gpt-5.4")
    if image_b64:
        msg = UserMessage(text=user_text, file_contents=[ImageContent(image_base64=image_b64)])
    else:
        msg = UserMessage(text=user_text)
    try:
        reply = await chat.send_message(msg)
        data = parse_json(reply)
    except Exception as exc:
        logger.error("ai_extract failed: %s", exc)
        raise HTTPException(502, "L'extraction de la recette a échoué. Réessayez.")
    has_content = data.get("ingredients") or data.get("steps")
    if not data.get("is_recipe", True) or not has_content:
        raise HTTPException(422, "Aucune recette trouvée dans ce contenu.")
    return data
