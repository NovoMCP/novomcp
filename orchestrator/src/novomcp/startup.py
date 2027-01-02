"""What ``novomcp`` prints once it really is up: the addresses and one thing to try.

The message comes after the server has opened its port. Application startup
ends before that, so a message from there would say "ready" even when the port
turns out to be taken.
"""
import sys
from typing import List

import uvicorn

from novomcp.version import __version__

CLIENT_GUIDE = "https://docs.novomcp.com/connecting-mcp-clients/"
# One line with double quotes only, so it pastes into a Mac, Linux or Windows
# command prompt alike.
ASPIRIN = (
    'curl -s {base}/mcp/tools/get_molecule_profile -H "Authorization: Bearer x" '
    '-H "Content-Type: application/json" '
    '-d "{{\\"arguments\\": {{\\"smiles\\": \\"CC(=O)Oc1ccccc1C(=O)O\\"}}}}"'
)


def ready_message(host: str, port: int, available: int, total: int) -> str:
    """The text shown when the engine accepts connections."""
    everywhere = host in ("0.0.0.0", "::", "")
    shown = "localhost" if everywhere or host in ("127.0.0.1", "::1") else host
    base = f"http://{f'[{shown}]' if ':' in shown else shown}:{port}"
    lines: List[str] = [
        "",
        f"NovoMCP {__version__} is ready.",
        "",
        f"  Engine             {base}",
        f"  For AI assistants  {base}/mcp/",
        f"  Tools              {available} of {total} work now; the others need a service",
    ]
    if everywhere:
        lines.append("  Reachable from     every network this machine is on, with no password in local mode")
    lines += [
        "",
        "Try it: profile aspirin from a second terminal.",
        "",
        "  " + ASPIRIN.format(base=base),
        "",
        f"Connect an assistant: {CLIENT_GUIDE}",
        "Press Ctrl+C to stop.",
        "",
    ]
    return "\n".join(lines)


class EngineServer(uvicorn.Server):
    """A uvicorn server that says so when it is ready."""

    async def startup(self, sockets=None) -> None:
        try:
            await super().startup(sockets=sockets)
        except SystemExit:
            # uvicorn has just logged the reason and gives up. Say what to do.
            port = self.config.port
            print(
                f"\nNovoMCP could not open port {port}. If it is already running in another window,\n"
                f"use that one. Otherwise pick another port by setting PORT, for example PORT={port + 1}.\n",
                file=sys.stderr,
                flush=True,
            )
            raise
        if self.should_exit:
            return
        from novomcp.mcp.tools import MCP_TOOLS, is_tool_locally_available

        available = sum(is_tool_locally_available(name) for name in MCP_TOOLS)
        print(ready_message(self.config.host, self.config.port, available, len(MCP_TOOLS)), flush=True)


def serve(app, host: str, port: int, log_level: str) -> None:
    """Run the engine until it is stopped. Exits like ``uvicorn.run`` does."""
    server = EngineServer(uvicorn.Config(app, host=host, port=port, log_level=log_level))
    try:
        server.run()
    except KeyboardInterrupt:
        pass
    if not server.started:
        sys.exit(3)
