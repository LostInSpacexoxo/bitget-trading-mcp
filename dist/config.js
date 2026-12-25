import { parseArgs } from "node:util";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { amount, ToolError } from "./schema.js";
export const help = `bitget-trading-mcp 0.1.0

Usage: bitget-trading-mcp [options]
  --http                  Serve Streamable HTTP (default: stdio)
  --host HOST             HTTP bind address (default: 127.0.0.1)
  --port PORT             HTTP port (default: 3000)
  --live                  Enable explicit live writes (or BITGET_MCP_LIVE=1)
  --max-notional-usd USD   Maximum rounded order value (default: 100)
  --max-open-orders N     Maximum outstanding tracked orders (default: 5)
  --journal PATH          Journal directory (default: ~/.bitget-trading-mcp/)
  --help, -h              Show help

Optional HTTP authentication: BITGET_MCP_TOKEN.
Private tools: BITGET_API_KEY, BITGET_API_SECRET, BITGET_API_PASSPHRASE.`;
function integer(value, min, max) {
    const n = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < min || n > max)
        throw new ToolError("INVALID_CONFIG", "Invalid integer option.");
    return n;
}
export function config(args, env = process.env) {
    const { values: v } = parseArgs({
        args,
        options: {
            help: { type: "boolean", short: "h" },
            http: { type: "boolean" },
            host: { type: "string", default: "127.0.0.1" },
            port: { type: "string", default: "3000" },
            live: { type: "boolean" },
            "max-notional-usd": { type: "string", default: "100" },
            "max-open-orders": { type: "string", default: "5" },
            journal: {
                type: "string",
                default: join(homedir(), ".bitget-trading-mcp"),
            },
        },
    });
    if (!amount.safeParse(v["max-notional-usd"]).success || !v.journal || !v.host)
        throw new ToolError("INVALID_CONFIG", "Invalid notional cap, journal path or host.");
    const { BITGET_API_KEY: apiKey, BITGET_API_SECRET: apiSecret, BITGET_API_PASSPHRASE: apiPass, } = env;
    return {
        help: v.help,
        http: v.http,
        host: v.host,
        port: integer(v.port, 0, 65535),
        live: v.live === true || env.BITGET_MCP_LIVE === "1",
        maxNotionalUsd: v["max-notional-usd"],
        maxOpenOrders: integer(v["max-open-orders"], 1, Number.MAX_SAFE_INTEGER),
        journal: resolve(v.journal),
        token: env.BITGET_MCP_TOKEN,
        credentials: apiKey && apiSecret && apiPass
            ? { apiKey, apiSecret, apiPass }
            : undefined,
    };
}
