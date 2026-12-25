# Changelog

All notable changes to NovoMCP are recorded here. The format is [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Snowflake and Databricks on a self-hosted install. Save a connection on the dashboard's Connections page and the engine lists `push_to_destination` (results or a run's audit trail to a table, created if missing) and `pull_from_source` (read a table, run tools over each SMILES, optionally push the enriched rows back). The Activity page gets **Send to warehouse** for filtered calls or one run. Exports and pipelines are recorded in the local audit log; nothing is metered.

### Changed
- **The engine now listens on `127.0.0.1` by default instead of `0.0.0.0`.** Local mode asks for no credentials, so a plain `novomcp` start is now reachable only from the same machine. If other machines connect to an engine you run outside Docker, set `NOVOMCP_HOST=0.0.0.0` before upgrading and put it behind a firewall. The published Docker image sets this itself, so `docker run -p 8018:8018` works as before. The dashboard's dev server (`npm run dev`) also binds `127.0.0.1` now. (#142)
- The minimum MDAnalysis version is now 2.8.0, up from 2.7.0. PyPI labels 2.7.0 as GPLv3+ and 2.8.0 onward as LGPLv3+. A fresh install already picks a newer version; an environment pinned to 2.7.0 has to upgrade.

### Fixed
- The `novomcp` package on PyPI and the engine's Docker image now include `LICENSE`, `LICENSE.core` and `NOTICE`; earlier ones shipped without them. `LICENSE` is now the full Apache-2.0 text, and the explanation of which code is under which license moved to `NOTICE`. License terms are unchanged.
- The dashboard's Docker image now includes `LICENSE`, `NOTICE` and the license texts of its bundled fonts.
- Databricks queries now use the `?` placeholder the current `databricks-sql-connector` expects.
- The pull pipeline no longer fails when a row has no exclusion reason.

## [1.4.3] - 2026-08-03

### Fixed
- Package license metadata now reflects the licensing already described by `LICENSE` + `LICENSE.core`: the distribution is declared `Apache-2.0 AND BUSL-1.1` (the orchestration core under BSL 1.1) and the inaccurate "OSI Approved :: Apache" classifier is dropped. Metadata only — no code and no license terms changed.

## [1.4.2] - 2026-08-03

### Fixed
- Unpin `email-validator` (was exact-pinned to `2.1.0`, which PyPI later yanked). The exact pin on a yanked release made strict resolvers (`uv` / `uvx`) refuse the engine and silently fall back to an older version; `pip install novomcp` and `uvx novomcp` now both resolve. No behavior change.

## [1.4.1] - 2026-08-03

### Added
- `pip install novomcp` — the engine is now a Python package with a one-word `novomcp` console command that boots the MCP + REST server. Everything is namespaced under `novomcp.` (src-layout) so it installs cleanly alongside other packages; `python main_https.py` still works from a source checkout. Packaging only — no behavior change.

## [1.4.0] - 2026-07-30

