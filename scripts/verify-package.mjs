import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "bitget-package-"));
function npm(args, cwd) {
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    encoding: "utf8",
  });
}
try {
  const [packed] = JSON.parse(
    npm(
      ["pack", "--json", "--ignore-scripts", "--pack-destination", dir],
      root,
    ),
  );
  assert.ok(packed.files.some((f) => f.path === "npm-shrinkwrap.json"));
  const dest = join(dir, "consumer");
  mkdirSync(dest);
  npm(
    [
      "install",
      "--prefix",
      dest,
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      join(dir, packed.filename),
    ],
    dest,
  );
  const pkg = join(dest, "node_modules", "bitget-trading-mcp");
  const read = (name) => JSON.parse(readFileSync(join(pkg, name), "utf8"));
  const manifest = read("server.json"),
    meta = read("package.json");
  assert.equal(manifest.name, "io.github.LostInSpacexoxo/bitget-trading-mcp");
  assert.equal(manifest.version, "0.1.0");
  assert.equal(meta.mcpName, manifest.name);
  assert.equal(meta.version, manifest.version);
  assert.equal(meta.dependencies["bitget-api"], "3.4.1");
  assert.equal(manifest.packages[0].identifier, meta.name);
  assert.equal(manifest.packages[0].version, meta.version);
  assert.equal(manifest.packages[0].transport.type, "stdio");
  const bin = join(dest, "node_modules", ".bin", "bitget-trading-mcp");
  const help =
    process.platform === "win32"
      ? execFileSync(
          process.execPath,
          [join(pkg, meta.bin[meta.name]), "--help"],
          { encoding: "utf8" },
        )
      : execFileSync(bin, ["--help"], { encoding: "utf8" });
  assert.match(help, /--max-notional-usd/);
  if (process.platform !== "win32") assert.ok(statSync(bin).mode & 0o111);
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "import {createServer,createTrading,config} from 'bitget-trading-mcp'; if ([createServer,createTrading,config].some(fn=>typeof fn!=='function')) process.exit(1);",
    ],
    { cwd: dest },
  );
  console.log(
    packed.filename +
      " passed installation, CLI, ESM and registry manifest checks.",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
