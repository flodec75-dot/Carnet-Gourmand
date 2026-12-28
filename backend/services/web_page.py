"""Lecture d'une page web : on en tire le texte utile à l'IA et l'image de la recette."""

import json
import logging
import re
from typing import Optional
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup
from fastapi import HTTPException

from services.safe_fetch import fetch_public_page

logger = logging.getLogger(__name__)

UNREADABLE_LINK = "Impossible d'ouvrir ce lien. Vérifiez l'adresse ou collez le texte de la recette."

UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")


def find_jsonld_recipe(soup: BeautifulSoup):
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(tag.string or "")
        except Exception:
            continue
        stack = [data]
        while stack:
            node = stack.pop()
            if isinstance(node, list):
                stack.extend(node)
            elif isinstance(node, dict):
                t = node.get("@type")
                if t == "Recipe" or (isinstance(t, list) and "Recipe" in t):
                    return node
                stack.extend(node.get("@graph", []) if isinstance(node.get("@graph"), list) else [])
    return None


def jsonld_image(rec: dict) -> Optional[str]:
    img = rec.get("image")
    if isinstance(img, list) and img:
        img = img[0]
    if isinstance(img, dict):
        img = img.get("url")
    return img if isinstance(img, str) else None


async def read_recipe_page(url: str) -> tuple[str, str, Optional[str]]:
    """Renvoie (adresse complète, contenu pour l'IA, adresse de l'image)."""
    url = url.strip()
    if not re.match(r"^https?://", url):
        url = "https://" + url
    try:
        host = (urlparse(url).hostname or "").lower()
    except ValueError:
        raise HTTPException(422, UNREADABLE_LINK)
    social = any(d in host for d in ("instagram.com", "facebook.com", "fb.watch", "fb.com"))
    try:
        status, html = await fetch_public_page(url, {
            "User-Agent": "facebookexternalhit/1.1" if social else UA,
            "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
        })
        if status >= 400 and not social:
            raise ValueError(f"status {status}")
        html = html[:2_000_000]
    except Exception as exc:
        logger.warning("fetch failed %s: %s", url, exc)
        raise HTTPException(422, UNREADABLE_LINK)

    soup = BeautifulSoup(html, "html.parser")

    def meta(prop):
        tag = soup.find("meta", attrs={"property": prop}) or soup.find("meta", attrs={"name": prop})
        return tag.get("content") if tag and tag.get("content") else None

    image_url = meta("og:image")
    rec = find_jsonld_recipe(soup)
    if rec:
        image_url = jsonld_image(rec) or image_url
        content = "Données structurées de la recette :\n" + json.dumps(rec, ensure_ascii=False)[:15000]
    else:
        for t in soup(["script", "style", "noscript", "svg", "header", "footer", "nav"]):
            t.decompose()
        parts = [meta("og:title") or "", meta("og:description") or "", meta("description") or ""]
        body_text = re.sub(r"\n\s*\n+", "\n", soup.get_text("\n")).strip()
        content = "\n".join(p for p in parts if p) + "\n\n" + body_text[:15000]
        if len(content.strip()) < 80:
            raise HTTPException(422, "Cette publication ne peut pas être lue directement. Copiez son texte dans l'onglet « Texte ».")
    return url, content, urljoin(url, image_url) if image_url else None
