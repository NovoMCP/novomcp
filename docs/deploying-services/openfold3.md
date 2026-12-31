# openfold3

Protein structure prediction. **This service is a thin proxy to NVIDIA's hosted
OpenFold3.** It carries no model weights and needs no GPU: it forwards your
request to `health.api.nvidia.com`, tracks the job in Redis, and hands the
result back on the engine's wire format.

That is worth stating plainly, because the slot's name invites the other
assumption. If you want structure prediction running entirely on your own
hardware, this is not the page for it — see [Swapping
providers](#swapping-providers) below.

## Pre-reqs

- An **NVIDIA API key** with access to `biology/openfold/openfold3`, from
  [build.nvidia.com](https://build.nvidia.com/) — note the prediction endpoint
  itself lives on `health.api.nvidia.com`
- **Redis**, for job state and progress updates
- No GPU, no CUDA, no weights download. The image is a FastAPI app on
  `python:3.11-slim`

## Deploy

```bash
docker run -d \
  --name novomcp-openfold3 \
  -p 8027:8024 \
  -e NVIDIA_API_KEY=<your-nvidia-key> \
  -e API_KEY=<choose-a-key> \
  -e REDIS_URL=redis://host.docker.internal:6379 \
  --restart unless-stopped \
  ghcr.io/novomcp/openfold3:latest
```

Source: [`NovoMCP/openfold3`](https://github.com/NovoMCP/openfold3), Apache-2.0.
Three things must be set — `NVIDIA_API_KEY` for the upstream call, `API_KEY` for
the key the engine will send, and `REDIS_URL` for job state. `API_KEY` has no
default and the service exits without one, so a container that starts is a
container whose authentication is configured.

Or put your own server behind the same contract: the engine only cares about the
endpoints in [Wire format](#wire-format).

## Wire into the engine

```bash
export OPENFOLD3_URL=http://localhost:8027
export OPENFOLD3_API_KEY=<the same key>   # sent as the X-API-Key header
```

Both are needed. The engine proxies `/openfold3/{path}` through to that URL,
drops whatever `x-api-key` the caller sent, and injects `OPENFOLD3_API_KEY` in
its place — so this value has to match the service's own `API_KEY`. Set the URL
and forget the key and the service answers 401, which surfaces as a failed
prediction rather than a wiring error.

**On ports.** The service listens on **8024** by default, which is also
`gromacs-md`'s documented port. Container ports don't collide, but host ports
do, so publish this one somewhere free — `-p 8027:8024` — and point
`OPENFOLD3_URL` at the host port you chose. 8021, 8023 and 8027–8029 are
unclaimed by the other services.

## Verify

```bash
curl -s http://localhost:8027/health
# {"status":"healthy","service":"openfold3","port":8024,
#  "redis":"connected","timestamp":"..."}
```

`redis` reports `disconnected` when job state is unavailable. The service still
answers, but predictions cannot be tracked.

## Wire format

Three endpoints, all authenticated with an `X-API-Key` header:

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/predict` | Submit; returns `job_id` and `status` |
| `GET` | `/status/{job_id}` | Poll progress |
| `GET` | `/result/{job_id}` | Fetch the finished structure |
| `GET` | `/health` | Unauthenticated liveness |

`POST /predict` takes a list of molecules and an output format:

```json
{
  "molecules": [
    {"type": "protein", "id": "A", "sequence": "MKTAYIAKQRQISFVKSHFSRQ"},
    {"type": "ligand",  "id": "B", "smiles": "CC(=O)Oc1ccccc1C(=O)O"}
  ],
  "output_format": "pdb"
}
```

A molecule carries `sequence`, `smiles` or `ccd_code` depending on its `type`,
and an optional `msa`. `output_format` is `pdb` or `cif`. Results are cached in
Redis for an hour.

Anything that implements those four endpoints can fill this slot.

### Two behaviours worth knowing

**Predictions through the engine are single-sequence.** NVIDIA requires MSA data
for a protein sequence, so when a request arrives without one the service
synthesises a self-MSA — the query sequence alone, as a one-row alignment. The
`predict_structure` tool exposes no `msa` field, so every prediction made
through the engine takes that path. MSA depth is one of the larger factors in
structure-prediction accuracy, and single-sequence results are weaker wherever
coevolution carries the signal. Call `/predict` directly with an `msa` to avoid
it, or supply one through a slot implementation of your own.

**Chain IDs are rewritten to fit the output format.** `pdb` allows a single
character, so a longer `id` is truncated to its first character and upper-cased;
`cif` allows up to four. Non-alphanumeric characters are dropped and an empty
result becomes `A`. Two molecules whose ids differ only after the first
character therefore land on the same chain in `pdb` output — give them distinct
leading characters, or ask for `cif`.

## Tools that light up

- `predict_structure`, from sequence to PDB
- `get_structure_result`, retrieve completed predictions

Both degrade honestly without the service: `get_protein_structure` still
resolves PDB IDs and known protein names from RCSB with no service at all, and
`OPENFOLD3_URL` only adds the de-novo fallback for a sequence with no
experimental structure.

## Swapping providers

The proxy exists because NVIDIA hosts OpenFold3 and we use it. Nothing stops
you running the model yourself behind the same four endpoints:

- **OpenFold3** — [`aqlaboratory/openfold-3`](https://github.com/aqlaboratory/openfold-3),
  Apache-2.0, code and parameters, academic and commercial use. Note the hyphen
  in the repository name.
- **Chai-1** — [`chaidiscovery/chai-lab`](https://github.com/chaidiscovery/chai-lab),
  Apache-2.0 for code and weights, commercial use included.
- **Boltz-2** — [`jwohlwend/boltz`](https://github.com/jwohlwend/boltz), MIT.

None of these speak the wire format above out of the box; you adapt them to it,
or adapt this slot to them. The engine side changes nothing either way.

A GPU matters only on this path. Full-length proteins want ≥40 GB (A100, H100);
short sequences run on an L40S or A10G.

## Env vars

| Var | Default | Purpose |
|---|---|---|
| `NVIDIA_API_KEY` | — | NVIDIA credential. `OPENFOLD_API_KEY` is read first if set |
| `API_KEY` | a fixed fallback | The key the engine must send, as `X-API-Key`; match it with `OPENFOLD3_API_KEY`. **Set this.** The code falls back to a hard-coded value, so a deployment that leaves it unset is effectively unauthenticated |
| `REDIS_URL` | `redis://localhost:6379` | Job state and progress |
| `PORT` | `8024` | HTTP listen port |

## Cost

Predictions are billed by NVIDIA against your API key, not by compute you run.
The proxy allows 15 minutes per request and asks NVIDIA to poll internally for
up to 300 seconds before returning, so a long prediction completes in one call
rather than many.
