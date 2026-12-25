import { createHash, randomUUID } from "node:crypto";
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync, } from "node:fs";
import { join } from "node:path";
import lockfile from "proper-lockfile";
import { z } from "zod";
import { product, symbol, side, amount, ToolError } from "./schema.js";
const state = z.enum([
    "submitting",
    "rejected",
    "open",
    "cancelPending",
    "filled",
    "cancelled",
]);
const record = z.strictObject({
    clientOid: z.uuid(),
    productType: product,
    symbol,
    side,
    price: amount,
    size: amount,
    status: state,
    updatedAt: z.number().int().positive(),
    orderId: z.string().min(1).max(128).optional(),
});
export const active = (o) => o.status === "submitting" ||
    o.status === "open" ||
    o.status === "cancelPending";
const next = {
    submitting: ["open", "filled", "cancelled", "rejected"],
    rejected: [],
    open: ["cancelPending", "filled", "cancelled"],
    cancelPending: ["open", "cancelled", "filled"],
    filled: [],
    cancelled: [],
};
function valid(previous, row) {
    if (!previous)
        return row.status === "submitting" && row.orderId === undefined;
    return (next[previous.status].includes(row.status) &&
        previous.symbol === row.symbol &&
        previous.productType === row.productType &&
        previous.size === row.size &&
        previous.side === row.side &&
        previous.price === row.price &&
        (!previous.orderId || previous.orderId === row.orderId));
}
function checksum(previous, row) {
    return createHash("sha256")
        .update(previous)
        .update(JSON.stringify(row))
        .digest("hex");
}
export class Journal {
    directory;
    file;
    constructor(directory) {
        this.directory = directory;
        this.file = join(directory, "orders.jsonl");
    }
    read(name) {
        try {
            return readFileSync(name, "utf8");
        }
        catch (e) {
            if (e.code !== "ENOENT")
                throw e;
            return undefined;
        }
    }
    load() {
        const contents = this.read(this.file);
        const checkpoint = this.read(join(this.directory, "orders.head"));
        const rows = new Map();
        let reachedCheckpoint = checkpoint === undefined;
        let head = "";
        try {
            if (contents !== undefined && !contents.endsWith("\n"))
                throw new Error();
            for (const line of (contents ?? "").split("\n").slice(0, -1)) {
                const entry = JSON.parse(line);
                const row = record.parse(entry.order);
                if (!valid(rows.get(row.clientOid), row) ||
                    checksum(head, row) !== entry.hash)
                    throw new Error();
                head = entry.hash;
                if (head === checkpoint)
                    reachedCheckpoint = true;
                rows.set(row.clientOid, row);
            }
            if (!reachedCheckpoint)
                throw new Error();
        }
        catch {
            throw new ToolError("JOURNAL_CORRUPT", "Journal validation failed. Preserve the file and reconcile with the exchange.");
        }
        return { rows, head };
    }
    // The lock protects only local replay/check/append. No exchange I/O under the lease.
    async transaction(fn) {
        mkdirSync(this.directory, { recursive: true, mode: 0o700 });
        let release;
        try {
            release = await lockfile.lock(this.directory, {
                lockfilePath: join(this.directory, "orders.lock"),
                stale: 30000,
                retries: {
                    retries: 14,
                    minTimeout: 15,
                    maxTimeout: 350,
                    randomize: true,
                },
            });
        }
        catch {
            throw new ToolError("JOURNAL_LOCKED", "Journal lock unavailable. Retry after the current writer or stale lock expires.");
        }
        try {
            const { rows, head } = this.load();
            return fn(rows, (order) => {
                const row = record.parse(order);
                if (!valid(rows.get(row.clientOid), row))
                    throw new ToolError("ORDER_STATE_CHANGED", "Invalid journal state transition.");
                const hash = checksum(head, row);
                const fd = openSync(this.file, "a", 0o600);
                try {
                    writeFileSync(fd, JSON.stringify({ order: row, hash }) + "\n");
                    fsyncSync(fd);
                }
                finally {
                    closeSync(fd);
                }
                // A durable checkpoint detects removal of even a complete JSONL suffix.
                // After a crash the old checkpoint may still reference an earlier valid record.
                const temporary = join(this.directory, "orders.head.tmp");
                const checkpointFd = openSync(temporary, "w", 0o600);
                try {
                    writeFileSync(checkpointFd, hash);
                    fsyncSync(checkpointFd);
                }
                finally {
                    closeSync(checkpointFd);
                }
                renameSync(temporary, join(this.directory, "orders.head"));
                if (process.platform !== "win32") {
                    const dir = openSync(this.directory, "r");
                    try {
                        fsyncSync(dir);
                    }
                    finally {
                        closeSync(dir);
                    }
                }
            });
        }
        finally {
            await release();
        }
    }
    list() {
        return this.transaction((rows) => [...rows.values()]);
    }
    reserve(order, cap) {
        return this.transaction((rows, append) => {
            if ([...rows.values()].filter(active).length >= cap)
                throw new ToolError("MAX_OPEN_ORDERS", "Tracked open-order cap reached.");
            const row = {
                ...order,
                clientOid: randomUUID(),
                status: "submitting",
                updatedAt: Date.now(),
            };
            append(row);
            return row;
        });
    }
    transition(snapshot, status, orderId = snapshot.orderId) {
        return this.transaction((rows, append) => {
            const current = rows.get(snapshot.clientOid);
            // A concurrent status lookup can observe acceptance before the submit response.
            if (snapshot.status === "submitting" &&
                status === "open" &&
                current?.orderId === orderId &&
                orderId &&
                current)
                return current;
            if (!current ||
                current.status !== snapshot.status ||
                current.updatedAt !== snapshot.updatedAt)
                throw new ToolError("ORDER_STATE_CHANGED", "Order state changed. Read the journal before retrying.");
            const row = {
                ...current,
                status,
                orderId,
                updatedAt: Math.max(Date.now(), current.updatedAt + 1),
            };
            append(row);
            return row;
        });
    }
}
