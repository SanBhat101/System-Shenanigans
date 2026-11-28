import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.config import get_settings

_hasher = PasswordHasher()
ALGORITHM = "HS256"
TokenKind = Literal["access", "refresh"]


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def new_avatar_seed() -> str:
    return secrets.token_hex(4)


def create_token(user_id: uuid.UUID, kind: TokenKind, token_version: int) -> str:
    s = get_settings()
    lifetime = timedelta(minutes=s.access_token_minutes) if kind == "access" else timedelta(days=s.refresh_token_days)
    now = datetime.now(UTC)
    payload = {"sub": str(user_id), "kind": kind, "tv": token_version, "iat": now, "exp": now + lifetime}
    return jwt.encode(payload, s.jwt_secret, algorithm=ALGORITHM)


class TokenError(Exception):
    pass


def decode_token(token: str, kind: TokenKind) -> tuple[uuid.UUID, int]:
    try:
        payload = jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGORITHM])
    except jwt.PyJWTError as exc:
        raise TokenError("Your session has expired. Sign in again.") from exc
    if payload.get("kind") != kind:
        raise TokenError("Wrong token type.")
    try:
        return uuid.UUID(payload["sub"]), int(payload.get("tv", 0))
    except (KeyError, ValueError) as exc:
        raise TokenError("Malformed token.") from exc
