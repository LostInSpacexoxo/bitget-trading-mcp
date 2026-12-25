import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  writeFile,
  mkdir,
  utimes,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Journal } from "../dist/journal.js";

const order = {
  productType: "SPOT",
  symbol: "BTCUSDT",
  side: "buy",
  price: "12",
  size: "1",
};
test("stale lock recovery, checkpoint crash window and complete-record truncation", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "bitget-journal-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const lock = join(dir, "orders.lock");
  await mkdir(lock);
  const old = new Date(Date.now() - 60000);
  await utimes(lock, old, old);
  const journal = new Journal(dir);
  const first = await journal.reserve(order, 2);
  const file = join(dir, "orders.jsonl"),
    head = join(dir, "orders.head");
  const prefix = await readFile(file),
    firstHead = await readFile(head);
  const second = await journal.reserve(order, 2);
  const fullHead = await readFile(head);
  await writeFile(head, firstHead);
  assert.deepEqual(
    (await new Journal(dir).list()).map((x) => x.clientOid),
    [first.clientOid, second.clientOid],
  );
  await writeFile(head, fullHead);
  await writeFile(file, prefix);
  await assert.rejects(journal.list(), { code: "JOURNAL_CORRUPT" });
  await rm(file);
  await assert.rejects(journal.reserve(order, 2), { code: "JOURNAL_CORRUPT" });
});
