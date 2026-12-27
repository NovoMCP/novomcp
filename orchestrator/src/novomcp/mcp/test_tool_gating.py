"""Tests for the local-availability gate on tools a bare install can run.

Two tools were hidden from `tools/list` by a dependency they don't actually
need for their main path:

  - `get_protein_structure` resolves PDB IDs and known protein names straight
    from RCSB; OpenFold3 is only the de-novo fallback.
  - `run_novo_ag`'s omics stage is satisfied by the local SQLite data pack as
    well as by a Postgres omics schema.

Both are env-only checks, so these run with no network and no services.
"""
import asyncio

from novomcp.mcp.tools import MCPToolExecutor, is_tool_locally_available


def _agm(args):
    return asyncio.run(MCPToolExecutor._execute_run_novo_ag(None, args))


def _clear_compute_env(monkeypatch):
    for var in (
        "OPENFOLD3_URL", "NOVOMCP_DB_HOST", "AURORA_HOST", "ADDIE_MODELS_URL",
        "AUTODOCK_GPU_URL", "GROMACS_MD_URL", "NOVOMCP_SHOW_HIDDEN_TOOLS",
    ):
        monkeypatch.delenv(var, raising=False)


def test_get_protein_structure_visible_without_openfold3(monkeypatch):
    """The RCSB lookup path needs no structure-prediction service."""
    _clear_compute_env(monkeypatch)
    monkeypatch.setenv("NOVOMCP_OMICS_DB", "/nonexistent/omics.db")
    assert is_tool_locally_available("get_protein_structure")
    # The prediction-only tools stay gated.
    assert not is_tool_locally_available("predict_structure")
    assert not is_tool_locally_available("get_structure_result")


def test_agm_omics_satisfied_by_sqlite_pack(monkeypatch, tmp_path):
    """An installed omics pack counts as the omics stage, with no Postgres."""
    _clear_compute_env(monkeypatch)
    pack = tmp_path / "omics.db"
    pack.write_bytes(b"")
    monkeypatch.setenv("NOVOMCP_OMICS_DB", str(pack))

    r = _agm({"disease": "acute myeloid leukemia"})
    assert r.success
    assert r.data["status"] == "setup_required"  # ADMET/docking/MD still unwired
    missing = {m["env_var"] for m in r.data["missing_services"]}
    assert not any("NOVOMCP_DB_HOST" in m for m in missing), missing
    assert "ADDIE_MODELS_URL" in missing

    # The omics tools themselves agree with that verdict.
    assert is_tool_locally_available("target_discovery")


def test_agm_reports_omics_when_neither_pack_nor_postgres(monkeypatch):
    _clear_compute_env(monkeypatch)
    monkeypatch.setenv("NOVOMCP_OMICS_DB", "/nonexistent/omics.db")

    r = _agm({"disease": "acute myeloid leukemia"})
    assert r.data["status"] == "setup_required"
    missing = {m["env_var"] for m in r.data["missing_services"]}
    assert any("NOVOMCP_DB_HOST" in m for m in missing), missing
    assert not is_tool_locally_available("target_discovery")


def test_agm_runs_the_funnel_with_pack_and_services(monkeypatch, tmp_path):
    """With the pack installed, only the compute services remain to wire."""
    _clear_compute_env(monkeypatch)
    pack = tmp_path / "omics.db"
    pack.write_bytes(b"")
    monkeypatch.setenv("NOVOMCP_OMICS_DB", str(pack))
    monkeypatch.setenv("ADDIE_MODELS_URL", "http://localhost:8025")
    monkeypatch.setenv("AUTODOCK_GPU_URL", "http://localhost:8022")
    monkeypatch.setenv("GROMACS_MD_URL", "http://localhost:8024")

    r = _agm({"disease": "acute myeloid leukemia"})
    assert r.success
    assert r.data.get("status") != "setup_required"
    assert "instructions" in r.data
