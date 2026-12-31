import asyncio
import json

import httpx


def test_health_and_seeded_targets_endpoints(test_app):
    async def _run():
        async with test_app.router.lifespan_context(test_app):
            transport = httpx.ASGITransport(app=test_app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                health = await client.get("/api/health")
                assert health.status_code == 200
                h_data = health.json()
                assert h_data["store"] == "local"
                assert h_data["queue"] == "local"
                assert h_data["demoTargetsCount"] == 15

                targets = await client.get("/api/targets")
                assert targets.status_code == 200
                t_list = targets.json()
                assert len(t_list) == 15

                eb_only = await client.get("/api/targets", params={"status": "warn"})
                assert eb_only.status_code == 200
                assert len(eb_only.json()) >= 1
                assert all(item["status"] == "warn" for item in eb_only.json())

                detail = await client.get("/api/targets/kepler-10")
                assert detail.status_code == 200
                d_data = detail.json()
                assert d_data["catalogId"] == "KIC 11904151"
                assert "CONFIRMED" not in d_data["statusLabel"].upper()

                missing = await client.get("/api/targets/does-not-exist")
                assert missing.status_code == 404
                assert "error" in missing.json()

    asyncio.run(_run())


def test_target_curves_and_dossier_endpoints(test_app):
    async def _run():
        async with test_app.router.lifespan_context(test_app):
            transport = httpx.ASGITransport(app=test_app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                lc = await client.get("/api/targets/kepler-10/light-curve", params={"period": 1.15})
                assert lc.status_code == 200
                lc_data = lc.json()
                assert len(lc_data["cadences"]) > 0
                assert len(lc_data["bins"]) == 41

                pg = await client.get("/api/targets/kepler-10/periodogram")
                assert pg.status_code == 200
                assert len(pg.json()) > 0
                assert any(pt["isPeak"] for pt in pg.json())

                oe = await client.get("/api/targets/kepler-10/odd-even")
                assert oe.status_code == 200
                assert len(oe.json()) == 41

                cont = await client.get("/api/targets/kepler-10/continuous")
                assert cont.status_code == 200
                assert len(cont.json()) > 0

                html_res = await client.get("/api/targets/kepler-10/dossier", params={"format": "html"})
                assert html_res.status_code == 200
                assert "text/html" in html_res.headers["content-type"]
                assert "Kepler-10" in html_res.text

                json_res = await client.get("/api/targets/kepler-10/dossier", params={"format": "json"})
                assert json_res.status_code == 200
                assert json.loads(json_res.text)["catalogId"] == "KIC 11904151"

                pdf_res = await client.get("/api/targets/kepler-10/dossier", params={"format": "pdf"})
                assert pdf_res.status_code == 200
                assert any(ct in pdf_res.headers["content-type"] for ct in ("application/pdf", "text/html"))

    asyncio.run(_run())


def test_analysis_sync_async_sse_and_auth_flow(test_app):
    async def _run():
        async with test_app.router.lifespan_context(test_app):
            transport = httpx.ASGITransport(app=test_app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                sync_res = await client.post("/api/analysis/run", json={"query": "Kepler-10", "sync": True})
                assert sync_res.status_code == 200
                assert sync_res.json()["status"] == "done"
                assert sync_res.json()["target"]["id"] == "kepler-10"

                async_res = await client.post("/api/analysis/run", json={"query": "Kepler-10", "sync": False})
                assert async_res.status_code == 202
                job_id = async_res.json()["jobId"]

                stages: list[str] = []
                async with client.stream("GET", f"/api/analysis/jobs/{job_id}/stream") as stream:
                    assert stream.status_code == 200
                    async for line in stream.aiter_lines():
                        if line.startswith("data: "):
                            ev = json.loads(line[6:])
                            stages.append(ev["stage"])
                            if ev["stage"] in {"done", "error"}:
                                break
                assert stages[-1] == "done"

                job_poll = await client.get(f"/api/analysis/jobs/{job_id}")
                assert job_poll.status_code == 200
                assert job_poll.json()["stage"] == "done"

                # Auth flow
                signup = await client.post(
                    "/api/auth/signup",
                    json={
                        "name": "Ada Lovelace",
                        "email": "ada@exolens.org",
                        "role": "Researcher",
                        "password": "secret-password",
                    },
                )
                assert signup.status_code == 201
                token = signup.json()["token"]
                assert signup.json()["user"]["email"] == "ada@exolens.org"

                me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
                assert me.status_code == 200
                assert me.json()["user"]["name"] == "Ada Lovelace"

                bad_login = await client.post(
                    "/api/auth/login",
                    json={"email": "ada@exolens.org", "password": "wrong-password", "remember": True},
                )
                assert bad_login.status_code == 401
                assert "error" in bad_login.json()

                good_login = await client.post(
                    "/api/auth/login",
                    json={"email": "ada@exolens.org", "password": "secret-password", "remember": True},
                )
                assert good_login.status_code == 200
                assert good_login.json()["token"]

                logout = await client.post("/api/auth/logout")
                assert logout.status_code == 200

    asyncio.run(_run())
