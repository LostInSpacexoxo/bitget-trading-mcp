import { Decimal } from "decimal.js";
import type { Product, Order } from "./schema.js";
export declare const D: typeof Decimal;
export declare function decimal(value: Decimal.Value, allowZero?: boolean): Decimal;
export interface Market {
    productType: Product;
    symbol: string;
    baseCoin: string;
    quoteCoin: string;
    tickSize: string;
    sizeStep: string;
    minOrderSize: string;
    minNotionalUsd: string;
    contractSize: string | null;
    status: string;
}
export declare function roundOrder(m: Market, order: Pick<Order, "side" | "price" | "size">): {
    price: string;
    size: string;
    quoteNotional: string;
    warnings: string[];
};
export declare function spread(bid: string, ask: string): {
    mid: string;
    spreadBps: string;
};
type Level = [Decimal.Value, Decimal.Value];
export declare function orderBook(bids: Level[], asks: Level[], limit: number): {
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
};
export declare function slippage(book: ReturnType<typeof orderBook>, side: Order["side"], unit: "base" | "quote", amount: string): {
    unit: "base" | "quote";
    filledBase: string;
    filledQuote: string;
    vwap: string | null;
    impactBps: string | null;
    remainingDemand: string;
};
export {};
