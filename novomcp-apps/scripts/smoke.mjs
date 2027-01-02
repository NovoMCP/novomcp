/**
 * Starts the built server against a running engine and uses it as an MCP client would.
 *
 *   NOVOMCP_ENGINE_URL=http://localhost:8018 node scripts/smoke.mjs
 *
 * In each mode: lists the tools, and loads every screen they point to. In core
 * mode it also profiles aspirin, which needs no other service.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const MAIN = path.resolve(import.meta.dirname, "../dist/main.js");
const ENGINE = process.env.NOVOMCP_ENGINE_URL ?? "http://localhost:8018";

async function check(mode, port) {
  const server = spawn(process.execPath, [MAIN], {
    env: { ...process.env, NOVOMCP_ENGINE_URL: ENGINE, NOVO_SERVER_MODE: mode, PORT: String(port) },
  });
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
      const result = await client.callTool({
        name: "get_molecule_profile",
        arguments: { smiles: "CC(=O)Oc1ccccc1C(=O)O" },
      });
      assert(!result.isError, `get_molecule_profile failed: ${result.content?.[0]?.text}`);
      const properties = JSON.stringify(result.structuredContent.properties);
      assert(properties.includes("180.16"), `unexpected properties for aspirin: ${properties}`);
    }
    console.log(`${mode}: ${tools.length} tools, ${screens.size} screens`);
  } catch (error) {
    console.error(`${mode} failed. Server log:\n${log.slice(-3000)}`);
    throw error;
  } finally {
    await client.close().catch(() => {});
    server.kill();
  }
}

await Promise.all([check("core", 3902), check("compute", 3903)]);
