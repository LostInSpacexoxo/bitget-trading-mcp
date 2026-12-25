import { D, decimal, orderBook, spread } from "./math.js";
import { ToolError } from "./schema.js";
export const perpetual = "USDT-FUTURES";
const spotIntervals = {
    "1m": "1min",
    "5m": "5min",
    "15m": "15min",
    "30m": "30min",
    "1H": "1h",
    "4H": "4h",
    "6H": "6h",
    "12H": "12h",
    "1D": "1day",
    "3D": "3day",
    "1W": "1week",
    "1M": "1M",
};
function precisionStep(places) {
    if (!/^\d{1,2}$/.test(places) || Number(places) > 40)
        throw new ToolError("INVALID_MARKET_DATA", "Invalid instrument precision.");
    return new D(10).pow(-Number(places));
}
export function matching(rows, symbol) {
    const row = rows.find((item) => item.symbol === symbol);
    if (!row)
        throw new ToolError("MARKET_NOT_FOUND", "No matching instrument data.");
    return row;
}
function timestamp(value) {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n <= 0)
        throw new ToolError("INVALID_MARKET_DATA", "Invalid timestamp.");
    return n;
}
// These four public v2 helpers dispatch to getPrivate in SDK 3.4.1.
const publicSpotPaths = {
    getSpotSymbolInfo: "/api/v2/spot/public/symbols",
    getSpotTicker: "/api/v2/spot/market/tickers",
    getSpotOrderBookDepth: "/api/v2/spot/market/orderbook",
    getSpotCandles: "/api/v2/spot/market/candles",
};
export class MarketData {
    sdk;
    constructor(sdk) {
        this.sdk = sdk;
    }
    spot(method, params) {
        return this.sdk.get(publicSpotPaths[method], params);
    }
    async markets(productType, symbol) {
        if (!productType)
            return (await Promise.all([
                this.markets("SPOT", symbol),
                this.markets(perpetual, symbol),
            ])).flat();
        if (productType === "SPOT") {
            const { data } = await this.spot("getSpotSymbolInfo", { symbol });
            return data
                .filter((r) => !symbol || r.symbol === symbol)
                .map((r) => ({
                productType,
                symbol: r.symbol,
                baseCoin: r.baseCoin,
                quoteCoin: r.quoteCoin,
                tickSize: precisionStep(r.pricePrecision).toFixed(),
                sizeStep: precisionStep(r.quantityPrecision).toFixed(),
                minOrderSize: decimal(r.minTradeAmount, true).toFixed(),
                minNotionalUsd: decimal(r.minTradeUSDT, true).toFixed(),
                contractSize: null,
                status: r.status,
            }));
        }
        const { data } = await this.sdk.getFuturesContractConfig({
            productType,
            symbol,
        });
        return data
            .filter((r) => (!symbol || r.symbol === symbol) &&
            r.symbolType === "perpetual" &&
            r.quoteCoin === "USDT")
            .map((r) => ({
            productType,
            symbol: r.symbol,
            baseCoin: r.baseCoin,
            quoteCoin: r.quoteCoin,
            tickSize: precisionStep(r.pricePlace)
                .mul(decimal(r.priceEndStep))
                .toFixed(),
            sizeStep: decimal(r.sizeMultiplier).toFixed(),
            minOrderSize: decimal(r.minTradeNum, true).toFixed(),
            minNotionalUsd: decimal(r.minTradeUSDT, true).toFixed(),
            contractSize: r.sizeMultiplier,
            status: r.symbolStatus,
        }));
    }
    async ticker(productType, symbol) {
        const { data } = productType === "SPOT"
            ? await this.spot("getSpotTicker", { symbol })
            : await this.sdk.getFuturesTicker({ productType, symbol });
        const r = matching(data, symbol);
        const bid = decimal(r.bidPr, true), ask = decimal(r.askPr, true);
        return {
            productType,
            symbol,
            last: r.lastPr,
            bid: r.bidPr,
            ask: r.askPr,
            ...(bid.gt(0) && ask.gt(0)
                ? spread(r.bidPr, r.askPr)
                : { mid: null, spreadBps: null }),
            baseVolume24h: r.baseVolume,
            quoteVolume24h: r.quoteVolume,
            timestamp: timestamp(r.ts),
        };
    }
    async book(productType, symbol, levels) {
        const { data } = productType === "SPOT"
            ? await this.spot("getSpotOrderBookDepth", {
                symbol,
                type: "step0",
                limit: String(levels),
            })
            : await this.sdk.getFuturesMergeDepth({
                productType,
                symbol,
                precision: "scale0",
                limit: levels <= 1
                    ? "1"
                    : levels <= 5
                        ? "5"
                        : levels <= 15
                            ? "15"
                            : "50",
            });
        return {
            productType,
            symbol,
            timestamp: timestamp(data.ts),
            ...orderBook(data.bids, data.asks, levels),
        };
    }
    async candles(productType, symbol, interval, limit) {
        const params = { symbol, limit: String(limit) };
        const { data } = productType === "SPOT"
            ? await this.spot("getSpotCandles", {
                ...params,
                granularity: spotIntervals[interval],
            })
            : await this.sdk.getFuturesCandles({
                ...params,
                productType,
                granularity: interval,
            });
        return {
            productType,
            symbol,
            interval,
            bars: data
                .map((r) => ({
                timestamp: timestamp(r[0]),
                open: r[1],
                high: r[2],
                low: r[3],
                close: r[4],
                baseVolume: r[5],
                quoteVolume: r[productType === "SPOT" ? 7 : 6],
            }))
                .sort((a, b) => a.timestamp - b.timestamp),
        };
    }
    async funding(symbol) {
        const params = { symbol, productType: perpetual };
        const [rates, oi, prices] = await Promise.all([
            this.sdk.getFuturesCurrentFundingRate(params),
            this.sdk.getFuturesOpenInterest(params),
            this.sdk.getFuturesSymbolPrice(params),
        ]);
        const rate = matching(rates.data, symbol), price = matching(prices.data, symbol);
        const mark = decimal(price.markPrice), index = decimal(price.indexPrice);
        const interest = decimal(matching(oi.data.openInterestList, symbol).size, true);
        const hours = decimal(rate.fundingRateInterval), funding = new D(rate.fundingRate);
        if (!funding.isFinite())
            throw new ToolError("INVALID_MARKET_DATA", "Invalid funding rate.");
        return {
            ...params,
            fundingRate: funding.toFixed(),
            nextFundingTime: timestamp(rate.nextUpdate),
            intervalHours: hours.toFixed(),
            annualizedCarryPct: funding
                .mul(24 * 365 * 100)
                .div(hours)
                .toDP(12)
                .toFixed(),
            openInterestBase: interest.toFixed(),
            openInterestUsd: interest.mul(mark).toFixed(),
            markPrice: price.markPrice,
            indexPrice: price.indexPrice,
            deviationBps: mark.minus(index).div(index).mul(10000).toDP(12).toFixed(),
        };
    }
}
