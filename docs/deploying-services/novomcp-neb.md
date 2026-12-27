# novomcp-neb

Transition-state search via climbing-image nudged elastic band (CI-NEB). Uses tblite (GFN2-xTB) as the driving Hamiltonian with ASE's NEB implementation.

## Pre-reqs

- Docker
- CPU with 4+ cores; GPU optional
- ~4 GB RAM per active NEB job
- 20–60 minutes per transition-state search

## Deploy

```bash
docker run -d \
  --name novomcp-neb \
  -p 8033:8032 \
  --restart unless-stopped \
  ghcr.io/novomcp/novomcp-neb:latest

The image listens on **8032**, the same default as
[novomcp-nnp](./novomcp-nnp.md). The `-p 8033:8032` above publishes it on a
free host port so the two can run side by side; if you aren't running the NNP
service, `-p 8032:8032` is fine. Either way, wire the engine to the host port
you published.
```

## Wire into the engine

```bash
export NOVOMCP_NEB_URL=http://localhost:8033
```

## Verify

```bash
curl -s http://localhost:8033/health
# {"status":"healthy","tblite_version":"0.4.0","ase_version":"3.22.1"}
```

## Tools that light up

- `find_transition_state`, reactant → transition state → product path with barrier height and imaginary frequency

## Env vars

| Var | Default | Purpose |
|---|---|---|
| `PORT` | `8032` | HTTP listen port (inside the container) |
| `NEB_API_KEY` | (unset) | Set it to require an `X-Api-Key` header; unset serves every caller |
| `REDIS_URL` | (unset) | Job-status store, so `get_job_status` can read a running search |
| `SCRATCH_DIR` | (unset) | Working directory for a running job |
| `XTB_BIN` | (bundled) | Path to the xTB binary, if you replace the bundled one |

Image count and the iteration cap are per-request arguments, not env vars.

## Notes

- Requires optimized reactant + product geometries as input. Pair with `novomcp-nnp::optimize_geometry_nnp` upstream for the endpoints.
- Not intended for enzymatic or metal-catalyzed reactions where GFN2-xTB underperforms; those cases need DFT (out of scope here).
- Reports barrier heights in kcal/mol and imaginary frequency in cm⁻¹.
