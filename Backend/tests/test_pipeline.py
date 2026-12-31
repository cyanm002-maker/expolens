import asyncio

from app.config import Settings
from app.db import LocalStore
from app.schemas.analysis import AnalysisRequest
from app.services.ml_adapter import MLClassifierAdapter
from app.services.pipeline import AnalysisPipeline
from app.workers.base import PipelineEvent, create_job_runner
from app.workers.local_runner import LocalAsyncRunner
from scripts.seed_demo_stars import seed_demo_dataset


def test_pipeline_run_emits_stages_in_order_and_persists_target(tmp_path):
    async def _run():
        settings = Settings(cache_dir=tmp_path, ml_checkpoint_path=None)
        store = LocalStore(tmp_path)
        adapter = MLClassifierAdapter()
        await seed_demo_dataset(tmp_path, store, adapter=adapter)

        pipeline = AnalysisPipeline(settings=settings, store=store, adapter=adapter)
        events: list[PipelineEvent] = []

        async def _emit(ev: PipelineEvent) -> None:
            events.append(ev)

        record = await pipeline.run(AnalysisRequest(query="Kepler-10"), emit=_emit)
        stages = [e.stage for e in events]
        assert stages == ["fetching", "detrending", "searching", "classifying", "done"]
        assert record.id == "kepler-10"
        stored = await store.get_target("kepler-10")
        assert stored is not None
        assert stored.period > 0

    asyncio.run(_run())


def test_local_async_runner_streams_events_and_handles_errors(tmp_path, monkeypatch):
    async def _run():
        settings = Settings(cache_dir=tmp_path, ml_checkpoint_path=None)
        store = LocalStore(tmp_path)
        adapter = MLClassifierAdapter()
        await seed_demo_dataset(tmp_path, store, adapter=adapter)
        pipeline = AnalysisPipeline(settings=settings, store=store, adapter=adapter)

        runner = create_job_runner(settings, store, pipeline)
        assert isinstance(runner, LocalAsyncRunner)

        # Success path
        job = await runner.enqueue(AnalysisRequest(query="Kepler-10"))
        seen_stages: list[str] = []
        async for ev in runner.subscribe(job.jobId):
            seen_stages.append(ev.stage)
            if ev.stage in {"done", "error"}:
                break

        assert "fetching" in seen_stages
        assert seen_stages[-1] == "done"
        saved_job = await store.get_job(job.jobId)
        assert saved_job is not None
        assert saved_job.stage == "done"
        assert saved_job.targetId == "kepler-10"

        # Offline unknown target -> error stage
        import app.services.mast_fetcher as mf

        def _timeout(*args, **kwargs):
            raise TimeoutError("MAST offline")

        monkeypatch.setattr(mf, "_query_mast_sync", _timeout)
        err_job = await runner.enqueue(AnalysisRequest(query="TIC 999999999999"))
        err_stages: list[str] = []
        async for ev in runner.subscribe(err_job.jobId):
            err_stages.append(ev.stage)
            if ev.stage in {"done", "error"}:
                break

        assert err_stages[-1] == "error"
        saved_err = await store.get_job(err_job.jobId)
        assert saved_err is not None
        assert saved_err.stage == "error"
        assert saved_err.error is not None
        await runner.close()

    asyncio.run(_run())
