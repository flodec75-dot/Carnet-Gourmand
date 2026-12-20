"""Extraction d'une recette par l'IA. Pour changer de fournisseur, seul ce fichier est à modifier."""

import json
import logging
import os
import uuid
from typing import List, Optional

from emergentintegrations.llm.chat import ImageContent, LlmChat, UserMessage
from fastapi import HTTPException

from config import CATEGORIES

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = f"""Tu es un assistant culinaire. On te donne le contenu brut d'une page web, d'une publication Facebook/Instagram ou d'une ou plusieurs photos.
Extrais LA recette et renvoie UNIQUEMENT un objet JSON valide (sans texte autour, sans markdown) avec exactement ces clés :
{{"is_recipe": bool, "title": str, "description": str (1 phrase courte), "servings": int, "prep_time": int|null (minutes), "cook_time": int|null (minutes),
"category": une valeur parmi {CATEGORIES}, "sections": [{{"name": str, "ingredients": [{{"quantity": number|null, "unit": str, "name": str}}], "steps": [str]}}]}}
Règles : tout en français (traduis si besoin). Quantités en nombre décimal (1/2 -> 0.5). unit courte (g, kg, ml, cl, l, c. à soupe, c. à café, pincée, ou "" si à l'unité).
"sections" contient les parties de la recette dans l'ordre de réalisation. Si la recette distingue plusieurs préparations (pâte, crème, glaçage, sauce…),
fais une partie par préparation, avec un nom court ("Crème", "Pâte à gâteau") et seulement ses propres ingrédients et étapes. Sinon, mets une seule partie avec "name": "".
N'invente pas de découpage. Chaque étape est une phrase claire et autonome. Si aucune recette n'est présente, renvoie {{"is_recipe": false}}. Si le nombre de portions est inconnu, mets 4."""


def parse_json(text: str) -> dict:
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("no json")
    return json.loads(text[start:end + 1])


async def ai_extract(user_text: str, images_b64: Optional[List[str]] = None) -> dict:
    chat = LlmChat(
        api_key=os.environ["EMERGENT_LLM_KEY"],
        session_id=f"extract_{uuid.uuid4().hex}",
        system_message=SYSTEM_PROMPT,
    ).with_model("openai", "gpt-5.4")
    if images_b64:
        msg = UserMessage(text=user_text, file_contents=[ImageContent(image_base64=b64) for b64 in images_b64])
    else:
        msg = UserMessage(text=user_text)
    try:
        reply = await chat.send_message(msg)
        data = parse_json(reply)
    except Exception as exc:
        logger.error("ai_extract failed: %s", exc)
        raise HTTPException(502, "L'extraction de la recette a échoué. Réessayez.")
    parts = [p for p in data.get("sections") or [] if isinstance(p, dict)] or [data]
    has_content = any(p.get("ingredients") or p.get("steps") for p in parts)
    if not data.get("is_recipe", True) or not has_content:
        raise HTTPException(422, "Aucune recette trouvée dans ce contenu.")
    return data
