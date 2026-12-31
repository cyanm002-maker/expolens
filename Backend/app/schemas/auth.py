"""Authentication request and user profile schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

AllowedRole = Literal[
    "Researcher",
    "Student",
    "Citizen scientist",
    "Educator",
    "Astrophysicist",
]
ALLOWED_ROLES: tuple[str, ...] = (
    "Researcher",
    "Student",
    "Citizen scientist",
    "Educator",
    "Astrophysicist",
)


class SignupRequest(BaseModel):
    """User registration payload compatible with Auth.tsx and docs/Frontend.md."""

    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=6, max_length=256)
    role: AllowedRole = "Researcher"


class LoginRequest(BaseModel):
    """User login payload."""

    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=1, max_length=256)
    remember: bool = True


class UserProfile(BaseModel):
    """Public user representation returned to the frontend."""

    name: str
    email: str
    role: str


class AuthResponse(BaseModel):
    """Response returned by signup and login endpoints."""

    user: UserProfile
    token: str
