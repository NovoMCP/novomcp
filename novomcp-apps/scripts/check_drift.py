#!/usr/bin/env python3
"""Compare the apps server's tool surface with the engine's catalog.

MCP clients see only what server.ts declares. A tool whose description or
parameters drift from the engine's either describes behaviour the engine
doesn't have, or silently drops a parameter the engine would accept.

  python scripts/check_drift.py            fail on any drift that isn't recorded
  python scripts/check_drift.py --record   record today's drift as the baseline

The baseline in drift-baseline.json is what is already out of step, so CI can
fail on new drift while the backlog is worked through. Shrinking it is the point.
Each entry also pins the wording on both sides, so a tool already in the
baseline can't be rewritten freely and never flagged again.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SERVER = HERE.parent / "server.ts"
BASELINE = HERE / "drift-baseline.json"
ENGINE_SRC = HERE.parent.parent / "orchestrator" / "src"

# The server adds this to eligible tools at registration; the engine declares it
# per tool. It is never a drift worth reporting.
INJECTED = {"funnel_id"}

# A floor, not a count: the parser is wrong if it finds fewer than this.
MIN_TOOLS = 45

STRING = r'(?:"(?:[^"\\]|\\.)*"|`[^`]*`)'
TOOL = re.compile(
    r'(?:registerAppTool\(\s*server,\s*|server\.registerTool\(\s*)'
    r'"(?P<name>\w+)",\s*\{(?P<config>.*?)\n    \},',
    re.S,
)
DESCRIPTION = re.compile(r'description:\s*(' + STRING + r'(?:\s*\+\s*' + STRING + r')*)', re.S)
KEY = re.compile(r'([A-Za-z_]\w*)\s*:')


def schema_keys(config: str) -> list[str]:
    """Top-level parameter names of an inputSchema.

    Walks the braces rather than matching them, because a schema can nest
    objects, carry a .refine() and end the block it sits in.
    """
    start = config.find("inputSchema:")
    if start < 0:
        return []
    text = config[start + len("inputSchema:"):].lstrip()
    if text.startswith("z.object("):
        text = text[len("z.object("):].lstrip()
    if not text.startswith("{"):
        return []

    keys, depth, index, expect_key = [], 0, 0, False
    while index < len(text):
        char = text[index]
        if char == "/" and text[index + 1:index + 2] in ("/", "*"):
            # Skip a comment without losing our place: a parameter declared
            # after one is still a parameter. Treating the comment as a value
            # made event_type on get_funnel_audit read as missing when it isn't.
            if text[index + 1] == "/":
                index = text.find("\n", index)
            else:
                index = text.find("*/", index) + 1
            if index < 1:
                break
        elif char in "\"'`":  # skip a string literal whole
            quote, index = char, index + 1
            while index < len(text) and text[index] != quote:
                index += 2 if text[index] == "\\" else 1
        elif char in "{[(":
            depth += 1
            expect_key = depth == 1 and char == "{"
        elif char in "}])":
            depth -= 1
            if depth == 0:
                break
            expect_key = False
        elif char == "," and depth == 1:
            expect_key = True
        elif expect_key and not char.isspace():
            match = KEY.match(text, index)
            if match:
                keys.append(match.group(1))
                index = match.end() - 1
            expect_key = False
        index += 1
    return keys


def read_string(literal: str) -> str:
    """Join a concatenated TypeScript string literal into its text."""
    parts = re.findall(STRING, literal)
    text = "".join(p[1:-1] for p in parts)
    return " ".join(text.replace('\\"', '"').replace("\\n", " ").split())


def app_tools() -> dict[str, dict]:
    source = SERVER.read_text()
    tools = {}
    for match in TOOL.finditer(source):
        config = match.group("config")
        described = DESCRIPTION.search(config)
        tools[match.group("name")] = {
            "description": read_string(described.group(1)) if described else "",
            "params": sorted(set(schema_keys(config)) - INJECTED),
        }
    return tools


def engine_tools() -> dict[str, dict]:
    sys.path.insert(0, str(ENGINE_SRC))
    from novomcp.mcp.tools import MCP_TOOLS  # noqa: PLC0415

    return {
        name: {
            "description": " ".join((tool.get("description") or "").split()),
            "params": sorted(set((tool.get("inputSchema") or {}).get("properties", {})) - INJECTED),
        }
        for name, tool in MCP_TOOLS.items()
    }


def fingerprint(declared: dict, known: dict | None) -> str:
    """Short digest of both sides' wording, so a later edit can't pass unseen."""
    payload = json.dumps([declared, known], sort_keys=True).encode()
    return hashlib.sha256(payload).hexdigest()[:12]


def find_drift() -> dict[str, dict]:
    app, engine = app_tools(), engine_tools()
    # A parser that quietly stops matching would report everything as clean.
    if len(app) < MIN_TOOLS:
        sys.exit(
            f"only {len(app)} tool(s) parsed from server.ts, expected at least "
            f"{MIN_TOOLS} — the parser needs updating, not the baseline"
        )
    drift: dict[str, dict] = {}
    for name, declared in sorted(app.items()):
        known = engine.get(name)
        if known is None:
            drift[name] = {
                "problems": ["not in the engine's catalog"],
                "wording": fingerprint(declared, None),
            }
            continue
        problems = []
        if declared["description"] != known["description"]:
            problems.append("description")
        missing = [p for p in known["params"] if p not in declared["params"]]
        extra = [p for p in declared["params"] if p not in known["params"]]
        if missing:
            problems.append("missing parameters: " + ", ".join(missing))
        if extra:
            problems.append("parameters the engine doesn't declare: " + ", ".join(extra))
        if problems:
            drift[name] = {"problems": problems, "wording": fingerprint(declared, known)}
    return drift


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--record", action="store_true", help="write today's drift as the baseline")
    args = parser.parse_args()

    drift = find_drift()
    if args.record:
        BASELINE.write_text(json.dumps(drift, indent=2) + "\n")
        print(f"recorded {len(drift)} tools in {BASELINE.name}")
        return 0

    baseline = json.loads(BASELINE.read_text()) if BASELINE.exists() else {}
    new = {n: d for n, d in drift.items() if baseline.get(n) != d}
    fixed = sorted(set(baseline) - set(drift))

    for name in fixed:
        print(f"fixed: {name} now matches the engine")
    if fixed:
        print("\nRun: python scripts/check_drift.py --record\n")
    for name, found in new.items():
        was = baseline.get(name)
        problems = "; ".join(found["problems"])
        if was and was["problems"] == found["problems"]:
            print(f"{name}: {problems} — the wording on one side changed again")
        elif was:
            print(f"{name}: {problems}  (was: {'; '.join(was['problems'])})")
        else:
            print(f"{name}: {problems}")

    if new:
        print(
            f"\n{len(new)} tool(s) drifted from the engine. Match "
            "orchestrator/src/novomcp/mcp/tools.py, or record it deliberately."
        )
        return 1
    if fixed:
        return 1
    print(f"no new drift ({len(drift)} tool(s) in the baseline)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
