"""Top-level `/api` router."""

from __future__ import annotations

from fastapi import APIRouter

from . import analysis, auth, health, targets

api_router = APIRouter(prefix="/api")
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(targets.router)
api_router.include_router(analysis.router)
