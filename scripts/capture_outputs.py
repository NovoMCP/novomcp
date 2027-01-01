#!/usr/bin/env python3
"""Capture real request/response pairs for the Novo Station page copy.

Section 5.4 of the page brief says the response block must not be written by
hand. This runs the calls against a live stack and writes each request and its
verbatim response to disk, trimming only long arrays and marking every trim.

Usage
-----
    python3 scripts/capture_outputs.py --out captures/
    python3 scripts/capture_outputs.py --out captures/ --only ethanol_mace

Each capture becomes two files: <name>.request.sh and <name>.response.json,
plus MANIFEST.md recording what ran, when, and against which engine build.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

ENGINE = "http://localhost:8018"
API_KEY = os.environ.get("NOVOMCP_API_KEY", "local")
MAX_ARRAY = 6          # keep this many elements, then mark the trim
TRIM_MARK = "…"

# name -> (tool, arguments, what the copy claims about it)
CAPTURES: Dict[str, Dict[str, Any]] = {
    "ethanol_mace": {
        "tool": "optimize_geometry_nnp",
        "arguments": {"smiles": "CCO", "method": "mace"},
        "expect": "relaxed energy about -46.2 eV (page brief section 5.4)",
    },
    "ethanol_xtb": {
        "tool": "run_qm_calculation",
        "arguments": {"smiles": "CCO", "method": "gfn2"},
        "expect": "GFN2-xTB single point, CPU",
    },
}


def trim(obj: Any, depth: int = 0) -> Any:
    """Shorten long arrays, marking each trim. Numbers are never altered."""
    if isinstance(obj, list):
        if len(obj) > MAX_ARRAY:
            kept = [trim(x, depth + 1) for x in obj[:MAX_ARRAY]]
            return kept + [f"{TRIM_MARK} {len(obj) - MAX_ARRAY} more of {len(obj)}"]
        return [trim(x, depth + 1) for x in obj]
    if isinstance(obj, dict):
        return {k: trim(v, depth + 1) for k, v in obj.items()}
    return obj


def engine_build() -> Optional[str]:
    """Pin the capture to a build, so a number can be traced to an image."""
    if not shutil.which("docker"):
        return None
    try:
        out = subprocess.run(
            ["docker", "inspect", "--format",
             "{{if .RepoDigests}}{{index .RepoDigests 0}}{{else}}{{.Config.Image}}{{end}}",
             "novomcp-engine"],
            capture_output=True, text=True, timeout=30)
        return out.stdout.strip() or None if out.returncode == 0 else None
    except Exception:
        return None


def call(tool: str, arguments: dict) -> tuple[int, Any, float]:
    url = f"{ENGINE}/mcp/tools/{tool}"
    body = json.dumps({"arguments": arguments}).encode()
    req = urllib.request.Request(
        url, data=body, method="POST",
        headers={"Content-Type": "application/json", "X-API-Key": API_KEY},
    )
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            text = r.read().decode()
            elapsed = time.time() - t0
            try:
                return r.status, json.loads(text), elapsed
            except json.JSONDecodeError:
                return r.status, text, elapsed
    except urllib.error.HTTPError as e:
        elapsed = time.time() - t0
        try:
            return e.code, json.loads(e.read().decode()), elapsed
        except Exception:
            return e.code, None, elapsed
    except Exception as e:
        return 0, str(e), time.time() - t0


def request_script(tool: str, arguments: dict) -> str:
    """The curl the page shows — the same call that produced the response."""
    payload = json.dumps({"arguments": arguments}, separators=(", ", ": "))
    return (
        f"curl -s -X POST {ENGINE}/mcp/tools/{tool} \\\n"
        f"  -H 'X-API-Key: local' -H 'Content-Type: application/json' \\\n"
        f"  -d '{payload}'\n"
    )


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True, help="Directory to write captures into")
    ap.add_argument("--only", action="append", help="Capture only these names")
    args = ap.parse_args()

    names = args.only or list(CAPTURES)
    unknown = [n for n in names if n not in CAPTURES]
    if unknown:
        print(f"unknown capture(s): {', '.join(unknown)}", file=sys.stderr)
        print(f"available: {', '.join(CAPTURES)}", file=sys.stderr)
        return 2

    os.makedirs(args.out, exist_ok=True)
    build = engine_build()
    print(f"engine build: {build or 'unknown (docker unavailable)'}\n")

    rows: List[str] = []
    failures = 0
    for name in names:
        spec = CAPTURES[name]
        print(f"{name}: {spec['tool']} …", end=" ", flush=True)
        status, body, elapsed = call(spec["tool"], spec["arguments"])

        if status != 200:
            print(f"FAILED ({status})")
            print(f"    {str(body)[:300]}")
            failures += 1
            rows.append(f"| `{name}` | `{spec['tool']}` | **failed: {status}** | — |")
            continue

        req_path = os.path.join(args.out, f"{name}.request.sh")
        res_path = os.path.join(args.out, f"{name}.response.json")
        with open(req_path, "w") as fh:
            fh.write(request_script(spec["tool"], spec["arguments"]))
        with open(res_path, "w") as fh:
            json.dump(trim(body), fh, indent=2)
            fh.write("\n")

        print(f"ok ({elapsed:.1f}s)")
        print(f"    expected: {spec['expect']}")
        print(f"    wrote {req_path} and {res_path}")
        rows.append(f"| `{name}` | `{spec['tool']}` | ok, {elapsed:.1f}s | `{name}.response.json` |")

    manifest = os.path.join(args.out, "MANIFEST.md")
    with open(manifest, "w") as fh:
        fh.write("# Captured outputs\n\n")
        fh.write(f"- Captured: {datetime.now(timezone.utc).isoformat(timespec='seconds')}\n")
        fh.write(f"- Engine build: `{build or 'unknown'}`\n")
        fh.write(f"- Arrays longer than {MAX_ARRAY} elements are trimmed and marked `{TRIM_MARK}`. "
                 f"No number is altered.\n\n")
        fh.write("| Capture | Tool | Result | Response file |\n| :---- | :---- | :---- | :---- |\n")
        fh.write("\n".join(rows) + "\n")
    print(f"\nwrote {manifest}")

    if failures:
        print(f"{failures} capture(s) failed — nothing written for those")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
