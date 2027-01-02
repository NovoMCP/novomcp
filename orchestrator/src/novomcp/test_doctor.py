"""``novomcp doctor`` has to answer on a broken setup, and name the fix."""
import json
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from novomcp import cli, doctor


@pytest.fixture
def serve():
    """Starts a local server that gives one fixed answer, and returns its port."""
    running = []

    def start(status, body):
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(status)
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                # Closing with the body unread can reset the connection.
                self.rfile.read(int(self.headers.get("Content-Length", 0)))
                self.do_GET()

            def log_message(self, *args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        running.append(server)
        return server.server_port

    yield start
    for server in running:
        server.shutdown()
        server.server_close()


@pytest.mark.parametrize("version,status", [((3, 9), "fix"), ((3, 10), "ok"), ((3, 13), "ok"), ((3, 14), "fix")])
def test_python(version, status):
    assert doctor.check_python(version).status == status


def test_engine_answers_and_gives_a_result(serve):
    from novomcp.version import __version__

    answer = {
        "status": "healthy", "version": __version__, "tools_total": 69,
        "result": {"properties": {"molecular_weight": 180.16}},
    }
    checks = doctor.check_engine(serve(200, json.dumps(answer).encode()))
    assert [c.status for c in checks] == ["ok", "ok"]
    assert "180.16" in checks[1].text


def test_engine_not_running(serve):
    server = HTTPServer(("127.0.0.1", 0), BaseHTTPRequestHandler)
    port = server.server_port
    server.server_close()
    (check,) = doctor.check_engine(port)
    assert check.status == "fix" and "Start it" in check.fix


@pytest.mark.parametrize("status,body", [(404, b"no"), (200, b"<html>"), (200, b"[]"), (200, b'{"status": "ok"}')])
def test_another_program_on_the_port(serve, status, body):
    (check,) = doctor.check_engine(serve(status, body))
    assert check.status == "fix" and "Another program" in check.text


@pytest.mark.parametrize(
    "text,status",
    [
        ('{"mcpServers": {"novomcp": {"command": "npx"}}}', "ok"),
        ('{"mcpServers": {"chem": {"args": ["--from", "novomcp-lite[mcp]"]}}}', "ok"),
        ('{"mcpServers": {"other": {}}}', "note"),
        ("", "note"),
        ('{"mcpServers": {', "fix"),
    ],
)
def test_assistant_settings(monkeypatch, tmp_path, text, status):
    path = tmp_path / "settings.json"
    path.write_text(text)
    monkeypatch.setattr(doctor, "assistant_settings", lambda: [("Claude Desktop", path)])
    (check,) = doctor.check_assistants()
    assert check.status == status
    assert str(tmp_path) not in check.text + (check.fix or "")


def test_doctor_needs_none_of_the_engine_packages():
    """-S hides every installed package, as on an install that failed halfway."""
    code = "import sys; sys.path.insert(0, sys.argv[1]); from novomcp.cli import main; main(['doctor'])"
    source = str(doctor.Path(doctor.__file__).parents[1])
    done = subprocess.run([sys.executable, "-S", "-c", code, source], capture_output=True, text=True, timeout=60)
    assert done.returncode == 1, done.stderr
    assert "does not load" in done.stdout


def test_version(capsys):
    with pytest.raises(SystemExit) as stop:
        cli.main(["--version"])
    assert stop.value.code == 0
    assert capsys.readouterr().out.startswith("novomcp ")
