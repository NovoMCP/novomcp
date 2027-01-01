# Troubleshooting

Common install/boot issues and their fixes. If your issue isn't here, [open an issue](https://github.com/NovoMCP/novomcp/issues) — good bug reports become new entries on this page.

Start with the setup check. With the engine running in one window, run this in a second one:

```bash
novomcp doctor
```

If you started the engine with `uvx`, use `uvx --python 3.12 novomcp doctor`. It tests Python, the chemistry package, the engine, a first result and the settings of Claude Desktop and Cursor, and names a fix for whatever fails. It changes nothing. Versions up to 2.1.0 don't have it.

## Install

### psycopg2 install fails on macOS

**Symptoms:** `pip install -r requirements.txt` fails with a compile error mentioning `libpq-fe.h` or `Error: pg_config executable not found`.

**Cause:** `psycopg2-binary` needs Postgres client headers to compile from source when the pre-built wheel isn't available for your Python + macOS combination.

**Fix:**

```bash
brew install postgresql@16
pip install psycopg2-binary
```

If the pre-built wheel exists, `pip` picks it up and the Homebrew install isn't strictly needed. On fresh venvs where the wheel is missing, the compile-from-source path needs the headers.

**Not blocking a boot:** the engine runs fine without `psycopg2-binary` when `NOVOMCP_DB_HOST` is unset (which is the OSS default). Only wire it in when you're ready to load the omics data pack.

### Python 3.9 install fails

**Symptoms:** `pip install -r requirements.txt` fails, or `python main_https.py` exits immediately with a Python-version error.

**Cause:** NovoMCP requires Python 3.10+. Python 3.9 hit end-of-life October 2025 and several transitive dependencies (`python-multipart>=0.0.30` for CVE-2024-53981, current starlette + fastapi) require 3.10+.

**Fix:** install a supported Python version.

```bash
# macOS (Homebrew)
brew install python@3.11

# Linux (apt)
sudo apt install python3.11 python3.11-venv

# Then recreate the venv
rm -rf .venv
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python main_https.py
```

### Python 3.13 or 3.14 install fails

**Symptoms:** the install stops while building `numpy` or `pydantic-core`, or says it finds no matching `rdkit`.

**Cause:** version 2.1.0 and earlier need a C compiler on Python 3.13, because the `numpy` they ask for has no ready-made build for it. On 3.14, several packages have none yet.

**Fix:** update to the newest version, which supports 3.13, or run the engine on 3.12. `uv` fetches that Python for you and leaves your own alone:

```bash
uvx --python 3.12 novomcp
```

## Boot

### Engine boots but tools/list returns fewer tools than expected

**Symptoms:** You expected the full 69-tool catalog, but `tools/list` shows only 19 (or some small number).

**Cause:** This is by design. Tools whose service or data dependencies aren't wired locally are hidden from `tools/list` — no "unavailable" errors on tools you can't run. See [tool availability](tool-availability.md) for the full map of what unlocks what.

**Fix:** either configure the service (see [deploying services](deploying-services/README.md)) or turn on debug mode to see everything:

```bash
export NOVOMCP_SHOW_HIDDEN_TOOLS=1
python main_https.py
```

In debug mode, unwired tools are visible but calls to them return structured "service unavailable" errors.

### `NOVOMCP_DB_HOST` is set but omics tools still don't appear

**Symptoms:** You set `NOVOMCP_DB_HOST` but `target_discovery` / `validate_target` / `stratify_patients` don't show up in `tools/list`.

**Cause:** the engine reads env at boot. Set the variable, then restart the engine (Ctrl+C, then `python main_https.py`). MCP clients also cache the tool list — reconnect the MCP connection to see the new tools.

**Fix:**

```bash
# Set the env var
export NOVOMCP_DB_HOST=postgresql://novomcp:password@localhost:5432/novomcp

# Restart the engine
python main_https.py

# In your MCP client (Claude Desktop / Cursor / etc.), reconnect the NovoMCP
# connection — the client caches tools/list until reconnect.
```

## External APIs

### `search_biorxiv` / `search_chembl` / `audit_system` return "connection error"

**Symptoms:** These three tools sometimes fail with transient connection errors even when other tools work fine.

**Cause:** these tools hit external public APIs (`api.biorxiv.org`, `www.ebi.ac.uk/chembl`, `data.rcsb.org`) directly. When those services rate-limit, hit maintenance, or your network drops packets to them, the tool fails. No config change on your side helps — retry in a minute.

**Fix:** retry. If it keeps failing on your network specifically, check whether your firewall / VPN is blocking these hosts.

### PDB fetch times out when a compute service runs on AWS/EC2

**Symptoms:** `run_molecular_dynamics`, `generate_dynamics`, or `dock_molecules` fail with a PDB-fetch timeout when the gromacs-md or autodock-gpu service is deployed on an AWS EC2 instance, even though the same service works from a laptop and general internet is reachable from the instance.

**Cause:** RCSB (`files.rcsb.org`) blocks or rate-limits the AWS IP range, so a fetch-by-PDB-ID times out from EC2 while other hosts stay reachable. This is upstream of the engine, in the compute service's structure fetch.

**Fix:** provide the structure directly instead of by ID. `dock_molecules` accepts `protein_pdb_content`, so pass the PDB text and skip the fetch. For MD, pre-seed the structure from a mirror that does not block AWS, such as PDBe (`https://www.ebi.ac.uk/pdbe/entry-files/download/pdb<id>.ent`), and point the service at the cached file. Deploying the service outside AWS also avoids the block.

## Updates

### The boot-time update check spams the log

**Symptoms:** every boot logs about a newer version being available.

**Cause:** the check caches the result for 30 days but if you never update, it keeps reporting the same "newer version available" line.

**Fix:** either update the engine (see [updating](updating.md)) or disable the check:

```bash
export NOVOMCP_NO_UPDATE_CHECK=1
```

### Update check fails behind a corporate firewall

**Symptoms:** boot log shows nothing about updates and `get_platform_info(info_type='update')` returns `update_check_enabled: true` but no `latest_version` field.

**Cause:** the check makes one HTTPS GET to `api.github.com`. Corporate firewalls sometimes block GitHub API traffic even when they allow GitHub HTTPS.

**Fix:** either allow `api.github.com` outbound, or disable the check:

```bash
export NOVOMCP_NO_UPDATE_CHECK=1
```
