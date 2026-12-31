"""Thread/async-safe atomic JSON disk repository for local zero-daemon runs."""

from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path
from typing import Any

from app.schemas.analysis import JobStatusResponse
from app.schemas.auth import UserProfile
from app.schemas.target import TargetRecord


class LocalStore:
    """Atomic JSON-backed AppStore stored under `<base_dir>/store/`."""

    def __init__(self, base_dir: Path) -> None:
        self.store_dir = Path(base_dir) / "store"
        self.store_dir.mkdir(parents=True, exist_ok=True)
        self._targets_path = self.store_dir / "targets.json"
        self._jobs_path = self.store_dir / "jobs.json"
        self._users_path = self.store_dir / "users.json"
        self._locks = {
            "targets": asyncio.Lock(),
            "jobs": asyncio.Lock(),
            "users": asyncio.Lock(),
        }

    @staticmethod
    def _read_json(path: Path) -> dict[str, Any]:
        if not path.exists():
            return {}
        raw = path.read_text(encoding="utf-8").strip()
        if not raw:
            return {}
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}

    @staticmethod
    def _write_json_atomic(path: Path, data: dict[str, Any]) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = path.with_suffix(f"{path.suffix}.tmp")
        tmp_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
        os.replace(tmp_path, path)

    async def upsert_target(self, target: TargetRecord) -> TargetRecord:
        async with self._locks["targets"]:
            data = self._read_json(self._targets_path)
            data[target.id] = target.model_dump()
            self._write_json_atomic(self._targets_path, data)
            return target

    async def get_target(self, target_id: str) -> TargetRecord | None:
        async with self._locks["targets"]:
            data = self._read_json(self._targets_path)
            raw = data.get(target_id)
            return TargetRecord.model_validate(raw) if raw else None

    async def list_targets(
        self,
        q: str | None = None,
        status: str | None = None,
        mission: str | None = None,
    ) -> list[TargetRecord]:
        async with self._locks["targets"]:
            data = self._read_json(self._targets_path)
            records = [TargetRecord.model_validate(v) for v in data.values()]

        query = q.strip().lower() if q else ""
        if query:
            records = [
                r
                for r in records
                if query in r.id.lower()
                or query in r.name.lower()
                or query in r.catalogId.lower()
                or query in r.summary.lower()
            ]
        if status and status.strip().lower() != "all":
            st = status.strip().lower()
            records = [r for r in records if r.status.lower() == st]
        if mission and mission.strip().lower() != "all":
            ms = mission.strip().lower()
            records = [r for r in records if r.mission.lower() == ms]

        records.sort(key=lambda r: (r.updatedAt, r.confidence), reverse=True)
        return records

    async def upsert_job(self, job: JobStatusResponse) -> JobStatusResponse:
        async with self._locks["jobs"]:
            data = self._read_json(self._jobs_path)
            data[job.jobId] = job.model_dump()
            self._write_json_atomic(self._jobs_path, data)
            return job

    async def get_job(self, job_id: str) -> JobStatusResponse | None:
        async with self._locks["jobs"]:
            data = self._read_json(self._jobs_path)
            raw = data.get(job_id)
            return JobStatusResponse.model_validate(raw) if raw else None

    async def create_user(self, user: UserProfile, password_hash: str = "") -> UserProfile:
        normalized_email = user.email.strip().lower()
        normalized_user = UserProfile(name=user.name.strip(), email=normalized_email, role=user.role)
        async with self._locks["users"]:
            data = self._read_json(self._users_path)
            if normalized_email in data:
                raise ValueError(f"An account for {normalized_email} already exists.")
            data[normalized_email] = {
                "user": normalized_user.model_dump(),
                "passwordHash": password_hash,
            }
            self._write_json_atomic(self._users_path, data)
            return normalized_user

    async def get_user_by_email(self, email: str) -> tuple[UserProfile, str] | None:
        normalized_email = email.strip().lower()
        async with self._locks["users"]:
            data = self._read_json(self._users_path)
            entry = data.get(normalized_email)
            if not entry:
                return None
            return UserProfile.model_validate(entry["user"]), str(entry.get("passwordHash", ""))

    async def close(self) -> None:
        return None
