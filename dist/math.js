import { Decimal } from "decimal.js";
import { ToolError } from "./schema.js";
// Inputs are limited to 40 characters. Preserve products of price, size and FX rate.
export const D = Decimal.clone({ precision: 180 });
export function decimal(value, allowZero = false) {
    const n = new D(value);
    if (!n.isFinite() || n.lt(0) || (!allowZero && n.isZero()))
        throw new ToolError("INVALID_MARKET_DATA", "Expected a finite positive market quantity.");
    return n;
}
export function roundOrder(m, order) {
    const tick = decimal(m.tickSize), lot = decimal(m.sizeStep);
    const ticks = decimal(order.price).div(tick);
    const price = (order.side === "buy" ? ticks.floor() : ticks.ceil()).mul(tick);
    const size = decimal(order.size).div(lot).floor().mul(lot);
    const warnings = [];
    if (price.isZero())
        warnings.push("ZERO_PRICE");
    if (size.isZero() || size.lt(decimal(m.minOrderSize, true)))
        warnings.push("BELOW_MIN_SIZE");
    if (m.status !== (m.productType === "SPOT" ? "online" : "normal"))
        warnings.push("MARKET_INACTIVE");
    return {
        price: price.toFixed(),
        size: size.toFixed(),
        quoteNotional: price.mul(size).toFixed(),
        warnings,
    };
}
export function spread(bid, ask) {
    const b = decimal(bid), a = decimal(ask);
    if (a.lt(b))
        throw new ToolError("INVALID_MARKET_DATA", "Crossed order book.");
    const mid = a.plus(b).div(2);
    return {
        mid: mid.toFixed(),
        spreadBps: a.minus(b).div(mid).mul(10000).toDP(12).toFixed(),
    };
}
function depth(rows, ascending, limit) {
    let base = new D(0), quote = new D(0);
    return rows
        .map(([p, s]) => ({ price: decimal(p), size: decimal(s) }))
        .sort((a, b) => (ascending ? a.price.cmp(b.price) : b.price.cmp(a.price)))
        .slice(0, limit)
        .map(({ price, size }) => {
        base = base.plus(size);
        quote = quote.plus(price.mul(size));
        return {
            price: price.toFixed(),
            size: size.toFixed(),
            cumulativeBase: base.toFixed(),
            cumulativeQuote: quote.toFixed(),
        };
    });
}
export function orderBook(bids, asks, limit) {
    const b = depth(bids, false, limit), a = depth(asks, true, limit);
    return {
        bids: b,
        asks: a,
        ...(b.length && a.length
            ? spread(b[0].price, a[0].price)
            : { mid: null, spreadBps: null }),
    };
}
export function slippage(book, side, unit, amount) {
    let remaining = decimal(amount), base = new D(0), quote = new D(0);
    for (const row of side === "buy" ? book.asks : book.bids) {
        const p = new D(row.price), s = new D(row.size);
        const taken = D.min(remaining, unit === "base" ? s : p.mul(s));
        base = base.plus(unit === "base" ? taken : taken.div(p));
        quote = quote.plus(unit === "quote" ? taken : taken.mul(p));
        remaining = remaining.minus(taken);
        if (remaining.isZero())
            break;
    }
    const vwap = base.gt(0) ? quote.div(base) : null;
    const impact = vwap && book.mid
        ? vwap
            .minus(book.mid)
            .div(book.mid)
            .mul(side === "buy" ? 10000 : -10000)
        : null;
    return {
        unit,
        filledBase: base.toFixed(),
        filledQuote: quote.toFixed(),
        vwap: vwap?.toDP(24).toFixed() ?? null,
        impactBps: impact?.toDP(12).toFixed() ?? null,
        remainingDemand: remaining.toFixed(),
    };
}
