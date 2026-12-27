import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createDailyInboxWriter, deliverReports } from "./inbox-delivery";
const inboxView = import("../office-web/src/inbox-view.js");

const date = "2026-12-28";

function memoryInbox() {
  const rows = new Map<string, string>();
  const writer = createDailyInboxWriter({
    async exists(user, title) { return rows.has(JSON.stringify([user, title])); },
    async insert(user, title, body) {
      const key = JSON.stringify([user, title]);
      assert.equal(rows.has(key), false);
      rows.set(key, body);
    },
  });
  return { rows, writer };
}

test("inbox delivers per user", async () => {
  const { rows, writer } = memoryInbox();
  const result = await deliverReports(new Map([["a", "Math"]]), date, writer);
  assert.deepEqual(result.inbox, { sent: 1, skipped: 0, failed: 0 });
  assert.deepEqual(result.errors, []);
  assert.equal(rows.size, 1);
});

test("one inbox failure does not stop other recipients", async () => {
  const { rows, writer } = memoryInbox();
  const result = await deliverReports(new Map([["a", "Math"], ["b", "English"]]), date,
    async (user, body, day) => {
      if (user === "a") throw new Error("simulated failure");
      return writer(user, body, day);
    });
  assert.deepEqual(result.inbox, { sent: 1, skipped: 0, failed: 1 });
  assert.equal(result.errors.length, 1);
  assert.deepEqual([...rows.values()], ["English"]);
});


test("repeated and concurrent calls through one writer skip duplicates", async () => {
  const { rows, writer } = memoryInbox();
  const results = await Promise.all([writer("a", "first", date), writer("a", "second", date)]);
  assert.deepEqual(results, ["sent", "skipped"]);
  assert.equal(await writer("a", "third", date), "skipped");
  assert.equal(await writer("b", "other user", date), "sent");
  assert.equal(await writer("a", "next day", "2026-12-29"), "sent");
  assert.equal(rows.size, 3);
});

test("a failed insert can be retried", async () => {
  let attempts = 0;
  const writer = createDailyInboxWriter({
    async exists() { return false; },
    async insert() { if (++attempts === 1) throw new Error("simulated failure"); },
  });
  await assert.rejects(writer("a", "Math", date));
  assert.equal(await writer("a", "Math", date), "sent");
});

test("empty inbox snapshot", async () => {
  const { loadInboxSnapshot } = await inboxView;
  assert.deepEqual(await loadInboxSnapshot(async () => [], async () => 0), { rows: [], unread: 0 });
});

test("mark as read refreshes the unread count after a successful update", async () => {
  const { loadInboxSnapshot, markReadAndRefresh } = await inboxView;
  const rows = [{ read_at: null as string | null }, { read_at: null as string | null }];
  let snapshot = await loadInboxSnapshot(async () => [...rows], async () => rows.filter(r => !r.read_at).length);
  await markReadAndRefresh(async () => { rows[0]!.read_at = date; }, async () => {
    snapshot = await loadInboxSnapshot(async () => [...rows], async () => rows.filter(r => !r.read_at).length);
  });
  assert.equal(snapshot.unread, 1);
  let refreshed = false;
  await assert.rejects(markReadAndRefresh(async () => { throw new Error("simulated failure"); },
    async () => { refreshed = true; }));
  assert.equal(refreshed, false);
});
