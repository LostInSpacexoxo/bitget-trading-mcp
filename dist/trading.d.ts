import type { RestClientV2 } from "bitget-api";
import type { Config } from "./config.js";
import { Journal } from "./journal.js";
import { MarketData, perpetual } from "./market.js";
import { type Order } from "./schema.js";
export declare class Trading {
    readonly sdk: RestClientV2;
    private readonly config;
    readonly market: MarketData;
    readonly journal: Journal;
    constructor(sdk: RestClientV2, config: Config);
    private credentials;
    private live;
    account(): Promise<{
        balances: {
            spot: import("bitget-api").SpotAccountAssetV2[];
            futures: import("bitget-api").FuturesAccountsV2[];
        };
        positions: import("bitget-api").FuturesPositionV2[];
        openOrders: {
            spot: import("bitget-api").SpotOpenOrderV2[];
            futures: import("bitget-api").FuturesOpenOrderV2[];
        };
    }>;
    round(input: Order): Promise<{
        market: import("./math.js").Market;
        usdNotional: string;
        quoteToUsdt: string;
        price: string;
        size: string;
        quoteNotional: string;
        warnings: string[];
    }>;
    preview(input: Order): Promise<{
        dryRun: boolean;
        productType: "SPOT" | "USDT-FUTURES";
        payload: {
            symbol: string;
            side: "buy" | "sell";
            price: string;
            size: string;
            force: "gtc";
            orderType: "limit";
        } | {
            tradeSide?: "open" | "close" | undefined;
            productType: typeof perpetual;
            marginCoin: string;
            marginMode: "isolated" | "crossed";
            symbol: string;
            side: "buy" | "sell";
            price: string;
            size: string;
            force: "gtc";
            orderType: "limit";
        };
        usdNotional: string;
        maxNotionalUsd: string;
        withinNotionalCap: boolean;
        openTrackedOrders: number;
        maxOpenOrders: number;
        withinOpenOrderCap: boolean;
        warnings: string[];
        allowed: boolean;
    }>;
    private refresh;
    place(input: Order, dryRun?: boolean): Promise<{
        dryRun: boolean;
        productType: "SPOT" | "USDT-FUTURES";
        payload: {
            symbol: string;
            side: "buy" | "sell";
            price: string;
            size: string;
            force: "gtc";
            orderType: "limit";
        } | {
            tradeSide?: "open" | "close" | undefined;
            productType: typeof perpetual;
            marginCoin: string;
            marginMode: "isolated" | "crossed";
            symbol: string;
            side: "buy" | "sell";
            price: string;
            size: string;
            force: "gtc";
            orderType: "limit";
        };
        usdNotional: string;
        maxNotionalUsd: string;
        withinNotionalCap: boolean;
        openTrackedOrders: number;
        maxOpenOrders: number;
        withinOpenOrderCap: boolean;
        warnings: string[];
        allowed: boolean;
    } | {
        dryRun: boolean;
        order: {
            clientOid: string;
            productType: "SPOT" | "USDT-FUTURES";
            symbol: string;
            side: "buy" | "sell";
            price: string;
            size: string;
            status: "open" | "submitting" | "rejected" | "cancelPending" | "filled" | "cancelled";
            updatedAt: number;
            orderId?: string | undefined;
        };
    }>;
    cancel(clientOid: string, dryRun?: boolean): Promise<{
        dryRun: boolean;
        order: {
            clientOid: string;
            productType: "SPOT" | "USDT-FUTURES";
            symbol: string;
            side: "buy" | "sell";
            price: string;
            size: string;
            status: "open" | "submitting" | "rejected" | "cancelPending" | "filled" | "cancelled";
            updatedAt: number;
            orderId?: string | undefined;
        };
    }>;
}
