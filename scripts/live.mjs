import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect } from "../test/client.mjs";

if (process.env.BITGET_MCP_LIVE_DATA !== "1") {
  console.error(
    "Set BITGET_MCP_LIVE_DATA=1 to run public Bitget market reads and dry-run placements.",
  );
  process.exit(2);
}
const journal = await mkdtemp(join(tmpdir(), "bitget-public-"));
try {
  for (const mode of ["stdio", "http"]) {
    // The test harness starts each CLI with the MCP SDK's minimal environment.
    // Explicit overrides also protect against changes in that environment allowlist.
    const app = await connect(mode, {
      journal,
      env: {
        BITGET_MCP_LIVE: "0",
        BITGET_API_KEY: "",
        BITGET_API_SECRET: "",
        BITGET_API_PASSPHRASE: "",
      },
    });
    try {
      const symbol = "BTCUSDT";
      for (const productType of ["SPOT", "USDT-FUTURES"]) {
        const instrument = { productType, symbol };
        const { markets } = await app.call("list_bitget_markets", instrument);
        assert.equal(markets.length, 1);
        const ticker = await app.call("get_bitget_ticker", instrument);
        assert.ok(Number(ticker.last) > 0);
        const book = await app.call("get_bitget_orderbook", {
          ...instrument,
          levels: 5,
        });
        assert.ok(book.bids.length && book.asks.length);
        const { bars } = await app.call("get_bitget_candles", {
          ...instrument,
          limit: 5,
        });
        assert.ok(bars.length && Number.isSafeInteger(bars[0].timestamp));
        const args = {
          ...instrument,
          side: "buy",
          price: ticker.last,
          size: markets[0].sizeStep,
        };
        const preview = await app.call("place_bitget_order", {
          ...args,
          dryRun: true,
        });
        assert.equal(preview.dryRun, true);
        assert.equal(preview.payload.orderType, "limit");
        const fill = await app.call("estimate_bitget_slippage", {
          ...instrument,
          side: "buy",
          unit: "quote",
          amount: "10",
        });
        assert.ok(Number(fill.filledBase) > 0);
      }
      const funding = await app.call("get_bitget_funding_and_oi", { symbol });
      assert.ok(funding.nextFundingTime > 0 && Number(funding.markPrice) > 0);
      assert.deepEqual((await app.call("list_tracked_orders")).orders, []);
      console.log(mode + " public reads and dry runs passed.");
    } finally {
      await app.close();
    }
  }
} finally {
  await rm(journal, { recursive: true, force: true });
}
