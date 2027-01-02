# Changelog

All notable changes to NovoMCP are recorded here. The format is [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- `compute_energy`, `optimize_geometry_nnp` and `run_conformer_search` in the
  apps server accept the `engine` parameter (`ase`/`alchemi`, or
  `crest`/`alchemi`), which the engine has and their descriptions refer to.
  Without it the gateway's schema dropped the argument before it was sent.
- `novomcp-apps/scripts/check_drift.py`, run by CI: compares every tool the
  apps server declares with the engine's catalog, in description and in
  parameters. 43 tools are already out of step and are recorded in
  `scripts/drift-baseline.json`, so only new drift fails. Shrinking that
  file is the point; `--record` updates it.
- An optional check in tool search, off by default. With `NOVO_TOOL_GATE=on`, a
  small model decides whether a message asks for something a tool can do, and
  search returns no retrieved tools when it doesn't. If the check can't run,
  search works as before. Messages about legality, licences or controlled
  substances skip the check, so it can't hide `check_compliance`. Other messages
  are sent to the chosen provider while it is on; see `docs/configuring-llm.md`.
- `novomcp doctor` checks a setup, from Python to the assistant's settings, and names a fix for whatever fails. `novomcp --help` and `--version` answer instead of starting the engine.
- The engine says when it is ready, with its addresses and a first command to try. If its port is taken, it says what to do.

### Changed
- `run_qm_calculation` in the apps server now declares its parameter under
  the engine's canonical name, `calculation`, instead of `calculation_type`.
  The engine accepts either, so behaviour is unchanged. Found by the new
  drift check on its first run.
- The start-up log no longer lists every route and every service that isn't connected. Set `LOG_LEVEL=DEBUG` to see them.
- The description of `get_molecule_profile` now says when to use it, so semantic
  tool search finds it more often for general questions such as "is this
  drug-like?".

### Fixed
- Eleven tool descriptions in the apps server contradicted the engine, so an
  MCP client was told things that weren't so: `run_molecular_dynamics` said
  short simulations return results directly when every run returns a job to
  poll; `dock_molecules` described a confirmation step for single molecules
  that don't need one, and quoted credit costs; `list_funnels` offered
  credits consumed; `compute_energy` and `optimize_geometry_nnp` named
  MACE-MP-0, while the published image serves MACE-MPA-0;
  `save_funnel_stage` said to call it after each step, though tool calls are
  logged server-side already; `parameterize_metal` omitted that it is an
  async job. All eleven now carry the engine's own wording.
- The drift check read a parameter declared after a comment as missing, so it
  reported `event_type` on `get_funnel_audit` as absent when it is declared.
- The molecule viewer and the results table said a molecule was clean when the
  engine had flagged it. They read only one of the two structural-alert shapes
  the engine returns; aspirin's Brenk alert showed as "PAINS ✓ Reactive ✓".
- A screen whose tool call failed fell back to its own defaults and showed a
  state that never happened: with no metering configured, the credit screen
  showed a free trial with no credits left and told the user to upgrade. Screens
  now show what went wrong.
- A tool whose backing service isn't configured no longer reports a transient
  error and suggests retrying.
- The structure viewer showed a pLDDT confidence legend, and labelled its
  colour-by-B-factor button "Confidence", for every structure. In an
  experimental structure that column holds atomic displacement, not
  confidence. Both now follow the result: a structure is treated as predicted
  when it carries per-residue pLDDT, a mean pLDDT, or a prediction source such
  as OpenFold3, and is labelled "B-factor" otherwise.
- The apps server works with `--stdio`. It sent the engine no key, so every tool
  call was refused; it now sends `NOVOMCP_API_KEY`, or a placeholder that a local
  engine accepts. Its logs go to stderr, so stdout holds only protocol messages.
- `search_literature` in the apps server, and `get_credit_usage` in both the
  engine and the apps server, now describe what a self-hosted engine does:
  literature comes from PubMed by default, and there are no credits or billing.
- The MCP apps server in `novomcp-apps/` starts again. Leftover code had kept
  `server.ts` from parsing since 1.1.0, and the pages its screens build from were
  missing. One script now generates them and builds every screen, and CI builds
  the app and runs it against the engine.
- `.env.example` named 8026 for `OPENFOLD3_URL` and said the image collides with
  `addie-models` on 8025. Since 2.1.0 the service listens on 8024, which
  `gromacs-md` already uses, and its page publishes it as `-p 8027:8024`. The
  file now gives 8027 and names the real collision, and documents
  `OPENFOLD3_API_KEY`, which the engine sends as `X-API-Key` on every
  prediction call.
- The README said Chai-1 and Boltz-2 "speak the same wire format as OpenFold3",
  which the service's own page contradicts: neither serves this contract out of
  the box, and each needs a wrapper. The slot is a contract, not a model.

## [2.1.0] - 2026-12-31

### Added
- `compose.cpu.yml`, an overlay that brings up the CPU compute stack —
  `chem-props`, `addie-models`, `novomcp-properties` and `novomcp-qm` — already
  wired to the engine and the dashboard:
  `docker compose -f docker-compose.yml -f compose.cpu.yml up`.

### Changed
- `get_protein_structure` is now one of the always-available tools: looking a
  structure up in RCSB by PDB ID or protein name needs no service. A bare
  install now lists **19 of 69** tools, not 18. `OPENFOLD3_URL` still gates
  `predict_structure`, `get_structure_result`, and this tool's de-novo
  prediction fallback for a sequence with no experimental structure.
- `run_novo_ag` (`agm`) counts the local SQLite omics pack as the omics stage,
  the same way the omics tools do. Before, it asked for `NOVOMCP_DB_HOST` and
  returned a setup guide even when the pack was installed.
- The web dashboard has the new NovoMCP look: forest green and gold, the winged N logo, and Schibsted Grotesk, Inter and JetBrains Mono, all bundled with the app. Light and dark themes both follow it. Every status now has an icon or a word as well as a color.
- The package author is listed as NovoMCP.

### Fixed
- Service ports in `.env.example` now match what each image listens on
  (`addie-models` 8025, `autodock-gpu` 8022, `gromacs-md` 8024,
  `lead-optimization` 8023, `novomcp-properties` 8030, `novomcp-qm` 8031,
  `novomcp-nnp` 8032), with a note on the two pairs that collide on one host.
  `CHEM_PROPS_URL` and `GROMACS_API_KEY` were missing from the file.
- `docs/deploying-services/openfold3.md` documented `PREDICT_STRUCTURE_URL`,
  which the engine never reads; structure prediction is wired with
  `OPENFOLD3_URL` whether the image behind it is OpenFold3, Chai or Boltz.
- `docs/deploying-services/README.md` said similarity search and compliance
  filtering run in-process. Both are service-backed and hidden until wired.
  `docs/optional-data-services.md` listed `search_similar` as in-process too.
- The `chem-props` verification calls in the docs used endpoints the service
  doesn't serve (`/api/v1/calculate`, `/api/properties`); the engine calls
  `/chem-props/calculate_single`.
- `docs/deploying-services/novomcp-neb.md` documented port 8034; the image
  listens on 8032, which collides with `novomcp-nnp`.
- Gnina was listed as a wrapped compute backend in the README and NOTICE files;
  the engine has no Gnina path (docking is AutoDock-GPU).
- AIMNet2 was named as an NNP backend in the README, the NOTICE files, the
  dashboard's connector list and two docs pages. The published `novomcp-nnp`
  image serves MACE-MPA-0 and ANI-2x only, and asking for any other `method`
  already returned "not available".
- The per-service env-var tables listed variables the services don't read, and
  missed names they do. `gromacs-md` reads `MAX_CONCURRENT_SIMS`,
  `LOCAL_RESULTS_DIR` and `RESULTS_HOST_DIR` (not `MAX_CONCURRENT`,
  `RESULTS_DIR`, `RESEND_API_KEY` or `HMR_HYDROGEN_MASS_DA`, so the
  email-on-completion note went too); `autodock-gpu` reads
  `MAX_CONCURRENT_DOCKING`, `NRUNS` and `MAX_POSES`; the NEB image count and
  iteration cap, the NNP backend/engine choice and the properties batch size
  are per-request arguments rather than env vars. Each service's inbound
  API-key variable is now in its table.
- `novomcp-nnp.md` said `engine=alchemi` returns `503` without the ALCHEMI
  toolkit. It falls back to the ASE path instead, and there is no
  `ALCHEMI_ENABLED` variable.
- The count of default tools that read a public API left out `audit_system`,
  which fetches from RCSB when it is given a PDB ID rather than structure text.
  Six of the 19 reach a public API, and the docs now name each one.
- With Pinecone configured, `search_literature` now falls back to PubMed when the index query or the query embedding fails. Before, a failed index query returned zero papers, and a failed embedding could return unrelated ones.
- `search_patents` now reports an error when the search fails, instead of zero patents or unrelated ones.
- The engine's health and server-info endpoints take their version from the engine instead of a fixed `2.0.0`.

### Removed
- Old logo images, starter icons and an unregistered service worker that the dashboard no longer used.

## [2.0.0] - 2026-12-25

### Upgrading from 1.4.3
- **Reaching the engine from another machine:** set `NOVOMCP_HOST=0.0.0.0` first. Outside Docker, the engine now listens only on the machine it runs on.
- **Renamed settings, with no fallback:** `GROMACS_URL` is now `GROMACS_MD_URL`, `LEAD_OPT_URL` is `LEAD_OPTIMIZATION_URL`, and `MOLMIM_URL` is `MOLMIM_OPTIMIZER_URL`. The docs already used the new names.
- **Custom spine modules:** `CreditMeter` is now `UsageMeter`. A `spine_custom` module has to provide a class with that name.
- **Reading the audit log or tool results from code:** the credit fields are gone from both.
- **`predict_clinical_outcomes` is removed.**

### Added
- Web dashboard for a self-hosted engine: service status, a Connections page for keys and service URLs, a molecule profile page, and settings. `docker compose up` starts it with the engine, and it is published as `ghcr.io/novomcp/web`.
- Activity page: every tool call with its inputs and outcome, search and filters, CSV or raw log download, and a timeline for each run. The local audit log now records the arguments and a short result; values that look like secrets are redacted.
- Snowflake and Databricks on a self-hosted install. Save a connection on the dashboard's Connections page and the engine lists `push_to_destination` (results or a run's audit trail to a table, created if missing) and `pull_from_source` (read a table, run tools over each SMILES, optionally push the enriched rows back). The Activity page gets **Send to warehouse** for filtered calls or one run. Exports and pipelines are recorded in the local audit log; nothing is metered.
- Novo Station: run the engine, dashboard and compute services on a DGX Spark with `compose.spark.yml`.
- Published engine image, `ghcr.io/novomcp/novomcp`, for amd64 and arm64.
- `run_materials_ag` (`mgm <application>`): a guided screening protocol for OLED, electrolyte and catalyst materials. Without the QM and NNP services it returns a setup guide.
- `search_literature` works with no key, using PubMed. With Pinecone configured, the semantic index is tried first.
- `target_discovery`, `validate_target` and `stratify_patients` can read a local SQLite data pack instead of a database server.
- Request traces to any OpenTelemetry (OTLP) backend, off by default.

