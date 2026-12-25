import uuid
from dataclasses import dataclass
from typing import Optional
from urllib.parse import unquote

from fastapi import Header, HTTPException, status


@dataclass
class AuthenticatedUser:
    id: str
    email: str
    name: str = ""


async def get_current_user(
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
    x_user_name: Optional[str] = Header(default=None, alias="X-User-Name"),
) -> AuthenticatedUser:
    """
    Lightweight frictionless user identification via X-User-Id (UUID) and X-User-Name.
    Keeps per-user data isolation in PostgreSQL without requiring email/password auth.
    """
    if not x_user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-User-Id header. Please enter your name to start.",
        )

    try:
        parsed_id = str(uuid.UUID(x_user_id.strip()))
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid X-User-Id header (must be a valid UUID).",
        )

    clean_name = unquote(x_user_name or "Builder").strip()[:80] or "Builder"
    return AuthenticatedUser(
        id=parsed_id,
        email=f"{parsed_id[:8]}@doit.local",
        name=clean_name,
    )
