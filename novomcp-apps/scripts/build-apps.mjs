/**
 * Builds each screen in src/entries into one self-contained file in dist/apps.
 *
 *   node scripts/build-apps.mjs              every screen
 *   node scripts/build-apps.mjs jobs         only the ones named
 *   node scripts/build-apps.mjs --html-only  write html/ and stop (for watch and the inspector)
 */
import fs from "node:fs/promises";
import path from "node:path";

import react from "@vitejs/plugin-react";
import { build } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const ROOT = path.resolve(import.meta.dirname, "..");
const AT_ONCE = 4;

const args = process.argv.slice(2);
const htmlOnly = args.includes("--html-only");
const named = args.filter((a) => !a.startsWith("--"));

const entries = (await fs.readdir(path.join(ROOT, "src/entries")))
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => f.slice(0, -".tsx".length));
const unknown = named.filter((n) => !entries.includes(n));
if (unknown.length) {
  console.error(`No such screen: ${unknown.join(", ")}`);
  process.exit(1);
}

const page = (name) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <title>NovoMCP ${name.replaceAll("-", " ")}</title>
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/src/entries/${name}.tsx"></script>
</body>
</html>
`;

await fs.mkdir(path.join(ROOT, "html"), { recursive: true });
for (const name of entries) await fs.writeFile(path.join(ROOT, `html/${name}.html`), page(name));
if (htmlOnly) process.exit(0);

// The inspector is a development tool with its own Vite config.
const queue = named.length ? [...named] : entries.filter((n) => n !== "inspector");
const total = queue.length;
await fs.mkdir(path.join(ROOT, "dist/apps"), { recursive: true });

async function worker() {
  for (let name = queue.shift(); name; name = queue.shift()) {
    const outDir = path.join(ROOT, "dist/.screens", name);
    await build({
      root: ROOT,
      configFile: false,
      logLevel: "warn",
      plugins: [react(), viteSingleFile()],
      build: { outDir, emptyOutDir: true, rollupOptions: { input: path.join(ROOT, `html/${name}.html`) } },
    });
    await fs.rename(path.join(outDir, `html/${name}.html`), path.join(ROOT, `dist/apps/${name}.html`));
  }
}

await Promise.all(Array.from({ length: AT_ONCE }, worker));
await fs.rm(path.join(ROOT, "dist/.screens"), { recursive: true, force: true });
console.log(`Built ${total} screens in dist/apps`);
