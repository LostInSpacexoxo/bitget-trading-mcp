import { createServer } from "node:http";
import { once } from "node:events";

export async function exchange() {
  const orders = new Map(),
    requests = [];
  const flags = {
    rejectNext: false,
    dropNext: false,
    statusUnavailable: false,
    delayCancel: false,
  };
  const ts = "1720000000000";
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1"),
      path = url.pathname,
      query = url.searchParams;
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : undefined;
    requests.push({
      path,
      query,
      raw,
      body,
      headers: req.headers,
      method: req.method,
    });
    const id = body?.clientOid ?? query.get("clientOid");
    const order = orders.get(id);
    const symbol = query.get("symbol") ?? "BTCUSDT";
    let data;
    switch (path) {
      case "/api/v2/spot/public/symbols":
        data = [
          {
            symbol,
            baseCoin: "BTC",
            quoteCoin: symbol === "ETHBTC" ? "BTC" : "USDT",
            pricePrecision: "2",
            quantityPrecision: "3",
            minTradeAmount: "0.001",
            minTradeUSDT: "1",
            status: "online",
          },
        ];
        break;
      case "/api/v2/mix/market/contracts":
        data = [
          {
            symbol,
            baseCoin: "BTC",
            quoteCoin: "USDT",
            pricePlace: "1",
            priceEndStep: "5",
            sizeMultiplier: "0.005",
            minTradeNum: "0.005",
            minTradeUSDT: "5",
            symbolType: "perpetual",
            symbolStatus: "normal",
          },
          { symbol: "DELIVERY", symbolType: "delivery" },
        ];
        break;
      case "/api/v2/spot/market/tickers":
      case "/api/v2/mix/market/ticker":
        data = [
          {
            symbol,
            lastPr: "100",
            bidPr: "99",
            askPr: "101",
            quoteVolume: "12345",
            baseVolume: "123",
            ts,
          },
        ];
        break;
      case "/api/v2/spot/market/orderbook":
      case "/api/v2/mix/market/merge-depth":
        data = {
          ts,
          bids: [
            ["99", "2"],
            ["98", "1"],
          ],
          asks: [
            ["101", "1"],
            ["102", "2"],
          ],
        };
        break;
      case "/api/v2/spot/market/candles":
      case "/api/v2/mix/market/candles":
        data = [[ts, "99", "105", "97", "100", "10", "1003", "1001"]];
        break;
      case "/api/v2/mix/market/current-fund-rate":
        data = [
          {
            symbol,
            fundingRate: "-0.0001",
            fundingRateInterval: "8",
            nextUpdate: ts,
          },
        ];
        break;
      case "/api/v2/mix/market/open-interest":
        data = { openInterestList: [{ symbol, size: "15" }], ts };
        break;
      case "/api/v2/mix/market/symbol-price":
        data = [{ symbol, markPrice: "101", indexPrice: "100", ts }];
        break;
      case "/api/v2/spot/account/assets":
        data = [{ coin: "BTC", available: "10" }];
        break;
      case "/api/v2/mix/account/accounts":
        data = [{ marginCoin: "USDT", available: "20" }];
        break;
      case "/api/v2/mix/position/all-position":
        data = [{ symbol: "BTCUSDT", total: "0.1" }];
        break;
      case "/api/v2/spot/trade/unfilled-orders":
        data = [];
        break;
      case "/api/v2/mix/order/orders-pending":
        data = {
          entrustedList:
            query.get("status") === "live"
              ? null
              : [{ orderId: "123", status: "partially_filled" }],
          endId: "",
        };
        break;
      case "/api/v2/spot/trade/place-order":
      case "/api/v2/mix/order/place-order": {
        if (flags.rejectNext) {
          flags.rejectNext = false;
          res.writeHead(400, { "content-type": "application/json" });
          res.end(
            JSON.stringify({ code: "43012", msg: "Insufficient balance" }),
          );
          return;
        }
        data = { clientOid: id, orderId: String(orders.size + 1) };
        orders.set(id, { ...data, symbol: body.symbol, status: "live" });
        if (flags.dropNext) {
          flags.dropNext = false;
          req.socket.destroy();
          return;
        }
        break;
      }
      case "/api/v2/spot/trade/cancel-order":
      case "/api/v2/mix/order/cancel-order":
        if (order) {
          if (!flags.delayCancel) order.status = "cancelled";
          data = { clientOid: id, orderId: order.orderId };
        }
        break;
      case "/api/v2/spot/trade/orderInfo":
        if (!flags.statusUnavailable) data = order ? [order] : [];
        break;
      case "/api/v2/mix/order/detail":
        if (!flags.statusUnavailable && order)
          data = { ...order, state: order.status };
        break;
    }
    res.setHeader("content-type", "application/json");
    if (data === undefined) {
      res.writeHead(400);
      res.end(
        JSON.stringify({ code: "40000", msg: "fixture rejected request" }),
      );
      return;
    }
    res.end(
      JSON.stringify({
        code: "00000",
        data,
        msg: "success",
        requestTime: Number(ts),
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    url: "http://127.0.0.1:" + server.address().port,
    orders,
    requests,
    flags,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
