/**
 * Starts the built server against a running engine and uses it as an MCP client would.
 *
 *   NOVOMCP_ENGINE_URL=http://localhost:8018 node scripts/smoke.mjs
 *
 * In each mode: lists the tools, and loads every screen they point to. In core
 * mode it also profiles aspirin, which needs no other service. Then it does the
 * same over stdio, where stdout may hold nothing but protocol messages.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { createInterface } from "node:readline";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const MAIN = path.resolve(import.meta.dirname, "../dist/main.js");
const ENGINE = process.env.NOVOMCP_ENGINE_URL ?? "http://localhost:8018";

const PROFILE_ASPIRIN = {
  name: "get_molecule_profile",
  arguments: { smiles: "CC(=O)Oc1ccccc1C(=O)O" },
};

function assertAspirin(result) {
  assert(!result.isError, `get_molecule_profile failed: ${result.content?.[0]?.text}`);
  const properties = JSON.stringify(result.structuredContent.properties);
  assert(properties.includes("180.16"), `unexpected properties for aspirin: ${properties}`);
}

async function checkStdio() {
  const server = spawn(process.execPath, [MAIN, "--stdio"], {
    env: { ...process.env, NOVOMCP_ENGINE_URL: ENGINE, NOVO_SERVER_MODE: "core" },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const send = (message) => server.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const timer = setTimeout(() => server.kill(), 30_000);
  try {
    send({
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1.0.0" } },
    });
    for await (const line of createInterface({ input: server.stdout })) {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        assert.fail(`stdout had a line that isn't a protocol message: ${line}`);
      }
      assert.equal(message.jsonrpc, "2.0", `not a protocol message: ${line}`);
      if (message.id === 1) {
        send({ method: "notifications/initialized" });
        send({ id: 2, method: "tools/call", params: PROFILE_ASPIRIN });
      } else if (message.id === 2) {
        assertAspirin(message.result);
        console.log("stdio: clean output, aspirin profiled");
        return;
      }
    }
    assert.fail("the stdio server stopped before it answered");
  } finally {
    clearTimeout(timer);
    server.kill();
  }
}

async function check(mode, port) {
  const server = spawn(process.execPath, [MAIN], {
    env: { ...process.env, NOVOMCP_ENGINE_URL: ENGINE, NOVO_SERVER_MODE: mode, PORT: String(port) },
  });
  const exited = once(server, "exit");
  let log = "";
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  const client = new Client({ name: "smoke", version: "1.0.0" });
  try {
    for (let i = 0; ; i++) {
      const up = await fetch(`http://localhost:${port}/health`).then((r) => r.ok, () => false);
      if (up) break;
      assert(i < 60 && server.exitCode === null, "the server didn't start");
      await new Promise((r) => setTimeout(r, 250));
    }
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://localhost:${port}/mcp`), {
        requestInit: { headers: { Authorization: "Bearer local" } },
      }),
    );

    const { tools } = await client.listTools();
    assert(tools.length > 0, "no tools listed");
    const screens = new Set(tools.map((t) => t._meta?.ui?.resourceUri).filter(Boolean));
    for (const uri of screens) {
      const { contents } = await client.readResource({ uri });
      assert(contents[0].text.includes('id="root"'), `${uri} isn't a built screen`);
    }

    if (mode === "core") {
      assertAspirin(await client.callTool(PROFILE_ASPIRIN));
    }
    console.log(`${mode}: ${tools.length} tools, ${screens.size} screens`);
  } catch (error) {
    console.error(`${mode} failed. Server log:\n${log.slice(-3000)}`);
    throw error;
  } finally {
    await client.close().catch(() => {});
    server.kill();
    await exited;
  }
}

// Let every check finish, so that each one stops the server it started.
const results = await Promise.allSettled([check("core", 3902), check("compute", 3903), checkStdio()]);
for (const { reason } of results.filter((r) => r.status === "rejected")) {
  console.error(reason);
  process.exitCode = 1;
}
