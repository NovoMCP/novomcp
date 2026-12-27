# Optional data services

Most NovoMCP tools run standalone — RDKit properties, ChEMBL search, OpenTargets queries, ADMET predictions (once `addie-models` is wired), docking, MD, etc.

A handful of tools need **your own data**, loaded into services you host. This page walks through what's optional, what data is needed, and how to wire it. Nothing here blocks the engine from booting.

## What's optional

### Omics database — target discovery + patient stratification

Tools that need it: `target_discovery`, `validate_target`, `stratify_patients`.

Two ways to provide the omics data — a **local SQLite pack** (easiest, no server) or **your own Postgres**. Either works; the engine picks the pack automatically when it's present.

#### Option A — the SQLite data pack (no database server)

Download a pack from the [omics-pack-v1 release](https://github.com/NovoMCP/novomcp/releases/tag/omics-pack-v1) and install it — the engine routes `omics.*` reads to it automatically, and the tools light up with no `NOVOMCP_DB_HOST` set:

```bash
# download (omics-core = target discovery; omics-pgx = + patient stratification):
curl -LO https://github.com/NovoMCP/novomcp/releases/download/omics-pack-v1/omics-core.sqlite.gz
curl -LO https://github.com/NovoMCP/novomcp/releases/download/omics-pack-v1/omics-pgx.sqlite.gz   # optional

# install:
python scripts/omics-pack/install_omics_pack.py omics-core.sqlite.gz                      # target discovery
python scripts/omics-pack/install_omics_pack.py omics-core.sqlite.gz omics-pgx.sqlite.gz  # + patient stratification
```

Packs merge into `~/.novo/omics/omics.db` (override with `NOVOMCP_OMICS_DB`). They ship as **two license-distinct downloads**:

| Pack | Tables | Powers | License |
|---|---|---|---|
| **omics-core** | `omics_targets` (~108K), `omics_perturbation`\*, `omics_resistance` (~135K) | `target_discovery`, `validate_target` | CC-BY-4.0 |
| **omics-pgx** | `omics_pgx` (~56) | `stratify_patients` (PGx layer) | CC-BY-SA-4.0 + ODbL — opt-in |

\* Permissive sources only (TCGA / GTEx / Expression Atlas CC0 / SRA); NonCommercial sources (e.g. DisGeNET) are excluded at export time. Full per-source attribution is in each pack's `NOTICE` file. `omics-pgx` is a separate opt-in pack because PharmGKB (CC-BY-SA) and gnomAD (ODbL) impose ShareAlike terms that must not mix into the Apache-2.0 engine or the permissive core.

Maintainers build the packs from a Postgres holding the `omics` schema — see `scripts/omics-pack/`.

#### Option B — your own Postgres

Any Postgres works — AWS Aurora, RDS, a Docker container. Load the `omics` schema, then point the engine at it:

```bash
export NOVOMCP_DB_HOST=your-postgres-host.example.com
export NOVOMCP_DB_PORT=5432
export NOVOMCP_DB_NAME=novomcp
export NOVOMCP_DB_USER=novomcp
export DB_PASSWORD=your-password    # or NOVOMCP_DB_SECRET_ID for AWS Secrets Manager
```

Legacy aliases (kept for backwards compat with earlier deploys): `AURORA_HOST`, `AURORA_PORT`, `AURORA_DB`, `AURORA_USER`, `AURORA_SECRET_ID`.

---

If **neither** a pack nor a Postgres is configured, `target_discovery` / `validate_target` / `stratify_patients` are hidden from `tools/list` (and return a clean "not configured" error if invoked), naming exactly what's missing.

The data is public reference data (Open Targets, UniProt, Reactome, ClinVar, PharmGKB, CPIC, gnomAD) compiled into the schema; it's distributed as the downloadable packs above, not bundled in the engine repo.

### Funnel-persistence backend — cross-run memory

Tools that need it: `save_funnel_stage`, `save_funnel_context`, `save_funnel_memory`, `search_prior_runs`, `list_funnels`, `get_funnel_audit`, `get_pipeline_audit`.

These persist audit + discovery-funnel state to a backing service so future runs can retrieve them via semantic search (`search_prior_runs`).

**Not required for the engine itself** — every tool call already lands in a local file audit sink at `~/.novo/audit.jsonl` (via `FileAuditSink`). The funnel-persistence tools are additive: they enable cross-run learning where "last month's kinase run" can be retrieved by search when you start a new one.

Two ways to wire it:

**A — Point at an HTTP audit/usage-ledger service** (like our hosted `managed backend`):

```bash
export FUNNEL_BACKEND_URL=http://your-backend.example.com
```

**B — Implement a custom `AuditSink`** via the pluggable spine:

```bash
export NOVO_AUDIT=custom
# and provide a spine_custom module implementing AuditSink
```

See [`orchestrator/src/novomcp/mcp/spine.py`](https://github.com/NovoMCP/novomcp/blob/main/orchestrator/src/novomcp/mcp/spine.py) for the interfaces.

Without either, the tools return clean `requires a funnel-persistence backend` errors. Raw tool calls still audit to `~/.novo/audit.jsonl`.

### Compliance service (generic hook)

The tool that consults it: `check_compliance`.

`check_compliance` is a **generic, unbranded hook**. The engine bundles no ruleset of its own — it simply forwards the molecule and context to whatever service you wire and returns that service's response. Bring your own compliance backend (regulatory screening, an internal policy service, an observability sink — anything that speaks the protocol).

Without a compliance service configured:
- Basic path (RDKit properties + structural alerts via RDKit FilterCatalog) still works
- `check_compliance` is hidden from `tools/list` and returns a structured 503 if called directly

To wire NovoMCP's compliance service (closed source, on the paid API; each check is billed to the account that owns the key):
```bash
export NOVOMCP_COMPLIANCE_URL=https://api.novomcp.com/v1/compliance
export NOVOMCP_COMPLIANCE_API_KEY=nmcp_...
```

Or your own service:
```bash
export NOVOMCP_COMPLIANCE_URL=http://localhost:8004  # or wherever your service runs
```

The engine posts `{"smiles", "context"}` to `$NOVOMCP_COMPLIANCE_URL/api/check` with the key in `X-API-Key`; the dashboard shows the service as connected when `$NOVOMCP_COMPLIANCE_URL/health` answers.

### Molecule index (similarity + filter)

Tools that consult it: `search_similar`, `filter_molecules`.

The engine treats molecule indexing as a **capability**, not a specific vendor. Any service that indexes molecules and returns similarity/filter results is valid. Options:

1. **Reference index server** — [`NovoMCP/similarity-index`](https://github.com/NovoMCP/similarity-index): FPSim2 exact-Tanimoto search over the open corpus, free and self-hosted. Build an index from the public corpus and serve it in one Docker command:
   ```bash
   docker run -p 8080:8080 -v "$PWD/corpus:/data" ghcr.io/novomcp/similarity-index serve --index /data/index
   ```
   Measured latency is threshold-dependent (sub-second at typical thresholds ≥0.7; looser thresholds grow with corpus size). See the repo's README to build the index.
2. **Your own service** — any implementation of the index protocol (`POST /api/search/similar`, `POST /api/search/filter`).

Note: the **tree-guided retrieval** tools (`explore_chemical_space`, `drill_into_cluster`, `vector_search`, `compare_candidates`) rely on an approximate vector index + cluster summaries, which the exact-Tanimoto reference server does not provide — they stay hidden unless you wire a backend that implements them.

Without any molecule index configured, the index-backed tools are hidden from `tools/list`. The RDKit-in-process path still handles user-supplied SMILES (`calculate_properties`, `get_molecule_profile` basic path, `batch_profile`, `screen_library`).

To wire (any backend):
```bash
export NOVOMCP_MOLECULE_INDEX_URL=http://localhost:8080
```

### Literature + patent search — Pinecone

Tool that needs it: `search_patents`. It is hidden from `tools/list` until `PINECONE_API_KEY` is set.

`search_literature` works without it: it searches PubMed through NCBI's public API, with no key. With a Pinecone key set, it searches your curated index first. `search_biorxiv` and `search_clinical_trials` also use public APIs and need no key.

Bring your own Pinecone indexes. Papers go in the `uploads`, `pubmed`, and `preprints` namespaces of the literature index, and patents in its `patents` namespace. Queries are embedded with Cohere or Azure OpenAI, so build the index with the same embedding model.

To wire, with Cohere embeddings:
```bash
export PINECONE_API_KEY=your-key
export PINECONE_LITERATURE_INDEX=your-literature-index
export PINECONE_PATTERNS_INDEX=your-patterns-index   # opened together with the literature index
export EMBEDDING_PROVIDER=cohere
export COHERE_API_KEY=your-cohere-key
```

For Azure OpenAI (`text-embedding-3-large`), leave `EMBEDDING_PROVIDER` unset and set `AZURE_OPENAI_API_KEY` and `AZURE_OPENAI_ENDPOINT` instead.

Optional: `NCBI_API_KEY` raises PubMed's rate limit from 3 to 10 requests per second.

### Data warehouses — Snowflake, Databricks

Tools that need it: `push_to_destination`, `pull_from_source`. Also **Send to warehouse** on the dashboard's Activity page.

Add the connection on the dashboard's **Connections** page (Data connectors), then **Test** it. The engine reads it from `~/.novo/connectors.json` (the dashboard and engine share this folder in both compose files), so there's nothing to export.

- **Snowflake:** account, database, and optionally warehouse, schema (default `PUBLIC`) and role; a username and password.
- **Databricks:** server hostname, HTTP path, and optionally catalog (default `main`) and schema (default `default`); a personal access token.

What it does:

- **Push** writes rows to `table`, `schema.table` or `database.schema.table`, creating the table from the rows if it doesn't exist. Each row also gets `_exported_by`, `_export_id` and `_exported_at`. Ask your MCP client to "send these results to Snowflake", or to export a run's audit trail by its run id. Exports are recorded in the local audit log.
- **Pull** reads a table (up to 10,000 rows), with filters but no raw SQL. `execute_pipeline` runs `predict_admet`, `check_compliance`, `optimize_molecule` or `calculate_properties` over each row's SMILES and can push the enriched rows to another table.
- **Activity → Send to warehouse** writes the filtered calls (`novomcp_activity`) or one run's timeline (`novomcp_run_audit`).

Table and column names are checked against a strict pattern and every value is bound as a parameter. Nothing is metered by NovoMCP; Snowflake and Databricks bill their own usage on your account. Verified against live Snowflake and Databricks accounts (export, preview, and a pull pipeline that pushes enriched rows back).

## What's not optional

The following are self-contained in the engine and require no external services beyond what's listed in `requirements.txt`:

- `calculate_properties`, `get_molecule_info` — RDKit descriptors
- `get_molecule_profile` (basic path), `batch_profile`, `screen_library` — the same RDKit path over one molecule or a list
- `get_protein_structure` — RCSB PDB lookup by PDB ID or known protein name
- `search_chembl` — public ChEMBL REST API
- `search_clinical_trials` — public ClinicalTrials.gov API
- `run_novo_ag` — returns the discovery-funnel prompt template
- Every read-side funnel tool (they work locally with the file audit sink)

## What requires GPU compute

Separately from data: some tools need GPU-backed compute services (docking, MD, protein structure). See [Deploying services](deploying-services/README.md).

## Fully local mode

If you set nothing beyond what `pip install -r requirements.txt` provides, the engine boots and returns clean "service unavailable" errors for anything requiring external data or compute. Every tool that CAN work locally does — no crashes, no cryptic errors. Add services incrementally as you need them.
