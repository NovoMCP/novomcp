"""``novomcp doctor``: check a setup step by step and say how to fix what is wrong.

Standard library only, apart from the chemistry check, so it runs on a broken
install. It changes nothing and sends nothing off this machine. The output
holds no user names or full paths, so it can go into a public issue.
"""
import json
import os
import platform
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import List, NamedTuple, Optional, Tuple

from novomcp.version import __version__

ASPIRIN = "CC(=O)Oc1ccccc1C(=O)O"
OLDEST, NEWEST = (3, 10), (3, 13)
UVX = "uvx --python 3.12 novomcp"

# This machine only, so a proxy set for the web must not get in between.
_open = urllib.request.build_opener(urllib.request.ProxyHandler({})).open


class Check(NamedTuple):
    status: str  # "ok", "fix" or "note"
    text: str
    fix: Optional[str] = None


def check_python(version: Tuple[int, int] = sys.version_info[:2]) -> Check:
    name = f"Python {version[0]}.{version[1]}"
    if OLDEST <= version <= NEWEST:
        return Check("ok", name)
    return Check("fix", f"{name} is not supported", f"Use Python 3.10 to 3.13, or let uv fetch one: {UVX}")


def check_chemistry() -> Check:
    try:
        from rdkit import Chem

        if Chem.MolFromSmiles(ASPIRIN) is None:
            raise ValueError("RDKit could not read aspirin")
    except Exception as e:  # a broken binary package can raise almost anything
        return Check(
            "fix",
            f"The chemistry package (RDKit) does not load: {type(e).__name__}",
            f"Reinstall with: pip install --force-reinstall novomcp. Or run it apart: {UVX}",
        )
    return Check("ok", "The chemistry package (RDKit) loads")


def _get_json(url: str, body: Optional[dict] = None) -> dict:
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json", "Authorization": "Bearer x"},
    )
    with _open(request, timeout=20) as response:
        return json.load(response)


def check_engine(port: int) -> List[Check]:
    base = f"http://127.0.0.1:{port}"
    other = f"PORT={port + 1}"
    try:
        health = _get_json(f"{base}/health")
        if health.get("status") != "healthy" or "tools_total" not in health:
            raise ValueError
    except urllib.error.HTTPError:
        health = None
    except OSError:
        return [
            Check(
                "fix",
                f"No engine answers on port {port}",
                "Start it with novomcp, leave that window open, and run this check in a second one",
            )
        ]
    except (ValueError, AttributeError):
        health = None
    if health is None:
        return [Check("fix", f"Another program uses port {port}", f"Stop it, or start the engine on another port by setting {other}")]

    checks = [Check("ok", f"The engine {health.get('version', '')} answers on port {port}")]
    if health.get("version") != __version__:
        checks.append(Check("note", f"This command is version {__version__}. Restart the engine if you have just updated"))
    try:
        result = _get_json(f"{base}/mcp/tools/get_molecule_profile", {"arguments": {"smiles": ASPIRIN}})
        weight = result["result"]["properties"]["molecular_weight"]
        checks.append(Check("ok", f"A first result: aspirin has a molecular weight of {float(weight):.2f}"))
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            checks.append(Check("note", "The engine asks for a key, so this check could not profile a molecule"))
        else:
            checks.append(_no_result(f"HTTP {e.code}"))
    except (OSError, ValueError, KeyError, TypeError) as e:
        checks.append(_no_result(type(e).__name__))
    return checks


def _no_result(reason: str) -> Check:
    return Check("fix", f"The engine could not profile aspirin ({reason})", "The engine's own window shows the error. Send it with a setup report")


def assistant_settings() -> List[Tuple[str, Path]]:
    """Where the desktop assistants keep their MCP settings."""
    home = Path.home()
    if sys.platform == "darwin":
        claude = home / "Library/Application Support/Claude"
    elif os.name == "nt":
        claude = Path(os.getenv("APPDATA") or home / "AppData/Roaming") / "Claude"
    else:
        claude = home / ".config/Claude"
    return [("Claude Desktop", claude / "claude_desktop_config.json"), ("Cursor", home / ".cursor/mcp.json")]


def check_assistants() -> List[Check]:
    checks = []
    for name, path in assistant_settings():
        if not path.is_file():
            continue
        try:
            text = path.read_text(encoding="utf-8-sig")
            servers = (json.loads(text) if text.strip() else {}).get("mcpServers") or {}
            connected = any("novomcp" in key.lower() or "novomcp" in json.dumps(value).lower() for key, value in servers.items())
        except (OSError, ValueError, AttributeError):
            checks.append(Check("fix", f"{name} cannot read its settings file", f"Look for a missing comma or bracket in {path.name}"))
            continue
        if connected:
            checks.append(Check("ok", f"{name} has NovoMCP in its settings. Restart it if the tools do not show"))
        else:
            checks.append(Check("note", f"{name} is not connected yet: https://docs.novomcp.com/connecting-mcp-clients/"))
    return checks or [Check("note", "No Claude Desktop or Cursor settings found. Other assistants are not checked")]


def _port() -> int:
    try:
        return int(os.getenv("PORT") or 8018)
    except ValueError:
        return 8018


def run() -> int:
    """Print every check. Returns 1 when something needs fixing."""
    print(f"NovoMCP {__version__}, {platform.system()} {platform.release()} ({platform.machine()})\n")
    checks = [check_python(), check_chemistry(), *check_engine(_port()), *check_assistants()]
    for check in checks:
        print(f"  {check.status.upper():<5} {check.text}")
        if check.fix:
            print(f"        {check.fix}")
    problems = sum(check.status == "fix" for check in checks)
    print()
    if problems:
        print(f"{problems} thing{'s' if problems > 1 else ''} to fix. Still stuck? https://docs.novomcp.com/troubleshooting/")
    else:
        print("Everything works. Next, ask about a molecule of your own.")
    return 1 if problems else 0
