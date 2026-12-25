import { z } from "zod";
declare const state: z.ZodEnum<{
    open: "open";
    submitting: "submitting";
    rejected: "rejected";
    cancelPending: "cancelPending";
    filled: "filled";
    cancelled: "cancelled";
}>;
export type State = z.infer<typeof state>;
declare const record: z.ZodObject<{
    clientOid: z.ZodUUID;
    productType: z.ZodEnum<{
        SPOT: "SPOT";
        "USDT-FUTURES": "USDT-FUTURES";
    }>;
    symbol: z.ZodString;
    side: z.ZodEnum<{
        buy: "buy";
        sell: "sell";
    }>;
    price: z.ZodString;
    size: z.ZodString;
    status: z.ZodEnum<{
        open: "open";
        submitting: "submitting";
        rejected: "rejected";
        cancelPending: "cancelPending";
        filled: "filled";
        cancelled: "cancelled";
    }>;
    updatedAt: z.ZodNumber;
    orderId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type Tracked = z.infer<typeof record>;
type Reservation = Pick<Tracked, "productType" | "symbol" | "side" | "price" | "size">;
export declare const active: (o: Tracked) => boolean;
export declare class Journal {
    private readonly directory;
    private readonly file;
    constructor(directory: string);
    private read;
    private load;
    private transaction;
    list(): Promise<{
        clientOid: string;
        productType: "SPOT" | "USDT-FUTURES";
        symbol: string;
        side: "buy" | "sell";
        price: string;
        size: string;
        status: "open" | "submitting" | "rejected" | "cancelPending" | "filled" | "cancelled";
        updatedAt: number;
        orderId?: string | undefined;
    }[]>;
    reserve(order: Reservation, cap: number): Promise<{
        clientOid: string;
        productType: "SPOT" | "USDT-FUTURES";
        symbol: string;
        side: "buy" | "sell";
        price: string;
        size: string;
        status: "open" | "submitting" | "rejected" | "cancelPending" | "filled" | "cancelled";
        updatedAt: number;
        orderId?: string | undefined;
    }>;
    transition(snapshot: Tracked, status: State, orderId?: string | undefined): Promise<{
        clientOid: string;
        productType: "SPOT" | "USDT-FUTURES";
        symbol: string;
        side: "buy" | "sell";
        price: string;
        size: string;
        status: "open" | "submitting" | "rejected" | "cancelPending" | "filled" | "cancelled";
        updatedAt: number;
        orderId?: string | undefined;
    }>;
}
export {};
