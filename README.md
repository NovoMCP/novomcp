# NovoMCP

**The open computational chemistry engine for drug discovery and materials science.**

NovoMCP is an agent-callable engine that exposes molecular intelligence, cheminformatics, ADMET prediction, molecular docking, molecular dynamics, quantum-mechanical calculations, protein structure prediction, and a governed 11-stage discovery funnel, through the [Model Context Protocol](https://modelcontextprotocol.io) and a curated REST API.

One engine. Two domains. Four surfaces.

- **Surfaces:** MCP connector, REST API, Workbench (desktop + web), Next.js dashboard.
- **Wrappers over open compute:** RDKit, GROMACS, AutoDock-GPU, OpenFold3, xTB, CREST, ANI-2x, MACE. Chai-1 and Boltz-2 speak the same wire format as OpenFold3 and run behind the same slot.
- **Governance:** every tool call carries a `funnel_id` and lands in a pluggable audit sink. Local mode writes JSON-lines to `~/.novo/audit.jsonl`; hosted mode writes to a certified audit service.
- **Dual-licensed:** the tree is **Apache-2.0** (what GitHub's badge reports), except the orchestration core in `orchestrator/src/novomcp/mcp/`, which is **BSL 1.1** and converts to Apache-2.0 on **2029-07-12**. Self-hosting, modification and production use are permitted today; see [Licensing](#licensing).

## Quickstart

**Requires Python 3.10–3.12** (3.11 or 3.12 recommended). Python 3.9 hit end-of-life October 2025 and several transitive deps require 3.10+. On the high end, the pinned scientific stack (`numpy`, `rdkit`) doesn't yet publish wheels for Python 3.13/3.14, so those versions fall back to slow source builds on a fresh machine. If your system Python is 3.13+, install a 3.11 or 3.12 alongside it (below) — e.g. `uv python install 3.11`. Check what you have:

```bash
python3 --version
```

If it says `Python 3.10`, `3.11`, or `3.12`, you're set — skip ahead. If it's 3.9 or 3.13+, install a supported Python via whatever channel fits your setup:

- **macOS with Homebrew:** `brew install python@3.11`
- **macOS with the official installer:** download from [python.org/downloads](https://www.python.org/downloads/)
- **Ubuntu / Debian:** `sudo apt install python3.11 python3.11-venv`
- **Fedora / RHEL:** `sudo dnf install python3.11`
- **Windows:** [python.org/downloads](https://www.python.org/downloads/) installer, or use WSL and follow the Linux path
- **pyenv (any OS):** `pyenv install 3.11.9 && pyenv local 3.11.9`
- **Docker / devcontainer:** use `python:3.11-slim` as your base image
- **`asdf`, `mise`, `uv`, `conda`, `mamba`:** all fine — target 3.11 or 3.12 (e.g. `uv python install 3.11`)

The fastest start needs no clone at all — [uv](https://docs.astral.sh/uv/) fetches the package and runs the engine:

```bash
uvx novomcp
```

Or install it into an environment you control: `pip install novomcp`, then `novomcp`.

To work on the engine itself, run it from a checkout:

```bash
git clone https://github.com/NovoMCP/novomcp.git
cd novomcp/orchestrator
python3.11 -m venv .venv && source .venv/bin/activate    # or whichever python 3.10+ binary you installed
python -m pip install --upgrade pip
pip install -r requirements.txt
python main_https.py
```

If you accidentally create the venv with Python 3.9, `python main_https.py` fails fast with an actionable message telling you which install command to run.

The `pip install --upgrade pip` step avoids a common failure mode on macOS/Linux where an older pip can't resolve `psycopg2-binary` wheels; it's optional if you already have pip 23+.

That's it. The engine boots with:

- **Auth**: none required (`LocalAuthGate`, every request resolves to a `local` user with unlimited tier).
- **Metering**: none (`NoopMeter`, no credit accounting).
- **Audit**: local file (`FileAuditSink`, appends JSON-lines to `~/.novo/audit.jsonl`).

Then, in another shell:

```bash
curl -X POST http://localhost:8018/mcp/tools/get_molecule_profile \
  -H 'Authorization: Bearer x' \
  -H 'Content-Type: application/json' \
  -d '{"arguments": {"smiles": "CC(=O)Oc1ccccc1C(=O)O"}}'
```

You get a full molecular profile for aspirin: properties, ADMET predictions, and structural alerts computed against the locally wrapped services (RDKit for properties in local mode; ADMET falls through to the addie-models service when that's wired).

### Web dashboard

The engine is headless — a REST/MCP backend. The **web dashboard** (Next.js) is the visual surface: molecule profiles, engine/service status, and the config screens for keys, compliance, observability, and data connectors. Two ways to run it:

**One command (recommended)** — Docker Compose brings up the engine *and* the dashboard together, wired to each other. You don't have to think about start order:

```bash
docker compose up
```

Then open **http://localhost:3000**.

**Manual (no Docker)** — the engine and the dashboard are two separate processes. Start order doesn't matter: the dashboard degrades gracefully when the engine is down and has a **Recheck** button, so you can start either first. In one terminal run the engine ([above](#quickstart)); in another:

```bash
cd frontend-nextjs
npm install
npm run dev
```

Then open **http://localhost:3000**. The dashboard's server-side routes proxy to the engine at `NOVOMCP_ENGINE_URL` (default `http://localhost:8018`); set that env var if your engine runs elsewhere.

> **Tools available: "N of 69"** — a bare local install has **19 of 69** tools working immediately (profiles, property calc, ChEMBL/clinical-trials/bioRxiv/PubMed-literature search, library screening, RCSB protein-structure lookup, MD pre-flight, job status, run audit trails, and the agm/mgm autonomous-mode triggers). The rest are capability-gated: each unlocks as you wire its optional service (ADMET, docking, MD, QM, NNP, omics, molecule index…). The dashboard shows the live count and which env var unlocks each capability.

## Configuration

The engine's spine is configurable via environment variables:

| Variable | Values | Default | Effect |
|---|---|---|---|
| `NOVO_AUTH` | `local` \| `hosted` | `local` | `local` = no auth; `hosted` = API-key / JWT via a managed backend |
| `NOVO_METER` | `local` \| `hosted` | `local` | `local` = no credit accounting; `hosted` = credit-per-call metering |
| `NOVO_AUDIT` | `local` \| `hosted` | `local` | `local` = JSON-lines to file; `hosted` = certified audit service |
| `NOVO_AUDIT_PATH` | filesystem path | `~/.novo/audit.jsonl` | Where `FileAuditSink` writes |

Setting any of `NOVO_AUTH` / `NOVO_METER` / `NOVO_AUDIT` to `custom` loads implementations from a `spine_custom` module. Write your own against the three protocols in `orchestrator/src/novomcp/mcp/spine.py`, `AuthGate`, `UsageMeter`, `AuditSink`, and put the module on the import path. The interfaces are stable.

## Surfaces

Every surface is a thin backend-configurable client. Point it at a local engine (default) or a hosted one (with a key).

- **MCP connector**, usable from Claude, Gemini, Cursor, Zed, or any MCP-compatible client
- **REST API**, `POST /v1/tools/{name}` with a curated OpenAPI at `/v1/openapi.json`
- **Workbench** (desktop + web), visual funnel viewer, structure visualization, live tool execution
- **Chrome extension** and **Word add-in**, sideload-first, backend-configurable (dev-mode install docs in each surface repo)

## Architecture

```
                                           ┌──────────────────────┐
                                           │  Spine (pluggable)   │
                                           │  ┌──────────────┐    │
                                           │  │  AuthGate    │    │
   ┌────────────┐    ┌──────────────┐      │  ├──────────────┤    │
   │ Surfaces   │──▶│ Engine core  │──────▶│  │ UsageMeter   │    │
   │ CLI / MCP  │    │ (funnel +    │      │  ├──────────────┤    │
   │ REST / UI  │    │  tool exec)  │      │  │ AuditSink    │    │
   └────────────┘    └──────┬───────┘      │  └──────────────┘    │
                            │              └──────────────────────┘
                            ▼
                    ┌───────────────┐
                    │ Service       │  RDKit • GROMACS • AutoDock-GPU
                    │ wrappers      │  OpenFold3 (or Chai-1 / Boltz-2)
                    └───────────────┘  xTB • CREST • ANI-2x • MACE
```

The spine (auth / metering / audit) is a runtime boundary, the same code runs standalone or as part of a larger deployment depending on which implementations you wire in.

## Licensing

- **Top-level tree** (surfaces, wrappers, connectors, protocol docs), **Apache-2.0** (`LICENSE`)
- **Orchestration core** (`orchestrator/src/novomcp/mcp/`), **Business Source License 1.1** with a change date of 2029-07-12 to Apache-2.0 (`LICENSE.core`). Self-hosting, modification and production use are all permitted immediately; the one exception is offering the core to third parties as a hosted or embedded part of a paid product that competes with NovoMCP.
- **Pre-trained model weights** in companion repositories, each under its own license: ADMET (`addie-models`) **MIT**, solubility **Apache-2.0**, and pKa **CC-BY-NC-SA-4.0**. The pKa weights are opt-in and for non-commercial use only, because their main training set, the IUPAC Dissociation Constants, is NonCommercial. BDE uses the third-party `alfabet` package under its own license.

## Contributing

- **Issues + PRs welcome** on the public repo. See `.github/CONTRIBUTING.md` for the workflow.
- **Support**: best-effort. This is a reference-quality project with a source-available core; there is no support commitment.
- **Contribution attribution** goes in the `CHANGELOG` on each release.

## Reading further

- [`docs/engineering-stories/`](docs/engineering-stories/), postmortems + design notes on specific technical bets.

---

NovoMCP is made by [Ari Harrison](https://ariharrisonlab.github.io/) and contributors.
