import test from "node:test";
import assert from "node:assert/strict";
import { roundOrder, orderBook, slippage } from "../dist/math.js";

test("round to non-power-of-ten ticks and lots without binary floating point", () => {
  const market = {
    tickSize: "0.05",
    sizeStep: "0.003",
    minOrderSize: "0.01",
    status: "normal",
    productType: "USDT-FUTURES",
  };
  const order = {
    price: "1.15000000000000000000001",
    size: "0.011999",
    side: "buy",
  };
  assert.deepEqual(roundOrder(market, order), {
    price: "1.15",
    size: "0.009",
    quoteNotional: "0.01035",
    warnings: ["BELOW_MIN_SIZE"],
  });
  assert.equal(roundOrder(market, { ...order, side: "sell" }).price, "1.2");
});
test("depth and slippage aggregate successive price levels in the requested units", () => {
  const book = orderBook(
    [["9", "2"]],
    [
      ["12", "1"],
      ["11", "2"],
    ],
    5,
  );
  assert.equal(book.mid, "10");
  assert.equal(book.asks[1].cumulativeQuote, "34");
  const fill = slippage(book, "buy", "quote", "28");
  assert.equal(fill.filledBase, "2.5");
  assert.equal(fill.filledQuote, "28");
  assert.equal(fill.vwap, "11.2");
  assert.equal(fill.impactBps, "1200");
  assert.equal(slippage(book, "sell", "base", "5").remainingDemand, "3");
});
