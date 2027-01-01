"""What a new user sees when the engine starts, or cannot."""
import asyncio

import pytest
import uvicorn

from novomcp.startup import EngineServer, ready_message


def test_message_gives_the_address_and_one_thing_to_try():
    text = ready_message("127.0.0.1", 8018, 19, 69)
    assert "is ready" in text
    assert "http://localhost:8018/mcp/" in text
    assert "19 of 69" in text
    assert "get_molecule_profile" in text
    assert "every network" not in text


def test_message_warns_when_other_machines_can_connect():
    text = ready_message("0.0.0.0", 9000, 19, 69)
    assert "http://localhost:9000" in text
    assert "every network" in text


async def _app(scope, receive, send):
    """The smallest app that starts and stops cleanly."""
    while scope["type"] == "lifespan":
        kind = (await receive())["type"]
        await send({"type": f"{kind}.complete"})
        if kind == "lifespan.shutdown":
            return


def _server(port):
    config = uvicorn.Config(_app, host="127.0.0.1", port=port, log_level="critical")
    config.load()
    server = EngineServer(config)
    server.lifespan = config.lifespan_class(config)
    return server


def test_ready_only_once_the_port_is_open(capsys):
    async def run():
        first = _server(0)
        await first.startup()
        assert "is ready" in capsys.readouterr().out
        taken = first.servers[0].sockets[0].getsockname()[1]
        with pytest.raises(SystemExit):
            await _server(taken).startup()
        await first.shutdown()

    asyncio.run(run())
    shown = capsys.readouterr()
    assert "is ready" not in shown.out
    assert "could not open port" in shown.err
