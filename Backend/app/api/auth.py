"""Lightweight PBKDF2 + HMAC-SHA256 authentication endpoints."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.schemas.auth import AuthResponse, LoginRequest, SignupRequest, UserProfile

router = APIRouter(prefix="/auth", tags=["auth"])

_COOKIE_NAME = "exolens_token"
_PBKDF2_ITERATIONS = 120_000


def _hash_password(password: str, salt: bytes | None = None) -> str:
    salt_bytes = salt or os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, _PBKDF2_ITERATIONS)
    return f"{salt_bytes.hex()}${digest.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, digest_hex = stored_hash.split("$", 1)
        salt_bytes = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
    except ValueError:
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, _PBKDF2_ITERATIONS)
    return hmac.compare_digest(actual, expected)


def _b64_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64_decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def _issue_token(user: UserProfile, secret: str, ttl_s: int) -> str:
    payload = {
        "sub": user.email,
        "name": user.name,
        "role": user.role,
        "exp": int(time.time()) + ttl_s,
    }
    body = _b64_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = hmac.new(secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest()
    return f"{body}.{_b64_encode(sig)}"


def _decode_token(token: str, secret: str) -> UserProfile | None:
    if "." not in token:
        return None
    body, sig_b64 = token.split(".", 1)
    expected_sig = hmac.new(secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest()
    try:
        actual_sig = _b64_decode(sig_b64)
    except Exception:
        return None
    if not hmac.compare_digest(expected_sig, actual_sig):
        return None
    try:
        payload = json.loads(_b64_decode(body).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return UserProfile(
            name=str(payload["name"]),
            email=str(payload["sub"]),
            role=str(payload["role"]),
        )
    except Exception:
        return None


def _extract_token(request: Request) -> str | None:
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return request.cookies.get(_COOKIE_NAME)


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def signup(payload: SignupRequest, request: Request, response: Response) -> AuthResponse:
    """Register a new researcher/demo user account."""
    store = request.app.state.store
    settings = request.app.state.settings

    user = UserProfile(name=payload.name.strip(), email=payload.email.strip().lower(), role=payload.role)
    pw_hash = _hash_password(payload.password)
    try:
        created = await store.create_user(user, password_hash=pw_hash)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    token = _issue_token(created, settings.auth_secret, settings.auth_token_ttl_s)
    response.set_cookie(key=_COOKIE_NAME, value=token, httponly=True, samesite="lax", max_age=settings.auth_token_ttl_s)
    return AuthResponse(user=created, token=token)


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, request: Request, response: Response) -> AuthResponse:
    """Authenticate an existing account and return a signed token."""
    store = request.app.state.store
    settings = request.app.state.settings

    found = await store.get_user_by_email(payload.email)
    if found is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    user, pw_hash = found
    if not _verify_password(payload.password, pw_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    ttl = settings.auth_token_ttl_s if payload.remember else 3600 * 12
    token = _issue_token(user, settings.auth_secret, ttl)
    response.set_cookie(key=_COOKIE_NAME, value=token, httponly=True, samesite="lax", max_age=ttl)
    return AuthResponse(user=user, token=token)


@router.post("/logout")
async def logout(response: Response) -> dict[str, str]:
    """Clear the session cookie."""
    response.delete_cookie(key=_COOKIE_NAME)
    return {"status": "ok"}


@router.get("/me")
async def me(request: Request) -> dict[str, UserProfile]:
    """Restore user profile from bearer token or cookie."""
    settings = request.app.state.settings
    token = _extract_token(request)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    user = _decode_token(token, settings.auth_secret)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session token.")
    return {"user": user}
