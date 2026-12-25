"""The release facts MCP clients see must match the engine being released."""
import re
from pathlib import Path

from novomcp.mcp.tools import MCP_RESOURCE_DATA, MCP_TOOLS
from novomcp.version import __version__

CHANGELOG = Path(__file__).resolve().parents[4] / "CHANGELOG.md"


def test_changelog_resource_leads_with_this_version():
    data = MCP_RESOURCE_DATA["changelog"]
    assert data["current_version"] == __version__
    assert data["recent_changes"][0]["version"] == __version__
    assert data["total_tools"] == len(MCP_TOOLS)


def test_resource_versions_and_dates_match_the_changelog():
    released = dict(re.findall(r"^## \[(\d+\.\d+\.\d+)\] - (\S+)", CHANGELOG.read_text(encoding="utf-8"), re.M))
    assert next(iter(released)) == __version__
    for entry in MCP_RESOURCE_DATA["changelog"]["recent_changes"]:
        assert released[entry["version"]] == entry["date"]
