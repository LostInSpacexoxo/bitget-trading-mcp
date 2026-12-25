import { z } from "zod";
export declare const product: z.ZodEnum<{
    SPOT: "SPOT";
    "USDT-FUTURES": "USDT-FUTURES";
}>;
export type Product = z.infer<typeof product>;
export declare const symbol: z.ZodString;
export declare const side: z.ZodEnum<{
    buy: "buy";
    sell: "sell";
}>;
export declare const amount: z.ZodString;
export declare const instrument: {
    productType: z.ZodEnum<{
        SPOT: "SPOT";
        "USDT-FUTURES": "USDT-FUTURES";
    }>;
    symbol: z.ZodString;
};
export declare const order: {
    side: z.ZodEnum<{
        buy: "buy";
        sell: "sell";
    }>;
    price: z.ZodString;
    size: z.ZodString;
    marginMode: z.ZodOptional<z.ZodEnum<{
        isolated: "isolated";
        crossed: "crossed";
    }>>;
    tradeSide: z.ZodOptional<z.ZodEnum<{
        open: "open";
        close: "close";
    }>>;
    productType: z.ZodEnum<{
        SPOT: "SPOT";
        "USDT-FUTURES": "USDT-FUTURES";
    }>;
    symbol: z.ZodString;
};
export declare const orderSchema: z.ZodObject<{
    side: z.ZodEnum<{
        buy: "buy";
        sell: "sell";
    }>;
    price: z.ZodString;
    size: z.ZodString;
    marginMode: z.ZodOptional<z.ZodEnum<{
        isolated: "isolated";
        crossed: "crossed";
    }>>;
    tradeSide: z.ZodOptional<z.ZodEnum<{
        open: "open";
        close: "close";
    }>>;
    productType: z.ZodEnum<{
        SPOT: "SPOT";
        "USDT-FUTURES": "USDT-FUTURES";
    }>;
    symbol: z.ZodString;
}, z.core.$strict>;
export type Order = z.infer<typeof orderSchema>;
export declare const levels: z.ZodDefault<z.ZodNumber>;
export declare const intervals: readonly ["1m", "5m", "15m", "30m", "1H", "4H", "6H", "12H", "1D", "3D", "1W", "1M"];
export type Interval = (typeof intervals)[number];
export declare class ToolError extends Error {
    readonly code: string;
    readonly details: Record<string, unknown>;
    constructor(code: string, message: string, details?: Record<string, unknown>);
}
