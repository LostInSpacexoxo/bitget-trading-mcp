import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  amount,
  instrument,
  intervals,
  levels,
  order,
  product,
  side,
  symbol,
  ToolError,
} from "./schema.js";
import { slippage } from "./math.js";
import type { Trading } from "./trading.js";

export function createServer(trading: Trading) {
  const server = new McpServer({
    name: "bitget-trading-mcp",
    version: "0.1.0",
  });
  function tool<S extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: S,
    run: (args: z.output<z.ZodObject<S>>) => Promise<Record<string, unknown>>,
    write = false,
  ) {
    const schema = z.strictObject(shape);
    server.registerTool<z.ZodRawShape, typeof schema>(
      name,
      {
        description,
        inputSchema: schema,
        annotations: {
          readOnlyHint: !write,
          destructiveHint: write,
          openWorldHint: name !== "list_tracked_orders",
        },
      },
      async (args) => {
        try {
          const result = await run(args);
          return {
            content: [{ type: "text", text: JSON.stringify(result) }],
            structuredContent: result,
          };
        } catch (e) {
          // SDK exceptions can carry request options and headers. Expose only our own errors.
          const error =
            e instanceof ToolError
              ? { code: e.code, message: e.message, ...e.details }
              : {
                  code: "REQUEST_FAILED",
                  message:
                    "Request failed. Check connectivity, exchange availability and local journal access.",
                };
          return {
            isError: true,
            structuredContent: { error },
            content: [{ type: "text", text: JSON.stringify({ error }) }],
          };
        }
      },
    );
  }
  const m = trading.market;
  tool(
    "list_bitget_markets",
    "List instrument trading rules. Omit productType to include both markets.",
    { productType: product.optional(), symbol: symbol.optional() },
    async (a) => ({ markets: await m.markets(a.productType, a.symbol) }),
  );
  tool(
    "get_bitget_ticker",
    "Get best bid/ask, last trade, mid, spread and rolling 24-hour volume.",
    instrument,
    (a) => m.ticker(a.productType, a.symbol),
  );
  tool(
    "get_bitget_orderbook",
    "Get sorted L2 levels with cumulative base and quote depth.",
    { ...instrument, levels },
    (a) => m.book(a.productType, a.symbol, a.levels),
  );
  tool(
    "get_bitget_candles",
    "Get OHLCV bars in chronological order with millisecond timestamps.",
    {
      ...instrument,
      interval: z.enum(intervals).default("1m"),
      limit: z.number().int().min(1).max(200).default(100),
    },
    (a) => m.candles(a.productType, a.symbol, a.interval, a.limit),
  );
  tool(
    "get_bitget_funding_and_oi",
    "Get current USDT-M perpetual funding, simple annualized carry, open interest and mark/index deviation.",
    { symbol },
    (a) => m.funding(a.symbol),
  );
  tool(
    "round_bitget_order",
    "Round a limit price and base size to the instrument rules and check minimums.",
    order,
    (a) => trading.round(a),
  );
  tool(
    "estimate_bitget_slippage",
    "Walk a public L2 snapshot for a buy or sell in base or quote units.",
    { ...instrument, levels, amount, unit: z.enum(["base", "quote"]), side },
    async (a) => ({
      productType: a.productType,
      symbol: a.symbol,
      side: a.side,
      ...slippage(
        await m.book(a.productType, a.symbol, a.levels),
        a.side,
        a.unit,
        a.amount,
      ),
    }),
  );
  tool(
    "get_bitget_account_overview",
    "Read authenticated balances, futures positions and open orders.",
    {},
    () => trading.account(),
  );
  tool(
    "preview_bitget_order",
    "Preview a GTC limit order, its rounded payload, USD value and local risk limits.",
    order,
    (a) => trading.preview(a),
  );
  const dryRun = z
    .boolean()
    .default(true)
    .describe("Explicitly set false to request a live exchange write.");
  tool(
    "place_bitget_order",
    "Preview by default. Submit a journaled GTC limit order when all live gates pass.",
    { ...order, dryRun },
    (a) => trading.place(a, a.dryRun),
    true,
  );
  tool(
    "cancel_bitget_order",
    "Preview by default. Cancel only by a client order ID from this journal.",
    { clientOid: z.string().min(1).max(128), dryRun },
    (a) => trading.cancel(a.clientOid, a.dryRun),
    true,
  );
  tool(
    "list_tracked_orders",
    "Read latest local state per server-generated client order ID.",
    {},
    async () => ({ orders: await trading.journal.list() }),
  );
  return server;
}