### Changed
- The in-process cheminformatics and public-API search primitives (`calculate_properties`, `get_molecule_info`, `get_molecule_profile`, `batch_profile`, `screen_library`, `search_chembl`, `search_clinical_trials`, `search_biorxiv`) are now sourced from the open-source [novomcp-lite](https://github.com/NovoMCP/novomcp-lite) package (`novomcp_tools`) rather than an inlined copy. The engine and the package now share one implementation — same fields, same numbers — with the engine layering its enrichment DB / ADMET / credits on top. No behavior change for callers.

## [1.3.0] - 2026-07-30

### Added
- `run_conformer_search` — new `engine` argument (`crest` | `alchemi`), orthogonal to `method`. `engine="alchemi"` generates an ETKDG ensemble and relaxes + ranks it in one batched GPU pass (MACE-MP-0 + FIRE) via the [NVIDIA ALCHEMI Toolkit](https://github.com/NVIDIA/nvalchemi-toolkit) when novomcp-qm is built with that backend — a fast path for when CREST's exhaustive metadynamics isn't required. `crest` (default) keeps the existing xTB/CREST path, and any host without a GPU falls back to it automatically. (#22)
- `compute_energy` — new `engine` argument (`ase` | `alchemi`), orthogonal to `method`. `engine="alchemi"` computes single-point energy + forces across a batch in one GPU forward pass (MACE-MP-0) via the ALCHEMI Toolkit when novomcp-nnp is built with that backend; `ase` (default) keeps the existing path. Completes the ALCHEMI engine axis across the NNP/QM compute tools — geometry, energy, and conformers. (#23)

## [1.2.0] - 2026-07-28

### Added
- `optimize_geometry_nnp` — new `engine` argument (`ase` | `alchemi`), orthogonal to `method`. `engine="alchemi"` routes the same NNP relaxation through the [NVIDIA ALCHEMI Toolkit](https://github.com/NVIDIA/nvalchemi-toolkit) GPU-batched dynamics when novomcp-nnp is built with that backend; `ase` (default) keeps the existing ASE BFGS path. ALCHEMI drops in behind a tool agents already call — no new surface to learn.
- `batch_geometry_relaxation` — MCP tool that relaxes a whole library in one batched pass (many systems per GPU kernel) rather than a per-molecule loop, backed by the ALCHEMI Toolkit engine with a sequential fallback. Now the geometry phase of `screen_oled_library` / `screen_electrolyte_library`. Per-item failures are reported inline without failing the batch.
- `analyze_admet_trajectory` — MCP tool that scores an ordered SMILES series in one batched ADMET call and reads how each endpoint moves along the modification (frozen / climbing / descending / cliff / flat / complex); wires `analysis/trajectory_diagnostic` into the tool surface. Thanks @dmarsters (#12).
- `analysis/trajectory_diagnostic` — read an optimization *series*, not just one molecule: decompose an ADMET/property trajectory into per-axis structure (frozen / climbing / descending / cliff / flat / complex). Pure numpy + scipy, self-tested. First community contribution — thanks @dmarsters (#6).

## [1.1.3] - 2026-07-24

### Fixed
- MCP-over-HTTP: handle `DELETE` on the endpoint for Streamable HTTP session termination. Clients that close a session on teardown previously got a `405`; the endpoint now drops the session and returns `204`, completing the HEAD/GET/POST/DELETE transport surface.

## [1.1.2] - 2026-07-24

### Changed
- Install docs: recommend Python 3.11 or 3.12 explicitly and note that the pinned `numpy`/`rdkit` don't publish wheels for Python 3.13/3.14, so fresh machines on system Python hit a source-build wall. No functional change.

### Fixed
- `search_chembl`: retry the EBI ChEMBL API with exponential backoff on transient upstream errors (5xx / timeouts) before surfacing the failure. Still returns the upstream error honestly if EBI stays down — no fallback data.

## [1.1.1] - 2026-07-23

### Fixed
- MCP-over-HTTP: standards-compliant Streamable HTTP clients (e.g. `ollmcp`) now connect end-to-end in local mode. Added the server→client SSE stream on the MCP endpoint (its absence surfaced in strict clients as `unhandled errors in a TaskGroup`), made local mode auth-less for MCP clients so no `Authorization` header is required, and fixed `tools/list` failing on core-tier tools.
- `initialize` now reports the real engine version in `serverInfo` (sourced from `version.py`) instead of a hardcoded value.

## [1.1.0] - 2026-07-23

### Changed
- Engine, dashboard, and documentation updates.

## [1.0.0] - 2026-07-21 — first public release

**The open computational chemistry engine for drug discovery and materials science.**

### What's in the box

**The engine**
- 67 MCP tools spanning cheminformatics, ADMET prediction, molecular docking, molecular dynamics, protein structure prediction, quantum-mechanical calculations, autonomous discovery funnel, literature/patent search, regulatory compliance, and file intelligence
- Full REST API (`POST /v1/tools/{name}`) with a curated OpenAPI at `/v1/openapi.json`
- MCP JSON-RPC endpoint at `/mcp/` with the 2024-11-05 protocol
- 247 registered HTTP routes across MCP, REST, OAuth, admin, WebSocket, and health surfaces
- Boots turnkey: `pip install -r requirements.txt && python3 main_https.py`. Zero env vars required.

**In-process tool execution**
- `calculate_properties`, `search_similar`, and the basic path of `get_molecule_profile` run against RDKit locally with no downstream service. Real values for aspirin: MW 180.16, LogP 1.31, TPSA 63.6, QED 0.55, Lipinski pass.
- All other tools return structured `service unavailable` errors when their downstream compute is unwired. No crashes.

**Pluggable spine (auth, credit metering, audit)**
- `LocalAuthGate` (default): every request resolves to a local user with unlimited access, no keys required
- `NoopMeter` (default): zero credit accounting, always success
- `FileAuditSink` (default): every tool call lands as a JSON-line in `~/.novo/audit.jsonl` with tool name, funnel_id, success, credits, execution time, surface, and truncated error
- `custom` implementations swap in via `NOVO_AUTH=custom` / `NOVO_METER=custom` / `NOVO_AUDIT=custom` and a `spine_custom` module

**Pluggable LLM (OpenAI, Anthropic, Ollama, Azure OpenAI)**
- Auto-detects a provider from present credentials (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AZURE_OPENAI_API_KEY`, or a running Ollama at `http://localhost:11434`)
- Override with `NOVO_LLM=openai|anthropic|ollama|azure|disabled`
- Optional: intent recognition, orchestration planning, project enrichment, semantic tool search, autonomous campaign decisions. None required to run tool calls.

**Deployment**
- `docker compose up` brings up the engine and any subset of compute services you uncomment (chem-props, addie-models, autodock-gpu, gromacs-md, openfold3, novomcp-qm, novomcp-nnp, novomcp-neb, novomcp-properties)
- Per-service deployment guides at `docs/deploying-services/` covering pre-reqs, deploy commands, env wiring, verification, and cost estimates for CPU vs GPU vs multi-GPU tiers
- Cloud reference deploys at `docs/deploying-to-cloud/` for AWS, GCP, and Azure with three tiers each: single VM (docker compose), managed Kubernetes (EKS/GKE/AKS), and serverless spine + on-demand GPU (Fargate/Cloud Run/Container Apps)

**Surfaces**
- Next.js dashboard (`frontend-nextjs/`) as an OSS subset (hosted-product-only pages like billing/keys/team excluded)
- Express/TypeScript MCP gateway (`novomcp-apps/`)
- Backend-configurable via `NOVOMCP_ENGINE_URL` env var, localhost defaults

### Licensing

- **Top-level tree** (surfaces, wrappers, connectors, protocol docs): Apache-2.0 (`LICENSE`)
- **Orchestration core** (`orchestrator/mcp/`): Business Source License 1.1 with a change date of 2029-07-12 to Apache-2.0 (`LICENSE.core`)
- **Pre-trained model weights** in companion repositories (e.g., `novoexpert1-tdc-benchmark`): MIT

### What is not in this repo

By design, the following live separately:
- Curated enrichment datasets at 122M-molecule scale
- Novo AG autonomous discovery-funnel heuristics

None of these are required for the engine to run.

### Verified startup output

```
INFO  Loaded 17 service configurations
INFO  Starting NovoMCP Orchestration Service
INFO  HTTP client initialized
INFO  Spine assembled: auth=LocalAuthGate meter=NoopMeter audit=FileAuditSink
INFO  NovoMCP initialized with 67 tools
INFO  NovoMCP OAuth initialized
INFO  MCP root handler initialized
INFO  Application startup complete.
INFO  Uvicorn running on http://0.0.0.0:8018
```

Then `curl http://localhost:8018/health` returns `{"status":"healthy","service":"novomcp","redis":"disabled","services_available":31}` and `curl -X POST http://localhost:8018/mcp/tools/calculate_properties -H 'Authorization: Bearer x' -d '{"arguments":{"smiles":"CCO"}}'` returns real RDKit values.

[Unreleased]: https://github.com/NovoMCP/novomcp/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/NovoMCP/novomcp/compare/v1.1.3...v1.2.0
[1.1.3]: https://github.com/NovoMCP/novomcp/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/NovoMCP/novomcp/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/NovoMCP/novomcp/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/NovoMCP/novomcp/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/NovoMCP/novomcp/releases/tag/v1.0.0
