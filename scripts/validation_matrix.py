#!/usr/bin/env python3
"""Validate a NovoMCP compute deployment on one machine, and record what ran.

Produces one row of the hardware support matrix: per service, whether it is up,
whether a known-answer call succeeds, whether it actually used the GPU, and the
image digest that produced that result.

Why the GPU checks look paranoid
--------------------------------
Service health flags cannot be trusted for this:

  * autodock-gpu's /health returns a hard-coded ``"gpu": True``. It is a literal
    in the response dict, not a detection, so a CPU-only or broken-CUDA
    container reports GPU-capable.
  * gromacs-md's check_gpu_available() runs ``nvidia-smi`` and returns whether
    the exit code was zero. That proves the driver is visible in the container.
    It does not prove the GROMACS binary was built for this card.
  * novomcp-nnp's ALCHEMI engine "falls back to ASE when unavailable" — a
    documented, silent downgrade to CPU that still returns a valid answer.
  * gromacs-md's run_subprocess reruns a failed GPU mdrun on the CPU and the job
    still completes successfully. On GB10 the GPU nonbonded kernel intermittently
    corrupts forces on larger protein systems, so this path is not hypothetical —
    and a CPU stage is ~30 min against ~10 s on the GPU for a 60k-atom system, so
    a "successful" job can be a silent 180x slowdown.

So GPU is asserted from behaviour, not from a flag: the service is asked to do
the GPU thing, and the answer has to say it did.

Three rules follow, and they are the point of this script:

  1. A service that fell back to CPU is a FAILURE, not a pass with a note.
  2. An unconfirmed GPU path is also a failure. "Could not tell" must never be
     recorded as working, because the support matrix is read as if it were.
  3. Every result carries the image digest that produced it.

Run gromacs-md validation with MDRUN_CPU_FALLBACK=0 so a GPU failure fails the
job instead of quietly finishing on the CPU. This script refuses to score that
service if the container does not have it set.

Usage
-----
    python3 scripts/validation_matrix.py --label "DGX Spark GB10" --md-repeats 3
    python3 scripts/validation_matrix.py --label "RTX PRO 6000" --json out.json

The MD check submits a real protein system and repeats it, because the GB10
fault is intermittent: one clean run proves very little.

Needs: the stack running, and docker on PATH for digests and in-container
nvidia-smi. Read-only — it starts nothing and changes nothing.
"""
from __future__ import annotations

import argparse
import json
import platform
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

TIMEOUT = 180
ETHANOL = "CCO"

# name -> (port, container name as compose creates it, whether GPU is claimed)
SERVICES = [
    ("engine",             8018, "novomcp-engine",       False),
    ("chem-props",         8003, "novomcp-chem-props",   False),
    ("novomcp-qm",         8031, "novomcp-qm",           False),
    ("addie-models",       8025, "novomcp-addie-models", False),
    ("novomcp-properties", 8030, "novomcp-properties",   False),
    ("novomcp-nnp",        8032, "novomcp-nnp",          True),
    ("gromacs-md",         8024, "novomcp-gromacs-md",   True),
    ("autodock-gpu",       8022, "novomcp-autodock-gpu", True),
]


def http(method: str, url: str, payload: Optional[dict] = None,
         timeout: int = TIMEOUT) -> tuple[int, Any]:
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url, data=data, method=method,
        headers={"Content-Type": "application/json", "X-API-Key": "local"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read().decode()
            try:
                return r.status, json.loads(body)
            except json.JSONDecodeError:
                return r.status, body
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode())
        except Exception:
            return e.code, None
    except Exception as e:
        return 0, str(e)


def docker(*args: str) -> Optional[str]:
    if not shutil.which("docker"):
        return None
    try:
        out = subprocess.run(["docker", *args], capture_output=True, text=True, timeout=60)
        return out.stdout.strip() if out.returncode == 0 else None
    except Exception:
        return None


