# NovoMCP

**The open computational chemistry engine for drug discovery and materials science.** It gives AI assistants and scripts one place to profile molecules, search ChEMBL, ClinicalTrials.gov, bioRxiv and PubMed, and, as you connect services, predict ADMET, dock, and run simulations.

It runs on your own computer and needs no account or API key to start.

## Start it

With [uv](https://docs.astral.sh/uv/), which also fetches a suitable Python for you:

```bash
uvx --python 3.12 novomcp
```

Or with pip, in an environment of your own (Python 3.12 is a safe choice):

```bash
pip install novomcp
novomcp
```

The first start downloads the chemistry packages, so give it a few minutes. The engine then listens on `http://localhost:8018`, for your computer only.

## Get a first result

In a second terminal, profile aspirin:

```bash
curl -s http://localhost:8018/mcp/tools/get_molecule_profile -H "Authorization: Bearer x" -H "Content-Type: application/json" -d "{\"arguments\": {\"smiles\": \"CC(=O)Oc1ccccc1C(=O)O\"}}"
```

You get molecular weight, logP, TPSA, QED, Lipinski and structural alerts, computed on your machine. Swap in the SMILES of your own molecule next. `admet` stays empty until you connect the ADMET service.

## Connect an assistant

Claude Desktop, Cursor, Codex, Zed and other MCP clients connect to `http://localhost:8018/mcp/`. The [client guide](https://docs.novomcp.com/connecting-mcp-clients/) has the exact settings for each.

If you only want the quick chemistry and search tools inside an assistant, [novomcp-lite](https://pypi.org/project/novomcp-lite/) is smaller and needs no running engine.

## Read on

- [Quickstart](https://docs.novomcp.com/quickstart/), including Docker and the web dashboard
- [Which tools work without setup](https://docs.novomcp.com/tool-availability/)
- [Troubleshooting](https://docs.novomcp.com/troubleshooting/)
- [Source code and issues](https://github.com/NovoMCP/novomcp)

## License

Apache-2.0, except the orchestration core in `novomcp/mcp/`, which is under the Business Source License 1.1 until it becomes Apache-2.0 on 2029-07-12. You may use it in production today. The one exception is offering the core to others as a hosted or embedded part of a paid product that competes with NovoMCP. The full texts ship with the package.
