"""The ``novomcp`` command: start the engine, or check a setup.

Uses only the standard library until the engine starts, so ``novomcp doctor``
still answers when an install is broken.
"""
import argparse
import sys
from typing import List, Optional

from novomcp.version import __version__


def main(argv: Optional[List[str]] = None) -> None:
    parser = argparse.ArgumentParser(
        prog="novomcp",
        description="NovoMCP, the open computational chemistry engine. Without a command, it starts the engine.",
        epilog="Settings are environment variables, such as PORT. See https://docs.novomcp.com/quickstart/",
    )
    parser.add_argument("--version", action="version", version=f"novomcp {__version__}")
    commands = parser.add_subparsers(dest="command", metavar="command")
    commands.add_parser("doctor", help="check this setup and say how to fix what is wrong")
    args = parser.parse_args(argv)

    if args.command == "doctor":
        from novomcp.doctor import run

        sys.exit(run())

    print(f"Starting NovoMCP {__version__}. This takes a few seconds, and longer the first time.", flush=True)
    from novomcp.main_https import main as start

    start()