def image_identity(container: str) -> Dict[str, Optional[str]]:
    """The image reference and its digest, so a result is pinned to a build.

    RepoDigests is empty for a locally built image that was never pushed; the
    image ID is recorded either way so the row is never digest-less.
    """
    ref = docker("inspect", "--format", "{{.Config.Image}}", container)
    dig = docker("inspect", "--format", "{{if .RepoDigests}}{{index .RepoDigests 0}}{{end}}", container)
    iid = docker("inspect", "--format", "{{.Image}}", container)
    return {"image": ref, "digest": dig or None, "image_id": iid}


def gpu_in_container(container: str) -> Dict[str, Optional[str]]:
    """What the container itself can see of the GPU."""
    q = docker("exec", container, "nvidia-smi",
               "--query-gpu=name,driver_version,memory.total", "--format=csv,noheader")
    if not q:
        return {"visible": False, "name": None, "driver": None, "memory": None}
    parts = [p.strip() for p in q.split(",")]
    return {
        "visible": True,
        "name": parts[0] if len(parts) > 0 else None,
        "driver": parts[1] if len(parts) > 1 else None,
        "memory": parts[2] if len(parts) > 2 else None,
    }


def openapi_paths(port: int) -> List[str]:
    code, body = http("GET", f"http://localhost:{port}/openapi.json", timeout=20)
    if code == 200 and isinstance(body, dict):
        return sorted(body.get("paths", {}).keys())
    return []


class Result:
    def __init__(self, name: str, claims_gpu: bool = False) -> None:
        self.name = name
        self.claims_gpu = claims_gpu
        self.up: Optional[bool] = None
        self.functional: Optional[bool] = None
        self.gpu: Optional[bool] = None   # None = not established
        self.warnings: List[str] = []
        self.detail: List[str] = []
        self.image: Dict[str, Optional[str]] = {}
        self.device: Dict[str, Optional[str]] = {}
        self.seconds: Optional[float] = None

    @property
    def verdict(self) -> str:
        if not self.up:
            return "DOWN"
        if self.functional is False:
            return "FAIL"
        if self.gpu is False:
            return "CPU-FALLBACK"
        if self.claims_gpu and self.gpu is None:
            # Rule 2: not established is not the same as fine.
            return "UNCONFIRMED"
        if self.functional is None:
            return "UNCONFIRMED"
        return "PASS-WITH-WARNINGS" if self.warnings else "PASS"

    @property
    def failed(self) -> bool:
        return self.verdict in ("DOWN", "FAIL", "CPU-FALLBACK", "UNCONFIRMED")

    def as_dict(self) -> dict:
        return {
            "service": self.name, "verdict": self.verdict, "up": self.up,
            "functional": self.functional, "gpu": self.gpu,
            "claims_gpu": self.claims_gpu, "warnings": self.warnings,
            "seconds": self.seconds, "image": self.image,
            "device": self.device, "detail": self.detail,
        }


def check_nnp(r: Result, port: int) -> None:
    """Ask for the GPU engine by name; the answer has to say it used it."""
    t0 = time.time()
    code, body = http("POST", f"http://localhost:{port}/api/compute-energy",
                      {"smiles": ETHANOL, "model": "mace", "engine": "alchemi"})
    r.seconds = round(time.time() - t0, 2)
    if code != 200 or not isinstance(body, dict):
        r.functional = False
        r.detail.append(f"compute-energy returned {code}: {str(body)[:160]}")
        return
    r.functional = True
    used = body.get("engine_used")
    r.detail.append(f"engine_used={used!r}")
    if used is None:
        r.gpu = False
        r.detail.append("no engine_used in the response — cannot confirm the GPU path ran")
    elif str(used).lower() != "alchemi":
        r.gpu = False
        r.detail.append("ALCHEMI was requested and ASE answered: this is the documented CPU fallback")
    else:
        r.gpu = True
    energy = body.get("energy", body.get("energy_ev"))
    if energy is not None:
        r.detail.append(f"energy={energy}")


def container_env(container: str, key: str) -> Optional[str]:
    """Read one environment variable as the running container actually has it."""
    out = docker("inspect", "--format",
                 "{{range .Config.Env}}{{println .}}{{end}}", container)
    if not out:
        return None
    for line in out.splitlines():
        if line.startswith(f"{key}="):
            return line.split("=", 1)[1]
    return None