### Changed
- **The engine now listens on `127.0.0.1` by default instead of `0.0.0.0`.** Local mode asks for no credentials, so a plain `novomcp` start is now reachable only from the same machine. If other machines connect to an engine you run outside Docker, set `NOVOMCP_HOST=0.0.0.0` before upgrading and put it behind a firewall. The published Docker image sets this itself, so `docker run -p 8018:8018` works as before. The dashboard's dev server (`npm run dev`) also binds `127.0.0.1` now. (#142)
- The minimum MDAnalysis version is now 2.8.0, up from 2.7.0. PyPI labels 2.7.0 as GPLv3+ and 2.8.0 onward as LGPLv3+. A fresh install already picks a newer version; an environment pinned to 2.7.0 has to upgrade.
- The self-hosted engine has no credits or tiers. Every tool is available to every caller, and nothing is metered.
- A bare install lists 18 of the 69 tools; the rest appear as you configure services. `save_funnel_stage`, `get_funnel_audit` and `list_funnels` now work locally.
- `check_compliance` calls an optional external service set with `NOVOMCP_COMPLIANCE_URL`.
- `analyze_admet_trajectory` decides whether an endpoint moved relative to that endpoint's own spread, instead of one fixed threshold, and no longer labels a series FROZEN when its late half swings out and back. Some labels will differ from 1.4.3.

