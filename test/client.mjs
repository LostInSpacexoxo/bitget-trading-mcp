import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

export async function connect(mode, { fixture, journal, args = [], env = {} }) {
  const entry = fixture ? "./fixture-cli.mjs" : "../dist/cli.js";
  const argv = [
    fileURLToPath(new URL(entry, import.meta.url)),
    ...(fixture ? [fixture] : []),
    "--journal",
    journal,
    ...args,
  ];
  const client = new Client({ name: "bitget-verification", version: "0.1.0" });
  let child, exit, transport, url;
  let stderr = "";
  const collect = (chunk) => {
    stderr += chunk.toString();
  };
  if (mode === "stdio") {
    transport = new StdioClientTransport({
      command: process.execPath,
      args: argv,
      env,
      stderr: "pipe",
    });
    transport.stderr.on("data", collect);
  } else {
    child = spawn(
      process.execPath,
      [...argv, "--http", "--host", "127.0.0.1", "--port", "0"],
      {
        env: { ...getDefaultEnvironment(), ...env },
        stdio: ["ignore", "ignore", "pipe"],
      },
    );
    exit = once(child, "exit");
    try {
      const port = await new Promise((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error("HTTP listen timed out")),
          10000,
        );
        exit.then(() => {
          clearTimeout(timeout);
          reject(new Error("HTTP process exited before listening"));
        }, reject);
        child.stderr.on("data", (chunk) => {
          collect(chunk);
          const match = stderr.match(/listening on port (\d+)/);
          if (match) {
            clearTimeout(timeout);
            resolve(match[1]);
          }
        });
      });
      url = new URL("http://127.0.0.1:" + port + "/mcp");
      transport = new StreamableHTTPClientTransport(url, {
        requestInit: {
          headers: env.BITGET_MCP_TOKEN
            ? { Authorization: "Bearer " + env.BITGET_MCP_TOKEN }
            : {},
        },
      });
    } catch (error) {
      child.kill();
      throw error;
    }
  }
  async function close() {
    await client.close();
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      const [code] = await exit;
      assert.equal(code, 0);
    }
  }
  try {
    await client.connect(transport);
  } catch (error) {
    await close();
    throw error;
  }
  async function call(name, args = {}) {
    const r = await client.callTool({ name, arguments: args });
    assert.ok(
      !r.isError,
      name +
        " failed: " +
        (r.structuredContent?.error?.code ?? "tool validation"),
    );
    return r.structuredContent;
  }
  return { client, url, call, close, stderr: () => stderr };
}