def compute_capability(container: str) -> Optional[str]:
    """The card's compute capability as sm_XXX, e.g. 12.0 -> sm_120."""
    cap = docker("exec", container, "nvidia-smi",
                 "--query-gpu=compute_cap", "--format=csv,noheader")
    if not cap:
        return None
    cap = cap.strip().splitlines()[0].strip()
    try:
        major, minor = cap.split(".")
        return f"sm_{int(major)}{int(minor)}"
    except Exception:
        return None


def check_autodock(r: Result, container: str) -> None:
    """Ask the binary which architectures it contains.

    Better than any log line and needs no docking run: the CUDA devel base ships
    cuobjdump, so the shipped binary can be asked directly. AutoDock-GPU built
    with no TARGETS embeds `code=sm_XX` for the architectures nvcc listed at
    build time and no PTX, so a card newer than the build's CUDA cannot be
    served by JIT either — if this card's sm is absent, it cannot run here.
    """
    cap = compute_capability(container)
    r.detail.append(f"compute capability: {cap or 'unreadable'}")

    elf = docker("exec", container, "cuobjdump", "--list-elf",
                 "/usr/local/bin/autodock_gpu")
    if elf is None:
        r.gpu = None
        r.detail.append(
            "cuobjdump unavailable in the container — cannot read the binary's "
            "architectures; not scored as working"
        )
        return

    archs = sorted(set(re.findall(r"sm_(\d+)", elf)), key=int)
    r.detail.append(f"binary contains: {', '.join('sm_' + a for a in archs) or 'no sm_ entries found'}")
    has_ptx = bool(re.search(r"\.ptx|compute_\d+", elf))
    r.detail.append(f"PTX present: {has_ptx}")

    if not archs:
        r.gpu = None
        r.detail.append("no architectures read from the binary; not scored as working")
        return
    if cap is None:
        r.gpu = None
        r.detail.append("card's compute capability unreadable, so no comparison is possible")
        return

    want = cap.replace("sm_", "")
    if want in archs:
        r.gpu = True
        r.detail.append(f"{cap} is in the binary")
    elif has_ptx:
        r.gpu = None
        r.warnings.append(
            f"{cap} is absent but PTX is present — JIT may cover it. Confirm with a real docking run."
        )
        r.detail.append("absent, but PTX could JIT; unconfirmed rather than failed")
    else:
        r.gpu = False
        r.detail.append(
            f"{cap} is absent and there is no PTX to compile from: this binary cannot run on this card"
        )


GPU_LOG_HINTS = re.compile(
    r"(using \d+ gpu|gpu detected|compatible gpus|cuda device|using cuda|offload.*gpu|opencl device)",
    re.I,
)
CPU_LOG_HINTS = re.compile(
    r"(no compatible gpus|falling back to cpu|cpu rerun|gpu stage failed|no gpu|running on cpu)",
    re.I,
)


# gromacs-md records each GPU mdrun failure in the job result under
# "mdrun_retries", one entry per stage, with an "outcome" naming what happened.
MD_OUTCOMES = {
    "rerun_on_cpu": "fell back to the CPU",
    "failed": "failed on the GPU with no fallback",
    "recovered_on_gpu_retry": "recovered after a GPU retry",
}


