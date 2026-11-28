import re
import uuid

from pydantic import BaseModel, Field, field_validator

USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{3,32}$")


def _clean_display(v: str) -> str:
    v = " ".join(v.split())
    if not 1 <= len(v) <= 32:
        raise ValueError("Display name must be 1–32 characters.")
    return v


class GuestIn(BaseModel):
    display_name: str

    @field_validator("display_name")
    @classmethod
    def _display(cls, v: str) -> str:
        return _clean_display(v)


class RegisterIn(BaseModel):
    username: str
    password: str = Field(min_length=8, max_length=128)
    display_name: str | None = None

    @field_validator("username")
    @classmethod
    def _username(cls, v: str) -> str:
        if not USERNAME_RE.match(v):
            raise ValueError("Username must be 3–32 letters, numbers or underscores.")
        return v.lower()

    @field_validator("display_name")
    @classmethod
    def _display(cls, v: str | None) -> str | None:
        return None if v is None else _clean_display(v)


class LoginIn(BaseModel):
    username: str
    password: str

    @field_validator("username")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.lower()


class RefreshIn(BaseModel):
    refresh_token: str


class UserOut(BaseModel):
    id: uuid.UUID
    username: str | None
    display_name: str
    is_guest: bool
    avatar_seed: str
    xp: int

    model_config = {"from_attributes": True}


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    user: UserOut