### Fixed
- `screen_library` counted every molecule outside the corpus as free of structural alerts. Novel molecules now get the PAINS/BRENK screen, so earlier `alert_free` counts may have been too high. (#151)
- `get_molecule_profile` returned success for a molecule it could not read. It now fails with the reason. (#150)
- pKa results described some acids as bases and some bases as acids. The wording now follows the ionizable group. (#110)
- Molecular dynamics on a local engine runs without Kubernetes, reports a refused system at submission, and can be polled and cancelled from an MCP client.
- `get_job_status` marks its times as UTC and says when a running job should finish.
- MCP clients are told the engine's real version, and the `changelog` resource lists this project's releases. Both said 2.7.0. (#149)
- The `novomcp` package on PyPI and the engine's Docker image now include `LICENSE`, `LICENSE.core` and `NOTICE`; earlier ones shipped without them. `LICENSE` is now the full Apache-2.0 text, and the explanation of which code is under which license moved to `NOTICE`. License terms are unchanged.
- The dashboard's Docker image now includes `LICENSE`, `NOTICE` and the license texts of its bundled fonts.
- Databricks queries now use the `?` placeholder the current `databricks-sql-connector` expects.
- The pull pipeline no longer fails when a row has no exclusion reason.

### Security
- The dashboard's local API rejects changes sent from other websites, and `~/.novo` is created readable only by its owner.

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
