import { z } from "zod";

export const product = z.enum(["SPOT", "USDT-FUTURES"]);
export type Product = z.infer<typeof product>;
export const symbol = z.string().regex(/^[A-Z0-9]{2,40}$/);
export const side = z.enum(["buy", "sell"]);
export const amount = z
  .string()
  .max(40)
  .regex(/^\d+(\.\d+)?$/)
  .refine((v) => /[1-9]/.test(v), "Expected a positive decimal string");
export const instrument = { productType: product, symbol };
export const order = {
  ...instrument,
  side,
  price: amount,
  size: amount,
  marginMode: z.enum(["isolated", "crossed"]).optional(),
  tradeSide: z.enum(["open", "close"]).optional(),
};
export const orderSchema = z.strictObject(order);
export type Order = z.infer<typeof orderSchema>;
export const levels = z.number().int().min(1).max(50).default(15);
export const intervals = [
  "1m",
  "5m",
  "15m",
  "30m",
  "1H",
  "4H",
  "6H",
  "12H",
  "1D",
  "3D",
  "1W",
  "1M",
] as const;
export type Interval = (typeof intervals)[number];
export class ToolError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
