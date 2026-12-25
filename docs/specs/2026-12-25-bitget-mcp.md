# Bitget Trading MCP v0.1.0

## Goal

Expose Bitget v2 spot and USDT-M perpetual market data and guarded limit orders through twelve MCP tools, using the unmodified request signing and broker attribution of bitget-api 3.4.1.

## Decisions

- Share one tool implementation between stdio and stateless Streamable HTTP. Use decimal strings for financial quantities.
- Size risk against the rounded limit price and quantity. Convert non-USDT spot quote currencies using a public quote/USDT market, and block writes when valuation is unavailable. Use USDT as the USD proxy.
- Require explicit live intent, complete environment credentials and server opt-in. Assign server-generated client order IDs. Persist a reservation before a signed placement, serialize reservations across processes, and conservatively count ambiguous submissions and cancellations until confirmed terminal.
- Use an append-only, validated local journal. Reject corruption, including partial records. Keep dry runs free of exchange writes and order records.

## Acceptance criteria

All twelve requested tools expose validated arguments and MCP annotations. Both transports support clean shutdown. Live limits and tracked-only cancellation survive concurrency and restarts. The executable ESM package installs from a tarball without build hooks, includes the MCP registry manifest and ships its compiled output.

## Test plan

Exercise normalization, rounding, depth, valuation, safety gates, caps and journal recovery offline. Drive both MCP transports and the real signed SDK against loopback fixtures, checking broker and authentication headers. Run typecheck, build, Prettier, offline tests and packed installation verification. Check the live suite's disabled exit code only. Document a separate opt-in smoke test for public reads and dry runs.

## SDK compatibility

The pinned SDK routes its public spot symbol, ticker, depth and candle helpers through its private request method. Use its public RestClientV2.get method for these four routes with the same SDK parameter and response types. Verify keyless calls at the mock HTTP boundary.
