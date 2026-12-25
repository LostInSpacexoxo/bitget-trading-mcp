import { active, Journal } from "./journal.js";
import { decimal, D, roundOrder } from "./math.js";
import { MarketData, matching, perpetual } from "./market.js";
import { ToolError } from "./schema.js";
// These Bitget response codes expressly reject the quantity, price or balance.
const placementRejections = new Set([
    "43005",
    "43006",
    "43007",
    "43008",
    "43009",
    "43010",
    "43011",
    "43012",
    "43027",
    "43028",
]);
async function pages(load) {
    const result = [];
    const seen = new Set();
    let cursor;
    for (;;) {
        const page = await load(cursor);
        result.push(...page.rows);
        if (page.rows.length < 100)
            return result;
        cursor = page.cursor ?? page.rows.at(-1)?.orderId;
        if (!cursor || seen.has(cursor))
            throw new ToolError("INVALID_PAGE", "Open-order pagination failed to advance.");
        seen.add(cursor);
    }
}
export class Trading {
    sdk;
    config;
    market;
    journal;
    constructor(sdk, config) {
        this.sdk = sdk;
        this.config = config;
        this.market = new MarketData(sdk);
        this.journal = new Journal(config.journal);
    }
    credentials() {
        if (!this.config.credentials)
            throw new ToolError("CREDENTIALS_REQUIRED", "Set BITGET_API_KEY, BITGET_API_SECRET and BITGET_API_PASSPHRASE.");
    }
    live() {
        if (!this.config.live)
            throw new ToolError("LIVE_DISABLED", "Enable live writes with --live or BITGET_MCP_LIVE=1.");
        this.credentials();
    }
    async account() {
        this.credentials();
        const productType = perpetual;
        const futuresOrders = (status) => pages(async (idLessThan) => {
            const { data } = await this.sdk.getFuturesOpenOrders({
                productType,
                status,
                idLessThan,
                limit: "100",
            });
            return { rows: data.entrustedList ?? [], cursor: data.endId };
        });
        const [spot, futures, positions, spotOrders, live, partial] = await Promise.all([
            this.sdk.getSpotAccountAssets(),
            this.sdk.getFuturesAccountAssets({ productType }),
            this.sdk.getFuturesPositions({ productType }),
            pages(async (idLessThan) => ({
                rows: (await this.sdk.getSpotOpenOrders({ idLessThan, limit: "100" }))
                    .data,
            })),
            futuresOrders("live"),
            futuresOrders("partially_filled"),
        ]);
        return {
            balances: { spot: spot.data, futures: futures.data },
            positions: positions.data,
            openOrders: {
                spot: spotOrders,
                futures: [
                    ...new Map([...live, ...partial].map((r) => [r.orderId, r])).values(),
                ],
            },
        };
    }
    async round(input) {
        if (input.productType === "SPOT" && (input.marginMode || input.tradeSide))
            throw new ToolError("INVALID_ORDER", "marginMode and tradeSide apply only to futures.");
        const market = matching(await this.market.markets(input.productType, input.symbol), input.symbol);
        const rounded = roundOrder(market, input);
        let fxAsk = new D(1), fxBid = new D(1);
        if (market.quoteCoin !== "USDT") {
            if (!/^[A-Z0-9]+$/.test(market.quoteCoin))
                throw new ToolError("VALUATION_UNAVAILABLE", "Invalid quote currency.");
            const fx = await this.market.ticker("SPOT", market.quoteCoin + "USDT");
            fxAsk = decimal(fx.ask);
            fxBid = decimal(fx.bid);
        }
        const usd = new D(rounded.quoteNotional).mul(fxAsk);
        if (new D(rounded.quoteNotional).mul(fxBid).lt(market.minNotionalUsd))
            rounded.warnings.push("BELOW_MIN_NOTIONAL");
        return {
            ...rounded,
            market,
            usdNotional: usd.toFixed(),
            quoteToUsdt: fxAsk.toFixed(),
        };
    }
    async preview(input) {
        const r = await this.round(input);
        const openTrackedOrders = (await this.journal.list()).filter(active).length;
        const { symbol, side } = input;
        const common = {
            symbol,
            side,
            price: r.price,
            size: r.size,
            force: "gtc",
            orderType: "limit",
        };
        const payload = input.productType === "SPOT"
            ? common
            : {
                ...common,
                productType: perpetual,
                marginCoin: "USDT",
                marginMode: input.marginMode ?? "isolated",
                ...(input.tradeSide ? { tradeSide: input.tradeSide } : {}),
            };
        const withinNotionalCap = new D(r.usdNotional).lte(this.config.maxNotionalUsd);
        const withinOpenOrderCap = openTrackedOrders < this.config.maxOpenOrders;
        return {
            dryRun: true,
            productType: input.productType,
            payload,
            usdNotional: r.usdNotional,
            maxNotionalUsd: this.config.maxNotionalUsd,
            withinNotionalCap,
            openTrackedOrders,
            maxOpenOrders: this.config.maxOpenOrders,
            withinOpenOrderCap,
            warnings: r.warnings,
            allowed: r.warnings.length === 0 && withinNotionalCap && withinOpenOrderCap,
        };
    }
    // Release capacity only on a matching, positively identified terminal order.
    async refresh(row, retryCancel = false) {
        const { symbol, clientOid, productType } = row;
        let found;
        try {
            if (productType === "SPOT") {
                found = (await this.sdk.getSpotOrder({ clientOid })).data.find((r) => r.clientOid === clientOid);
            }
            else {
                const r = (await this.sdk.getFuturesOrder({ productType, clientOid, symbol })).data;
                found = { ...r, status: r.state };
            }
        }
        catch {
            return row;
        }
        if (!found ||
            found.symbol !== symbol ||
            found.clientOid !== clientOid ||
            !found.orderId ||
            (row.orderId && row.orderId !== found.orderId))
            return row;
        let status;
        switch (found.status) {
            case "filled":
                status = "filled";
                break;
            case "canceled":
            case "cancelled":
                status = "cancelled";
                break;
            case "live":
            case "new":
            case "partially_filled":
                if (row.status === "cancelPending" && !retryCancel)
                    return row;
                status = "open";
                break;
            default:
                return row;
        }
        return status === row.status
            ? row
            : this.journal.transition(row, status, found.orderId);
    }
    async place(input, dryRun = true) {
        if (dryRun === false)
            this.live();
        const view = await this.preview(input);
        if (dryRun !== false)
            return view;
        if (view.warnings.length)
            throw new ToolError("INVALID_ORDER", "Rounded order violates instrument rules.", { warnings: view.warnings });
        if (!view.withinNotionalCap)
            throw new ToolError("MAX_NOTIONAL_USD", "Rounded USD notional exceeds the cap.");
        if (!view.withinOpenOrderCap) {
            for (const row of (await this.journal.list()).filter(active))
                await this.refresh(row);
        }
        const { price, size } = view.payload;
        const row = await this.journal.reserve({
            productType: input.productType,
            symbol: input.symbol,
            side: input.side,
            price,
            size,
        }, this.config.maxOpenOrders);
        const { clientOid } = row;
        let orderId;
        try {
            const payload = view.payload;
            const { data } = "productType" in payload
                ? await this.sdk.futuresSubmitOrder({ ...payload, clientOid })
                : await this.sdk.spotSubmitOrder({ ...payload, clientOid });
            if (!data?.orderId || data.clientOid !== clientOid)
                throw new Error();
            orderId = data.orderId;
        }
        catch (e) {
            const code = e?.body?.code;
            if (typeof code === "string" && placementRejections.has(code)) {
                await this.journal.transition(row, "rejected");
                throw new ToolError("ORDER_REJECTED", "Bitget rejected the limit order.", { clientOid, exchangeCode: code });
            }
            throw new ToolError("SUBMISSION_UNCONFIRMED", "Placement outcome is unconfirmed. The reservation still counts toward the cap.", { clientOid });
        }
        return {
            dryRun: false,
            order: await this.journal.transition(row, "open", orderId),
        };
    }
    async cancel(clientOid, dryRun = true) {
        if (dryRun === false)
            this.live();
        let row = (await this.journal.list()).find((o) => o.clientOid === clientOid);
        if (!row)
            throw new ToolError("UNTRACKED_ORDER", "Client order ID is absent from this journal.");
        if (!active(row))
            throw new ToolError("ORDER_TERMINAL", "Tracked order is already terminal.");
        if (dryRun !== false)
            return { dryRun: true, order: row };
        if (row.status !== "open")
            row = await this.refresh(row, true);
        if (!active(row))
            return { dryRun: false, order: row };
        if (row.status !== "open")
            throw new ToolError("ORDER_UNCONFIRMED", "Order status is unconfirmed. Reconcile this client order ID before retrying.", { clientOid });
        const pending = await this.journal.transition(row, "cancelPending");
        const { symbol, productType } = pending;
        try {
            const { data } = productType === "SPOT"
                ? await this.sdk.spotCancelOrder({ symbol, clientOid })
                : await this.sdk.futuresCancelOrder({
                    productType,
                    symbol,
                    marginCoin: "USDT",
                    clientOid,
                });
            if (data?.clientOid !== clientOid || data.orderId !== row.orderId)
                throw new Error();
        }
        catch {
            throw new ToolError("CANCEL_UNCONFIRMED", "Cancellation outcome is unconfirmed. The order remains tracked.", { clientOid });
        }
        // An acknowledgement may precede the terminal status on Bitget.
        return { dryRun: false, order: await this.refresh(pending) };
    }
}
