export declare const help = "bitget-trading-mcp 0.1.0\n\nUsage: bitget-trading-mcp [options]\n  --http                  Serve Streamable HTTP (default: stdio)\n  --host HOST             HTTP bind address (default: 127.0.0.1)\n  --port PORT             HTTP port (default: 3000)\n  --live                  Enable explicit live writes (or BITGET_MCP_LIVE=1)\n  --max-notional-usd USD   Maximum rounded order value (default: 100)\n  --max-open-orders N     Maximum outstanding tracked orders (default: 5)\n  --journal PATH          Journal directory (default: ~/.bitget-trading-mcp/)\n  --help, -h              Show help\n\nOptional HTTP authentication: BITGET_MCP_TOKEN.\nPrivate tools: BITGET_API_KEY, BITGET_API_SECRET, BITGET_API_PASSPHRASE.";
export declare function config(args: string[], env?: NodeJS.ProcessEnv): {
    help: boolean | undefined;
    http: boolean | undefined;
    host: string;
    port: number;
    live: boolean;
    maxNotionalUsd: string;
    maxOpenOrders: number;
    journal: string;
    token: string | undefined;
    credentials: {
        apiKey: string;
        apiSecret: string;
        apiPass: string;
    } | undefined;
};
export type Config = ReturnType<typeof config>;
