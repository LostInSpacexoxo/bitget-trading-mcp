import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtemp, rm, appendFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RestClientV2 } from "bitget-api";
import { connect } from "./client.mjs";
import { exchange } from "./exchange.mjs";

const instrument = { productType: "SPOT", symbol: "BTCUSDT" };
const order = { ...instrument, side: "buy", price: "100.099", size: "0.5019" };
const credentials = () => ({
  BITGET_API_KEY: randomUUID(),
  BITGET_API_SECRET: randomUUID(),
  BITGET_API_PASSPHRASE: randomUUID(),
});
async function setup(t) {
  const mock = await exchange();
  const journal = await mkdtemp(join(tmpdir(), "bitget-test-"));
  t.after(async () => {
    await mock.close();
    await rm(journal, { recursive: true, force: true });
  });
  async function start(mode, opts = {}) {
    const instance = await connect(mode, {
      fixture: mock.url,
      journal,
      ...opts,
    });
    t.after(instance.close);
    return instance;
  }
  return { mock, journal, start };
}
async function error(app, name, args, expected) {
  const result = await app.client.callTool({ name, arguments: args });
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.error.code, expected);
  return result.structuredContent.error;
}
for (const mode of ["stdio", "http"]) {
  test(
    mode + " serves all twelve tools and keyless public data from the real SDK",
    async (t) => {
      const { mock, start } = await setup(t);
      const token = randomUUID();
      const app = await start(mode, { env: { BITGET_MCP_TOKEN: token } });
      if (mode === "http") {
        assert.equal((await fetch(new URL("/health", app.url))).status, 200);
        assert.equal((await fetch(app.url, { method: "POST" })).status, 401);
        assert.equal(
          (
            await fetch(app.url, {
              method: "POST",
              headers: {
                Authorization: "Bearer " + token,
                Origin: "https://invalid.example",
              },
            })
          ).status,
          403,
        );
      }
      const { tools } = await app.client.listTools();
      assert.equal(tools.length, 12);
      for (const tool of tools) {
        const writes = ["place_bitget_order", "cancel_bitget_order"].includes(
          tool.name,
        );
        assert.equal(tool.annotations.readOnlyHint, !writes);
        assert.equal(tool.annotations.destructiveHint, writes);
      }
      const { markets } = await app.call("list_bitget_markets", {
        symbol: "BTCUSDT",
      });
      assert.deepEqual(
        markets.map((m) => [m.tickSize, m.sizeStep, m.contractSize]),
        [
          ["0.01", "0.001", null],
          ["0.5", "0.005", "0.005"],
        ],
      );
      for (const productType of ["SPOT", "USDT-FUTURES"]) {
        const args = { ...instrument, productType };
        const ticker = await app.call("get_bitget_ticker", args);
        assert.deepEqual(
          [ticker.mid, ticker.spreadBps, ticker.quoteVolume24h],
          ["100", "200", "12345"],
        );
        const book = await app.call("get_bitget_orderbook", {
          ...args,
          levels: 2,
        });
        assert.equal(book.bids[1].cumulativeQuote, "296");
        const { bars } = await app.call("get_bitget_candles", args);
        assert.equal(bars[0].timestamp, 1720000000000);
        assert.equal(
          bars[0].quoteVolume,
          productType === "SPOT" ? "1001" : "1003",
        );
        const rounded = await app.call("round_bitget_order", {
          ...order,
          productType,
        });
        assert.equal(rounded.price, productType === "SPOT" ? "100.09" : "100");
        const fill = await app.call("estimate_bitget_slippage", {
          ...args,
          side: "buy",
          unit: "quote",
          amount: "152",
        });
        assert.equal(fill.filledBase, "1.5");
        const preview = await app.call("preview_bitget_order", {
          ...order,
          productType,
        });
        assert.equal(preview.allowed, true);
        assert.equal(preview.openTrackedOrders, 0);
        assert.deepEqual(
          await app.call("place_bitget_order", { ...order, productType }),
          preview,
        );
      }
      const funding = await app.call("get_bitget_funding_and_oi", {
        symbol: "BTCUSDT",
      });
      assert.deepEqual(
        [
          funding.openInterestUsd,
          funding.annualizedCarryPct,
          funding.deviationBps,
        ],
        ["1515", "-10.95", "100"],
      );
      await error(
        app,
        "get_bitget_account_overview",
        {},
        "CREDENTIALS_REQUIRED",
      );
      await error(
        app,
        "place_bitget_order",
        { ...order, dryRun: false },
        "LIVE_DISABLED",
      );
      await error(
        app,
        "cancel_bitget_order",
        { clientOid: "external" },
        "UNTRACKED_ORDER",
      );
      assert.deepEqual(await app.call("list_tracked_orders"), { orders: [] });
      const invalid = await app.client.callTool({
        name: "place_bitget_order",
        arguments: { ...order, dryRun: "false" },
      });
      assert.equal(invalid.isError, true);
      assert.ok(
        mock.requests.every(
          (r) => r.method === "GET" && !r.headers["access-key"],
        ),
      );
    },
  );
}
test("real signed spot and futures orders preserve SDK attribution and auth on the wire", async (t) => {
  const { mock, start } = await setup(t);
  const env = credentials();
  const app = await start("http", { args: ["--live"], env });
  const sdk = new RestClientV2(
    {
      apiKey: env.BITGET_API_KEY,
      apiSecret: env.BITGET_API_SECRET,
      apiPass: env.BITGET_API_PASSPHRASE,
      baseUrl: mock.url,
    },
    { proxy: false },
  );
  await sdk.spotSubmitOrder({
    symbol: "BTCUSDT",
    price: "100",
    size: "0.1",
    side: "buy",
    orderType: "limit",
    force: "gtc",
    clientOid: randomUUID(),
  });
  const baseline = mock.requests.at(-1).headers;
  assert.ok(baseline["x-channel-api-code"]);
  for (const productType of ["SPOT", "USDT-FUTURES"]) {
    const { order: placed } = await app.call("place_bitget_order", {
      ...order,
      productType,
      dryRun: false,
    });
    const req = mock.requests.at(-1);
    assert.equal(req.method, "POST");
    assert.equal(
      req.path,
      productType === "SPOT"
        ? "/api/v2/spot/trade/place-order"
        : "/api/v2/mix/order/place-order",
    );
    assert.equal(req.body.clientOid, placed.clientOid);
    for (const key of ["x-channel-api-code", "access-key", "access-passphrase"])
      assert.equal(req.headers[key], baseline[key]);
    assert.match(req.headers["access-timestamp"], /^\d{13}$/);
    const signature = createHmac("sha256", env.BITGET_API_SECRET)
      .update(req.headers["access-timestamp"] + "POST" + req.path + req.raw)
      .digest("base64");
    assert.equal(req.headers["access-sign"], signature);
    assert.equal(req.body.price, productType === "SPOT" ? "100.09" : "100");
    if (productType !== "SPOT") assert.equal(req.body.marginCoin, "USDT");
    await app.call("cancel_bitget_order", { clientOid: placed.clientOid });
    assert.equal(mock.orders.get(placed.clientOid).status, "live");
    const cancelled = await app.call("cancel_bitget_order", {
      clientOid: placed.clientOid,
      dryRun: false,
    });
    assert.equal(cancelled.order.status, "cancelled");
  }
  const a = await app.call("get_bitget_account_overview");
  assert.equal(a.positions[0].total, "0.1");
  assert.equal(a.openOrders.futures[0].status, "partially_filled");
  const before = mock.requests.length;
  await error(
    app,
    "cancel_bitget_order",
    { clientOid: "external", dryRun: false },
    "UNTRACKED_ORDER",
  );
  assert.equal(mock.requests.length, before);
  for (const sensitive of Object.values(env))
    assert.ok(!app.stderr().includes(sensitive));
});
test("all live gates, rounded USD caps, FX and concurrent last slot across processes", async (t) => {
  const { mock, start } = await setup(t);
  const missing = await start("stdio", { args: ["--live"] });
  await error(
    missing,
    "place_bitget_order",
    { ...order, dryRun: false },
    "CREDENTIALS_REQUIRED",
  );
  await error(
    missing,
    "cancel_bitget_order",
    { clientOid: "external", dryRun: false },
    "CREDENTIALS_REQUIRED",
  );
  const opts = {
    args: ["--max-open-orders", "1"],
    env: { ...credentials(), BITGET_MCP_LIVE: "1" },
  };
  const a = await start("http", opts),
    b = await start("stdio", opts);
  await error(
    a,
    "place_bitget_order",
    { ...order, price: "201", dryRun: false },
    "MAX_NOTIONAL_USD",
  );
  await error(
    a,
    "place_bitget_order",
    { ...order, symbol: "ETHBTC", price: "2", size: "1", dryRun: false },
    "MAX_NOTIONAL_USD",
  );
  await error(
    a,
    "place_bitget_order",
    { ...order, size: "0.0001", dryRun: false },
    "INVALID_ORDER",
  );
  assert.equal(mock.orders.size, 0);
  const results = await Promise.all(
    [a, b].map((x) =>
      x.client.callTool({
        name: "place_bitget_order",
        arguments: { ...order, dryRun: false },
      }),
    ),
  );
  assert.equal(results.filter((r) => !r.isError).length, 1);
  assert.equal(
    results.find((r) => r.isError).structuredContent.error.code,
    "MAX_OPEN_ORDERS",
  );
  assert.equal(mock.orders.size, 1);
  const { orders } = await b.call("list_tracked_orders");
  assert.equal(orders.length, 1);
  mock.orders.get(orders[0].clientOid).status = "filled";
  assert.equal(
    (await b.call("place_bitget_order", { ...order, dryRun: false })).order
      .status,
    "open",
  );
  assert.equal(
    (await a.call("list_tracked_orders")).orders[0].status,
    "filled",
  );
});
test("lost acknowledgement survives restart, holds cap, and recovers by tracked ID", async (t) => {
  const { mock, start, journal } = await setup(t);
  const opts = {
    args: ["--live", "--max-open-orders", "1"],
    env: credentials(),
  };
  const a = await start("stdio", opts);
  mock.flags.dropNext = true;
  const { clientOid } = await error(
    a,
    "place_bitget_order",
    { ...order, dryRun: false },
    "SUBMISSION_UNCONFIRMED",
  );
  await a.close();
  const b = await start("http", opts);
  assert.equal(
    (await b.call("list_tracked_orders")).orders[0].status,
    "submitting",
  );
  mock.flags.statusUnavailable = true;
  await error(
    b,
    "place_bitget_order",
    { ...order, dryRun: false },
    "MAX_OPEN_ORDERS",
  );
  mock.flags.statusUnavailable = false;
  assert.equal(
    (await b.call("cancel_bitget_order", { clientOid, dryRun: false })).order
      .status,
    "cancelled",
  );
  const contents = await readFile(join(journal, "orders.jsonl"), "utf8");
  for (const sensitive of Object.values(opts.env))
    assert.ok(!contents.includes(sensitive));
  await appendFile(join(journal, "orders.jsonl"), '{"partial":');
  const writes = mock.requests.filter((r) => r.method === "POST").length;
  await error(
    b,
    "place_bitget_order",
    { ...order, dryRun: false },
    "JOURNAL_CORRUPT",
  );
  await error(
    b,
    "cancel_bitget_order",
    { clientOid, dryRun: false },
    "JOURNAL_CORRUPT",
  );
  assert.equal(mock.requests.filter((r) => r.method === "POST").length, writes);
});
test("definite rejection releases a slot and a pending cancellation holds it until confirmed", async (t) => {
  const { mock, start } = await setup(t);
  const a = await start("http", {
    args: ["--live", "--max-open-orders", "1"],
    env: credentials(),
  });
  mock.flags.rejectNext = true;
  const rejected = await error(
    a,
    "place_bitget_order",
    { ...order, dryRun: false },
    "ORDER_REJECTED",
  );
  assert.equal(rejected.exchangeCode, "43012");
  const { order: placed } = await a.call("place_bitget_order", {
    ...order,
    dryRun: false,
  });
  mock.flags.delayCancel = true;
  const cancel = await a.call("cancel_bitget_order", {
    clientOid: placed.clientOid,
    dryRun: false,
  });
  assert.equal(cancel.order.status, "cancelPending");
  await error(
    a,
    "place_bitget_order",
    { ...order, dryRun: false },
    "MAX_OPEN_ORDERS",
  );
  assert.equal(
    (await a.call("list_tracked_orders")).orders[0].status,
    "rejected",
  );
  mock.orders.get(placed.clientOid).status = "cancelled";
  assert.equal(
    (await a.call("place_bitget_order", { ...order, dryRun: false })).order
      .status,
    "open",
  );
});