def check_gromacs(r: Result, port: int, container: str, pdb_id: str,
                  repeats: int, poll_seconds: int) -> None:
    """Submit a real protein system, repeatedly, and read what mdrun did.

    The GB10 nonbonded fault is intermittent and shows up on larger systems, so
    one clean run is weak evidence. Each repeat is scored from the job result's
    mdrun_retries, not from whether the job said "completed" — a CPU rerun also
    completes.
    """
    fallback = container_env(container, "MDRUN_CPU_FALLBACK")
    r.detail.append(f"MDRUN_CPU_FALLBACK={fallback if fallback is not None else 'unset (defaults to on)'}")
    if fallback != "0":
        r.gpu = None
        r.detail.append(
            "refusing to score: with the CPU fallback enabled a GPU failure still "
            "completes the job. Restart this service with MDRUN_CPU_FALLBACK=0 and re-run."
        )
        return

    outcomes: Dict[str, int] = {}
    clean = 0
    for i in range(1, repeats + 1):
        code, body = http("POST", f"http://localhost:{port}/simulate",
                          {"pdb_id": pdb_id, "compound_id": f"validate-{i}"})
        if code not in (200, 202) or not isinstance(body, dict) or not body.get("job_id"):
            r.functional = False
            r.detail.append(f"repeat {i}: submit returned {code}: {str(body)[:160]}")
            return
        job_id = body["job_id"]
        print(f"      repeat {i}/{repeats}: {job_id} …", end=" ", flush=True)

        state = None
        waited = 0
        while waited < poll_seconds:
            time.sleep(10)
            waited += 10
            sc, sb = http("GET", f"http://localhost:{port}/status/{job_id}", timeout=30)
            state = (sb or {}).get("status") if isinstance(sb, dict) else None
            if state in ("completed", "failed", "cancelled", "error"):
                break
        if state not in ("completed", "failed", "error"):
            print(f"timed out in {state!r}")
            r.functional = False
            r.detail.append(f"repeat {i}: still {state!r} after {poll_seconds}s")
            return

        rc, rb = http("GET", f"http://localhost:{port}/results/{job_id}", timeout=60)
        retries = (rb or {}).get("mdrun_retries") if isinstance(rb, dict) else None
        if state in ("failed", "error"):
            print("job failed")
            r.functional = False
            r.detail.append(f"repeat {i}: job {state}; mdrun_retries={retries}")
            return

        r.functional = True
        if not retries:
            clean += 1
            print("clean on the GPU")
            continue
        for entry in retries:
            outcome = entry.get("outcome", "unknown")
            outcomes[outcome] = outcomes.get(outcome, 0) + 1
            print(f"{outcome}", end=" ")
        print()

    r.detail.append(f"{clean}/{repeats} repeats clean on the GPU")
    for outcome, n in sorted(outcomes.items()):
        r.detail.append(f"{outcome} x{n} — {MD_OUTCOMES.get(outcome, 'unrecognised outcome')}")

    if outcomes.get("rerun_on_cpu"):
        r.gpu = False
        r.detail.append("a stage ran on the CPU: this is the fallback, not a GPU result")
    elif outcomes.get("failed"):
        r.functional = False
        r.detail.append("a stage failed on the GPU with the fallback disabled")
    elif outcomes.get("recovered_on_gpu_retry"):
        r.gpu = True
        n = outcomes["recovered_on_gpu_retry"]
        r.warnings.append(
            f"recovered_on_gpu_retry x{n} across {repeats} repeats — the GPU run "
            f"failed and succeeded on retry. The result is a GPU result, but the "
            f"intermittent fault is present on this machine."
        )
    elif any(o not in MD_OUTCOMES for o in outcomes):
        r.gpu = None
        r.detail.append(f"unrecognised outcome(s): {sorted(set(outcomes) - set(MD_OUTCOMES))}")
    else:
        r.gpu = True


