# bitget-trading-mcp

Install from GitHub with Node.js 22.12.0 or later and npm. The repository ships the executable JavaScript and locked dependencies.

```sh
npm install --global --ignore-scripts github:LostInSpacexoxo/bitget-trading-mcp
bitget-trading-mcp --help
```

This MIT-licensed MCP server exposes Bitget v2 spot and USDT-M linear perpetual markets. Public data and order previews work without credentials. Orders default to a dry run. The server uses the Siebly `bitget-api` SDK because it handles Bitget v2 request signing and typed endpoints. Every exchange request goes through `RestClientV2` from version 3.4.1 with the SDK’s broker/channel attribution intact. [SDK on npm](https://www.npmjs.com/package/bitget-api) · [SDK source](https://github.com/sieblyio/bitget-api)

## Connect a client

These examples launch the installed executable over stdio. Make sure Node and the global npm bin directory are on the MCP host’s PATH. A first call to `get_bitget_ticker` with `{"productType":"SPOT","symbol":"BTCUSDT"}` reads public data. Standard output is reserved for MCP.

### Claude Code

```sh
claude mcp add --transport stdio --scope user bitget -- bitget-trading-mcp
claude mcp get bitget
```

### Claude Desktop and Cursor

In Claude Desktop, open **Settings → Developer → Edit Config**, merge the following into `claude_desktop_config.json` and restart the app. In Cursor, use the same snippet in its MCP configuration (`.cursor/mcp.json`). [Claude Desktop setup](https://modelcontextprotocol.io/docs/develop/connect-local-servers) · [Cursor MCP configuration](https://cursor.com/docs/context/mcp)

```json
{
  "mcpServers": {
    "bitget": {
      "command": "bitget-trading-mcp",
      "args": []
    }
  }
}
```

### Codex

Add this entry to your Codex `config.toml`, then run `codex mcp list`.

```toml
[mcp_servers.bitget]
command = "bitget-trading-mcp"
args = []
```

For authenticated reads, supply the three Bitget credential variables to the child process using the host’s environment or secret manager. In Codex, the entry can forward them by name with `env_vars = ["BITGET_API_KEY", "BITGET_API_SECRET", "BITGET_API_PASSPHRASE"]`. [Codex MCP configuration](https://developers.openai.com/codex/mcp/)

### Streamable HTTP

```sh
bitget-trading-mcp --http --host 127.0.0.1 --port 3000
```

Connect a Streamable HTTP client to `http://127.0.0.1:3000/mcp`. The endpoint accepts MCP requests via POST and uses stateless JSON responses. Check availability from another terminal with `curl --fail http://127.0.0.1:3000/health`.

Set `BITGET_MCP_TOKEN` in the server environment to require `Authorization: Bearer <token>` on MCP requests. The health endpoint stays public and returns only `{"status":"ok"}`. Each connected client has access to the tools and account configured for that server. Use loopback for local access. Protect remote access with TLS and authentication. SIGINT and SIGTERM shut down either transport. Closing the stdio input also ends the server.

## Tools

Use uppercase Bitget symbols such as `BTCUSDT`. Set `productType` to `SPOT` or `USDT-FUTURES`. Supply price, size and demand as positive decimal **strings**. Financial quantities are returned as decimal strings and timestamps as Unix milliseconds. Tool results include JSON in `structuredContent` and a text representation. Tool failures set `isError`.

| Tool                          | Inputs and result                                                                                                                                                                                                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_bitget_markets`         | Optional product and symbol filters. Returns base/quote coins, tick size, size step, minimum base size, minimum USDT notional, status and futures contract size in base units per tradable lot.                                     |
| `get_bitget_ticker`           | Product and symbol. Returns last, bid, ask, mid, spread in basis points and 24-hour base/quote volumes.                                                                                                                             |
| `get_bitget_orderbook`        | Product, symbol and optional `levels` (1–50, default 15). Returns best-first L2 levels with cumulative base and quote depth on each side, mid and spread.                                                                           |
| `get_bitget_candles`          | Product, symbol, `interval` (default `1m`) and `limit` (1–200, default 100). Returns oldest-first OHLC bars with base and quote volumes.                                                                                            |
| `get_bitget_funding_and_oi`   | Perpetual symbol. Returns signed funding rate, next funding time, interval hours, simple annualized carry percent, base and USD open interest, mark/index prices and their deviation in bps.                                        |
| `round_bitget_order`          | Product, symbol, side, limit price and base size. Floors buy prices, ceils sell prices and floors sizes using decimal tick/lot arithmetic. Returns minimum-size, minimum-value and market-status warnings.                          |
| `estimate_bitget_slippage`    | Product, symbol, side, `unit` (`base` or `quote`), `amount` and optional `levels`. Walks asks on buys and bids on sells. Returns filled base/quote, VWAP, adverse impact from mid in bps and unfilled demand in the requested unit. |
| `get_bitget_account_overview` | No arguments. Reads spot and futures balances, futures positions and open orders. Incomplete credentials return `CREDENTIALS_REQUIRED`.                                                                                             |
| `preview_bitget_order`        | Order arguments. Always returns a dry-run preview, rounded payload, USD notional, guard results and open tracked order count.                                                                                                       |
| `place_bitget_order`          | Order arguments and optional `dryRun` (default true). Live submission returns the local client order ID and exchange order ID.                                                                                                      |
| `cancel_bitget_order`         | Tracked `clientOid` and optional `dryRun` (default true). Derives the exchange and symbol from the journal.                                                                                                                         |
| `list_tracked_orders`         | No arguments. Returns the latest persisted state per client order ID, including pending and terminal records.                                                                                                                       |

A preview for a spot GTC limit order takes this form. Use the same arguments for a dry-run placement.

```json
{
  "productType": "SPOT",
  "symbol": "BTCUSDT",
  "side": "buy",
  "price": "60000",
  "size": "0.001"
}
```

Futures orders use USDT margin and base-coin size. Optional `marginMode` accepts `isolated` (default) or `crossed`. For hedge-mode accounts supply `tradeSide` as `open` or `close` using Bitget’s hedge-mode side convention. Omit it for one-way mode. The server uses the account’s existing position mode and leverage. [Bitget v2 futures order parameters](https://www.bitget.com/legacy-docs/classic/contract/trade/Place-Order)

Funding carry is the current rate times funding periods per year times 100. Open interest in USD uses mark price. Slippage is an estimate from one book snapshot. An empty side can leave demand unfilled, and a missing mid or fill yields a null impact or VWAP.

## Live gates and risk limits

Every live placement and cancellation requires all three conditions.

1. The server started with `--live` or `BITGET_MCP_LIVE=1`.
2. Its environment contains `BITGET_API_KEY`, `BITGET_API_SECRET` and `BITGET_API_PASSPHRASE`.
3. The tool call explicitly includes the JSON boolean `"dryRun": false`.

Use an API key scoped to the required reads and trades. Keep credentials and the HTTP token in the process environment. The server has no telemetry, emits no request payloads or credentials to its logs, and refuses SDK/HTTP tracing during startup.

| Option               | Default                  | Scope                                                                                                                                                                                                                           |
| -------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--max-notional-usd` | `100`                    | Per-order rounded limit price × rounded base size. Uses USDT as a USD proxy. Other spot quotes require a positive bid and ask on the direct quote/USDT spot market. The cap uses the ask and the exchange minimum uses the bid. |
| `--max-open-orders`  | `5`                      | Outstanding orders in the shared local journal, including uncertain submissions and cancellations.                                                                                                                              |
| `--journal PATH`     | `~/.bitget-trading-mcp/` | Private journal directory. Use one persistent directory per Bitget account on a local filesystem. All server processes trading that account should share it and the same limits.                                                |

A preview reports `allowed` and the guard values at read time. Live placement checks market rules and notional, then reserves a slot under the journal lock. A blocked order can still be inspected in a dry run. The caps cover this server’s orders and approximate USD value at submission. They do not measure exchange-wide exposure, available margin, fees or eventual fill value.

### Journal and restart recovery

`orders.jsonl` stores a checksummed sequence of order states. Each live submission persists its client ID and reservation before contacting Bitget. State transitions use a lock shared across processes, a flushed append and an atomic `orders.head` checkpoint. A stale lock from an interrupted process becomes reclaimable after 30 seconds.

After a restart, use `list_tracked_orders` to inspect the local state. A failed or interrupted submission can remain `submitting`. A cancellation can remain `cancelPending`. A live placement at the open-order cap looks up active records by their original client IDs. Cancellation also checks an uncertain order before writing. A matching terminal exchange state releases the slot. Explicit exchange rejections for recognized price, quantity and balance errors are recorded as `rejected` and also release the reservation. An unavailable or inconclusive lookup keeps it reserved.

For `SUBMISSION_UNCONFIRMED` or `CANCEL_UNCONFIRMED`, check the returned `clientOid` against Bitget before requesting another placement. The server never automatically resubmits an uncertain order. If a durable reservation has no confirmable exchange record, it continues to count. On `JOURNAL_CORRUPT`, stop all writers, preserve the directory, and reconcile a verified backup with the account’s actual orders before resuming. Keep the JSONL file and its checkpoint together when backing up.

## Development and verification

From a repository checkout with Node.js 22.12.0 or later, run the following in order.

```sh
npm ci --ignore-scripts
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

Builds update the committed `dist` files. The offline suite uses ephemeral loopback servers, temporary journals and generated fixture credentials. It drives both MCP transports and compares signed requests with the unmodified SDK. Package verification installs the tarball into a temporary consumer with scripts disabled, then checks the CLI, ESM import, shrinkwrap and registry manifest.

The optional live-data smoke test contacts Bitget’s public v2 endpoints over both transports and exercises dry-run placement. It starts child servers with exchange credentials cleared and live writes disabled. The command exits with status 2 unless explicitly enabled.

```sh
BITGET_MCP_LIVE_DATA=1 npm run test:live
```

## Verified live output

Real keyless MCP session run on 2026-12-25 against Bitget v2 public endpoints over both stdio and Streamable HTTP (`BITGET_MCP_LIVE_DATA=1 npm run test:live` passed on both transports, plus direct tool calls):

```json
// stdio tools/list -> 12 tools
// stdio get_bitget_ticker { "productType": "SPOT", "symbol": "BTCUSDT" }
{"productType":"SPOT","symbol":"BTCUSDT","last":"49846.26","bid":"49849.99","ask":"49850","mid":"49849.995","spreadBps":"0.002006018255","baseVolume24h":"6754.489105","quoteVolume24h":"335989221.748459","timestamp":1798237752616}

// stdio get_bitget_funding_and_oi { "symbol": "BTCUSDT" }
{"symbol":"BTCUSDT","productType":"USDT-FUTURES","fundingRate":"-0.00002","nextFundingTime":1798243200000,"intervalHours":"8","annualizedCarryPct":"-2.19","openInterestBase":"40545.842100000344","openInterestUsd":"2020796661.0955971448912","markPrice":"49839.8","indexPrice":"49865.1423913043478277","deviationBps":"-5.082185689049"}

// stdio place_bitget_order (dryRun default) { "productType": "SPOT", "symbol": "BTCUSDT", "side": "buy", "price": "50000", "size": "0.0001" }
{"dryRun":true,"productType":"SPOT","payload":{"symbol":"BTCUSDT","side":"buy","price":"50000","size":"0.0001","force":"gtc","orderType":"limit"},"usdNotional":"5","maxNotionalUsd":"100","withinNotionalCap":true,"openTrackedOrders":0,"maxOpenOrders":5,"withinOpenOrderCap":true,"warnings":[],"allowed":true}

// http get_bitget_ticker { "productType": "USDT-FUTURES", "symbol": "ETHUSDT" }
{"productType":"USDT-FUTURES","symbol":"ETHUSDT","last":"1589.06","bid":"1589.06","ask":"1589.07","mid":"1589.065","spreadBps":"0.062930087819","baseVolume24h":"695303.37","quoteVolume24h":"1101131556.2126","timestamp":1798237754230}
```

## License

[MIT](LICENSE)
