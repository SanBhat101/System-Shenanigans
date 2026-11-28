from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.auth.deps import CurrentUser, SessionDep
from app.auth.schemas import GuestIn, LoginIn, RefreshIn, RegisterIn, TokenPair, UserOut
from app.auth.security import (
    TokenError,
    create_token,
    decode_token,
    hash_password,
    new_avatar_seed,
    verify_password,
)
from app.models import User

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _pair(user: User) -> TokenPair:
    return TokenPair(
        access_token=create_token(user.id, "access", user.token_version),
        refresh_token=create_token(user.id, "refresh", user.token_version),
        user=UserOut.model_validate(user),
    )


async def _username_taken(session: SessionDep, username: str) -> bool:
    return (await session.scalar(select(User.id).where(User.username == username))) is not None


@router.post("/guest", response_model=TokenPair)
async def guest(body: GuestIn, session: SessionDep) -> TokenPair:
    user = User(display_name=body.display_name, is_guest=True, avatar_seed=new_avatar_seed())
    session.add(user)
    await session.commit()
    return _pair(user)


@router.post("/register", response_model=TokenPair, status_code=status.HTTP_201_CREATED)
async def register(body: RegisterIn, session: SessionDep) -> TokenPair:
    if await _username_taken(session, body.username):
        raise HTTPException(status.HTTP_409_CONFLICT, "That username is taken. Try another.")
    user = User(
        username=body.username,
        password_hash=hash_password(body.password),
        display_name=body.display_name or body.username,
        is_guest=False,
        avatar_seed=new_avatar_seed(),
    )
    session.add(user)
    await session.commit()
    return _pair(user)


@router.post("/claim", response_model=TokenPair)
async def claim(body: RegisterIn, user: CurrentUser, session: SessionDep) -> TokenPair:
    """Turn a guest into a full account, keeping their progress."""
    if not user.is_guest:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This account already has a username.")
    if await _username_taken(session, body.username):
        raise HTTPException(status.HTTP_409_CONFLICT, "That username is taken. Try another.")
    user.username = body.username
    user.password_hash = hash_password(body.password)
    user.is_guest = False
    if body.display_name:
        user.display_name = body.display_name
    user.token_version += 1
    await session.commit()
    return _pair(user)


@router.post("/login", response_model=TokenPair)
async def login(body: LoginIn, session: SessionDep) -> TokenPair:
    user = await session.scalar(select(User).where(User.username == body.username))
    if user is None or not user.password_hash or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Username or password is incorrect.")
    return _pair(user)


@router.post("/refresh", response_model=TokenPair)
async def refresh(body: RefreshIn, session: SessionDep) -> TokenPair:
    try:
        user_id, tv = decode_token(body.refresh_token, "refresh")
    except TokenError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc)) from exc
    user = await session.get(User, user_id)
    if user is None or user.token_version != tv:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session has expired. Sign in again.")
    return _pair(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(user: CurrentUser, session: SessionDep) -> None:
    user.token_version += 1
    await session.commit()


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)
