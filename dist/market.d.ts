import type { RestClientV2 } from "bitget-api";
import { type Market } from "./math.js";
import { type Product, type Interval } from "./schema.js";
export declare const perpetual = "USDT-FUTURES";
export declare function matching<T extends {
    symbol: string;
}>(rows: readonly T[], symbol: string): T;
export declare class MarketData {
    readonly sdk: RestClientV2;
    constructor(sdk: RestClientV2);
    private spot;
    markets(productType?: Product, symbol?: string): Promise<Market[]>;
    ticker(productType: Product, symbol: string): Promise<{
        baseVolume24h: string;
        quoteVolume24h: string;
        timestamp: number;
        mid: string;
        spreadBps: string;
        productType: "SPOT" | "USDT-FUTURES";
        symbol: string;
        last: string;
        bid: string;
        ask: string;
    } | {
        baseVolume24h: string;
        quoteVolume24h: string;
        timestamp: number;
        mid: null;
        spreadBps: null;
        productType: "SPOT" | "USDT-FUTURES";
        symbol: string;
        last: string;
        bid: string;
        ask: string;
    }>;
    book(productType: Product, symbol: string, levels: number): Promise<{
        mid: string;
        spreadBps: string;
        bids: {
            price: string;
            size: string;
            cumulativeBase: string;
            cumulativeQuote: string;
        }[];
        asks: {
            price: string;
            size: string;
            cumulativeBase: string;
            cumulativeQuote: string;
        }[];
        productType: "SPOT" | "USDT-FUTURES";
        symbol: string;
        timestamp: number;
    } | {
        mid: null;
        spreadBps: null;
        bids: {
            price: string;
            size: string;
            cumulativeBase: string;
            cumulativeQuote: string;
        }[];
        asks: {
            price: string;
            size: string;
            cumulativeBase: string;
            cumulativeQuote: string;
        }[];
        productType: "SPOT" | "USDT-FUTURES";
        symbol: string;
        timestamp: number;
    }>;
    candles(productType: Product, symbol: string, interval: Interval, limit: number): Promise<{
        productType: "SPOT" | "USDT-FUTURES";
        symbol: string;
        interval: "1m" | "5m" | "15m" | "30m" | "1H" | "4H" | "6H" | "12H" | "1D" | "3D" | "1W" | "1M";
        bars: {
            timestamp: number;
            open: string;
            high: string;
            low: string;
            close: string;
            baseVolume: string;
            quoteVolume: string;
        }[];
    }>;
    funding(symbol: string): Promise<{
        fundingRate: string;
        nextFundingTime: number;
        intervalHours: string;
        annualizedCarryPct: string;
        openInterestBase: string;
        openInterestUsd: string;
        markPrice: string;
        indexPrice: string;
        deviationBps: string;
        symbol: string;
        productType: typeof perpetual;
    }>;
}
