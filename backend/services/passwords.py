"""Mots de passe : seule leur empreinte est enregistrée."""

import bcrypt


def _bytes(password: str) -> bytes:
    """bcrypt ne tient compte que des 72 premiers octets et refuse un texte plus long."""
    return password.encode()[:72]


def hash_password(password: str) -> str:
    return bcrypt.hashpw(_bytes(password), bcrypt.gensalt()).decode()


def check_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(_bytes(password), password_hash.encode())
