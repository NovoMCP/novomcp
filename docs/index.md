# NovoMCP

**The open computational chemistry engine for drug discovery and materials science.**

NovoMCP is an agent-callable engine that exposes molecular intelligence, cheminformatics, ADMET prediction, molecular docking, molecular dynamics, quantum-mechanical calculations, protein structure prediction, and a governed discovery funnel through the [Model Context Protocol](https://modelcontextprotocol.io) and a curated REST API.

One engine. Two domains. Four surfaces.

## Why NovoMCP?

Molecular intelligence is scattered — RDKit in one notebook, an ADMET model in another, a docking rig on a cluster, a compliance check in a spreadsheet, literature search in a browser tab. Wiring all of it into something an AI agent can actually *call* is the work nobody wants to redo per project. NovoMCP collapses it into one engine:

- **Agent-callable by default.** 69 tools over MCP JSON-RPC plus a curated REST API — the same catalog whether you drive it from Claude Desktop, Cursor, a script, or the discovery funnel.
- **Runs on your laptop, day one.** 19 tools work with no API keys and nothing to provision. (Six of the 19 default tools read public APIs — ChEMBL, ClinicalTrials.gov, bioRxiv and PubMed literature for search, and RCSB for `get_protein_structure` and for `audit_system` when it is given a PDB ID; the rest are fully offline.) The rest unlock as you deploy compute or bring data — nothing is gated behind a signup to get started.
- **An engine, not a wrapper.** Intent recognition, orchestration planning, semantic tool search, and a governed 11-stage discovery funnel are built in — not left as an exercise for the caller.
- **Pluggable where it counts.** Auth, metering, audit, and LLM provider each swap via env vars, so the same core runs unauthenticated on a laptop or metered-and-audited in production.

New here? [Boot it in 2 minutes](quickstart.md), then see [how it fits together](architecture.md).

## Get started

<div class="grid cards" markdown>

- __:material-download: Install locally__

    ---

    Boot the engine on your laptop in 2 minutes. No API keys, nothing to provision — it runs on your hardware.

    [Quickstart :octicons-arrow-right-24:](quickstart.md)

- __:material-api: API reference__

    ---

    Full REST API + OpenAPI 3.1 spec + JSON-RPC (MCP) surface.

    [API reference :octicons-arrow-right-24:](api-reference.md)

- __:material-server: Deploy compute services__

    ---

    Wire up ADMET, docking, MD, QM, structure prediction. CPU + GPU options.

    [Deploying services :octicons-arrow-right-24:](deploying-services/README.md)

- __:material-cloud: Deploy to the cloud__

    ---

    AWS, GCP, Azure guides. Three tiers each: single VM, managed K8s, serverless.

    [Deploying to the cloud :octicons-arrow-right-24:](deploying-to-cloud/README.md)

</div>

## What it does

- **19 tools work fully local** out of a 69-tool catalog. The rest unlock as you deploy compute services, provide your own data, or subscribe to hosted APIs. See [Tool availability](tool-availability.md) for the full map.
- **Full 69-tool catalog** spans cheminformatics (properties, similarity, filtering), ADMET prediction, docking, molecular dynamics, protein structure prediction, quantum-mechanical calculations, literature/patent search, regulatory compliance
- **REST API** with a curated OpenAPI 3.1 spec at `/v1/openapi.json`
- **MCP JSON-RPC** at `/mcp/` — usable from any MCP-compatible client (Claude Desktop, Cursor, Codex, Zed, Cline, and others)
- **Autonomous discovery funnel** — trigger with "Novo AG" or "agm" from any MCP client, returns an 11-stage protocol for the LLM to execute
- **Pluggable everything** — auth (`AuthGate`), metering (`UsageMeter`), audit (`AuditSink`), LLM providers (OpenAI, Anthropic, Ollama, Azure) all swap via env vars

## What lives elsewhere

By design, the following ship separately:

- **Curated 122M-molecule enriched corpus** — publishing to AWS Open Data / Kaggle / Zenodo as a downloadable dataset. Cached lookups happen through the molecule-index service when configured.

None of these are required for the engine to run.

## Licensing

- **Top-level tree** (surfaces, wrappers, connectors, protocol docs): **Apache-2.0** ([`LICENSE`](https://github.com/NovoMCP/novomcp/blob/main/LICENSE))
- **Orchestration core** (`orchestrator/src/novomcp/mcp/`): **Business Source License 1.1** with a change date of 2029-07-12 to Apache-2.0 ([`LICENSE.core`](https://github.com/NovoMCP/novomcp/blob/main/LICENSE.core)). Self-hosting, modification and production use are all permitted immediately; the one exception is offering the core to third parties as a hosted or embedded part of a paid product that competes with NovoMCP.
- **Pre-trained model weights** in companion repositories, each under its own license: ADMET (`addie-models`) **MIT**, solubility **Apache-2.0**, and pKa **CC-BY-NC-SA-4.0**. The pKa weights are opt-in and for non-commercial use only, because their main training set, the IUPAC Dissociation Constants, is NonCommercial. BDE uses the third-party `alfabet` package under its own license.

## Contributing

- **Issues + PRs welcome** on the public repo. See [`CONTRIBUTING.md`](https://github.com/NovoMCP/novomcp/blob/main/.github/CONTRIBUTING.md) for the workflow.
- **Discussions:** use GitHub Discussions for questions and design conversations.
- **Support:** best-effort. NovoMCP is a reference-quality project with a source-available core; there is no support commitment.

## Reading further

- [Engineering stories](engineering-stories/README.md) — postmortems and design notes on specific technical bets. Real writeups, not marketing.
- [Changelog](changelog.md) — version history.
- [GitHub repository](https://github.com/NovoMCP/novomcp) — source code, issue tracker, releases.
