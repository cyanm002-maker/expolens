"""Motor async MongoDB implementation of AppStore."""

from __future__ import annotations

import re
from typing import Any

from app.schemas.analysis import JobStatusResponse
from app.schemas.auth import UserProfile
from app.schemas.target import TargetRecord


class MongoStore:
    """MongoDB persistence backed by Motor."""

    def __init__(self, uri: str, db_name: str = "exolens") -> None:
        from motor.motor_asyncio import AsyncIOMotorClient

        self._client: Any = AsyncIOMotorClient(uri)
        self._db = self._client[db_name]
        self._targets = self._db["targets"]
        self._jobs = self._db["jobs"]
        self._users = self._db["users"]
        self._indexes_ready = False

    async def _ensure_indexes(self) -> None:
        if self._indexes_ready:
            return
        await self._targets.create_index("id", unique=True)
        await self._jobs.create_index("jobId", unique=True)
        await self._users.create_index("email", unique=True)
        self._indexes_ready = True

    async def upsert_target(self, target: TargetRecord) -> TargetRecord:
        await self._ensure_indexes()
        doc = target.model_dump()
        await self._targets.update_one({"id": target.id}, {"$set": doc}, upsert=True)
        return target

    async def get_target(self, target_id: str) -> TargetRecord | None:
        await self._ensure_indexes()
        doc = await self._targets.find_one({"id": target_id}, {"_id": 0})
        return TargetRecord.model_validate(doc) if doc else None

    async def list_targets(
        self,
        q: str | None = None,
        status: str | None = None,
        mission: str | None = None,
    ) -> list[TargetRecord]:
        await self._ensure_indexes()
        filt: dict[str, Any] = {}
        if status and status.strip().lower() != "all":
            filt["status"] = status.strip().lower()
        if mission and mission.strip().lower() != "all":
            filt["mission"] = {"$regex": f"^{re.escape(mission.strip())}$", "$options": "i"}
        if q and q.strip():
            rx = {"$regex": re.escape(q.strip()), "$options": "i"}
            filt["$or"] = [{"id": rx}, {"name": rx}, {"catalogId": rx}, {"summary": rx}]

        cursor = self._targets.find(filt, {"_id": 0}).sort([("updatedAt", -1), ("confidence", -1)])
        docs = await cursor.to_list(length=500)
        return [TargetRecord.model_validate(d) for d in docs]

    async def upsert_job(self, job: JobStatusResponse) -> JobStatusResponse:
        await self._ensure_indexes()
        doc = job.model_dump()
        await self._jobs.update_one({"jobId": job.jobId}, {"$set": doc}, upsert=True)
        return job

    async def get_job(self, job_id: str) -> JobStatusResponse | None:
        await self._ensure_indexes()
        doc = await self._jobs.find_one({"jobId": job_id}, {"_id": 0})
        return JobStatusResponse.model_validate(doc) if doc else None

    async def create_user(self, user: UserProfile, password_hash: str = "") -> UserProfile:
        await self._ensure_indexes()
        normalized_email = user.email.strip().lower()
        normalized_user = UserProfile(name=user.name.strip(), email=normalized_email, role=user.role)
        from pymongo.errors import DuplicateKeyError

        existing = await self._users.find_one({"email": normalized_email}, {"_id": 1})
        if existing is not None:
            raise ValueError(f"An account for {normalized_email} already exists.")
        try:
            await self._users.insert_one(
                {
                    "email": normalized_email,
                    "user": normalized_user.model_dump(),
                    "passwordHash": password_hash,
                }
            )
        except DuplicateKeyError as exc:
            raise ValueError(f"An account for {normalized_email} already exists.") from exc
        return normalized_user

    async def get_user_by_email(self, email: str) -> tuple[UserProfile, str] | None:
        await self._ensure_indexes()
        doc = await self._users.find_one({"email": email.strip().lower()}, {"_id": 0})
        if not doc:
            return None
        return UserProfile.model_validate(doc["user"]), str(doc.get("passwordHash", ""))

    async def close(self) -> None:
        self._client.close()
