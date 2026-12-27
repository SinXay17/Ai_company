import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createChangeInboxWriter, type InboxSnapshot } from "./change-inbox";
import { buildScheduleReports, type ScheduleRow, type OverrideRow, type NoteRow } from "./daily-reports";
import { includeUpcomingChanges } from "./upcoming-changes";
import { deliverReports } from "./inbox-delivery";

const day = "2026-12-28";
const row: ScheduleRow = { id: "s", user_id: "a", subject: "Math", day_of_week: 1,
  start_time: "08:00:00", end_time: null, location: null };

function memory() {
  const rows: Array<InboxSnapshot & { user: string }> = [];
  let fail = false;
  const storage = {
    async latest(user: string, titles: string[]) {
      return [...rows].reverse().find(r => r.user === user && titles.includes(r.title)) ?? null;
    },
    async insert(user: string, title: string, body: string) {
      if (fail) { fail = false; throw new Error("simulated"); }
      rows.push({ user, title, body });
    },
  };
  return { rows, storage, failNext() { fail = true; } };
}

test("unchanged reports skip across runs; users and dates remain separate", async () => {
  const db = memory();
  const write = () => createChangeInboxWriter(db.storage);
  assert.equal(await write()("a", "first", day), "sent");
  assert.equal(await write()("a", "first", day), "skipped");
  assert.equal(await write()("b", "first", day), "sent");
  assert.equal(await write()("a", "first", "2026-12-29"), "sent");
  assert.equal(db.rows.length, 3);
});

test("move, cancel, homework and notes produce updates including reversions", async () => {
  const db = memory();
  const write = createChangeInboxWriter(db.storage);
  const move: OverrideRow = { id: "m", user_id: "a", subject: "Math", action: "move",
    original_date: day, new_date: "2026-12-29", created_at: day };
  const cancel = { ...move, action: "cancel", new_date: null };
  const note: NoteRow = { id: "n", user_id: "a", note_date: day, kind: "homework",
    content: "Exercises", created_at: day };
  for (const [changes, notes] of [[[], []], [[move], []], [[cancel], []], [[cancel], [note]], [[], []]] as
    Array<[OverrideRow[], NoteRow[]]>) {
    const body = buildScheduleReports(day, [row], changes, notes).get("a")!;
    assert.equal(await write("a", body, day), "sent");
    assert.equal(await write("a", body, day), "skipped");
  }
  assert.equal(db.rows.length, 5);
  assert.match(db.rows[1]!.title, /ປ່ຽນແປງ/);
  assert.match(db.rows[3]!.body, /Exercises/);
  assert.equal(db.rows[0]!.body, db.rows[4]!.body);
});

test("overlapping calls in one writer coalesce; failed insert retries", async () => {
  const db = memory();
  const write = createChangeInboxWriter(db.storage);
  db.failNext();
  await assert.rejects(write("a", "first", day));
  assert.deepEqual(await Promise.all([write("a", "first", day), write("a", "first", day)]),
    ["sent", "skipped"]);
  assert.equal(db.rows.length, 1);
});

test("future homework and weekly schedule edits update only the owner", async () => {
  const db = memory();
  const write = createChangeInboxWriter(db.storage);
  const report = (schedule: ScheduleRow[], notes: NoteRow[]) => {
    const reports = buildScheduleReports(day, schedule, [], notes);
    includeUpcomingChanges(day, reports, schedule, [], notes);
    return reports;
  };
  const other = { ...row, id: "b", user_id: "b" };
  const initial = report([row, other], []);
  await write("a", initial.get("a")!, day);
  await write("b", initial.get("b")!, day);
  const homework: NoteRow = { id: "n", user_id: "a", note_date: "2026-12-30",
    kind: "homework", content: "Future exercises", created_at: day };
  const next = report([{ ...row, day_of_week: 2 }, other], [homework]);
  assert.equal(await write("a", next.get("a")!, day), "sent");
  assert.equal(await write("b", next.get("b")!, day), "skipped");
  assert.match(next.get("a")!, /Future exercises/);
});

test("failed Discord delivery can retry without duplicating inbox", async () => {
  const db = memory();
  const write = createChangeInboxWriter(db.storage);
  const reports = new Map([["a", "Math"]]);
  let delivered = false;
  let attempts = 0;
  const send = async () => {
    if (++attempts === 1) throw new Error("simulated");
    delivered = true;
  };
  const first = await deliverReports(reports, day, write, send, !delivered);
  assert.equal(first.discord, "failed");
  const retry = await deliverReports(reports, day, write, send, !delivered);
  assert.equal(retry.discord, "sent");
  assert.equal(retry.inbox.skipped, 1);
  const repeated = await deliverReports(reports, day, write, send, !delivered);
  assert.equal(repeated.discord, "skipped");
  assert.equal(attempts, 2);
  assert.equal(db.rows.length, 1);
});