def check_by_logs(r: Result, container: str) -> None:
    """For services whose API does not report a device: read their own logs.

    Deliberately conservative — an absent GPU line is not proof of CPU, so it is
    reported as unconfirmed rather than scored as a pass.
    """
    logs = docker("logs", "--tail", "400", container) or ""
    if CPU_LOG_HINTS.search(logs):
        r.gpu = False
        hit = CPU_LOG_HINTS.search(logs)
        r.detail.append(f"log says CPU: {hit.group(0)!r}" if hit else "log indicates CPU")
    elif GPU_LOG_HINTS.search(logs):
        r.gpu = True
        hit = GPU_LOG_HINTS.search(logs)
        r.detail.append(f"log says GPU: {hit.group(0)!r}" if hit else "log indicates GPU")
    else:
        r.gpu = None
        r.detail.append(
            "no device line in the last 400 log lines — run a real job and re-check; "
            "not scored either way"
        )


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--label", required=True, help='Machine name, e.g. "DGX Spark GB10"')
    ap.add_argument("--json", help="Write the full result here")
    ap.add_argument("--host", default="localhost")
    ap.add_argument("--md-pdb", default="6LU7",
                    help="Protein for the MD check. Default 6LU7 (SARS-CoV-2 main "
                         "protease, ~60k atoms solvated) — the class of system the "
                         "GB10 fault appears on. Confirm this choice before a paid run.")
    ap.add_argument("--md-repeats", type=int, default=3,
                    help="How many times to run it. The fault is intermittent; "
                         "one clean run proves little. Default 3.")
    ap.add_argument("--md-timeout", type=int, default=3600,
                    help="Seconds to wait per MD job. Default 3600.")
    ap.add_argument("--skip-md", action="store_true",
                    help="Skip the MD check. It is the slowest and the most expensive.")
    args = ap.parse_args()

    print(f"NovoMCP hardware validation · {args.label}")
    print(f"{platform.system()} {platform.release()} · {platform.machine()}")
    host_smi = None
    if shutil.which("nvidia-smi"):
        host_smi = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,driver_version", "--format=csv,noheader"],
            capture_output=True, text=True).stdout.strip()
        print(f"host GPU: {host_smi}")
    else:
        print("host GPU: nvidia-smi not on PATH")
    print()

    results: List[Result] = []
    for name, port, container, claims_gpu in SERVICES:
        r = Result(name, claims_gpu=claims_gpu)
        code, body = http("GET", f"http://{args.host}:{port}/health", timeout=20)
        r.up = code in (200, 503)
        if code == 503:
            r.detail.append("health returned 503 (service up, not ready)")
        if not r.up:
            r.detail.append(f"health unreachable on :{port} ({body})")
            results.append(r)
            print(f"  {name:20s} {r.verdict}")
            continue

        r.image = image_identity(container)
        if claims_gpu:
            r.device = gpu_in_container(container)
            if not r.device.get("visible"):
                r.detail.append("nvidia-smi not usable inside the container")

        if name == "novomcp-nnp":
            check_nnp(r, port)
        elif name == "autodock-gpu":
            # Ask the binary which architectures it holds. No docking run needed.
            r.functional = True
            check_autodock(r, container)
        elif name == "gromacs-md":
            if args.skip_md:
                r.detail.append("MD check skipped by --skip-md")
                check_by_logs(r, container)
            else:
                check_gromacs(r, port, container, args.md_pdb,
                              args.md_repeats, args.md_timeout)
        elif claims_gpu:
            paths = openapi_paths(port)
            r.detail.append(f"endpoints: {', '.join(paths[:8]) if paths else 'openapi.json unavailable'}")
            check_by_logs(r, container)
        else:
            r.functional = True  # CPU service: reachable health is the check here

        results.append(r)
        extra = ""
        if r.device.get("name"):
            extra = f"  [{r.device['name']}]"
        print(f"  {name:20s} {r.verdict}{extra}")
        for d in r.detail:
            print(f"      - {d}")

    out = {
        "label": args.label,
        "captured_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "host": {"system": platform.system(), "release": platform.release(),
                 "machine": platform.machine(), "nvidia_smi": host_smi},
        "services": [r.as_dict() for r in results],
    }

    print("\n| Service | Verdict | Image digest |")
    print("| :---- | :---- | :---- |")
    for r in results:
        dig = r.image.get("digest") or r.image.get("image_id") or "—"
        if dig and dig != "—":
            dig = dig.split("@")[-1][:19] + "…"
        print(f"| `{r.name}` | {r.verdict} | `{dig}` |")

    failed = [r.name for r in results if r.failed]
    warned = [r for r in results if r.warnings]
    print()
    for r in warned:
        for w in r.warnings:
            print(f"WARNING · {r.name}: {w}")
    if failed:
        print(f"\nFAILED: {', '.join(failed)}")
        print("An UNCONFIRMED verdict counts as a failure: the support matrix is")
        print("read as if it were a pass, so 'could not tell' is not recorded as working.")
    else:
        print("\nevery service up, every GPU path confirmed, none fell back to CPU")

    if args.json:
        with open(args.json, "w") as fh:
            json.dump(out, fh, indent=2)
        print(f"\nwrote {args.json}")

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
