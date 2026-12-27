import { strict as assert } from "node:assert";
import { test } from "node:test";
import { runClassCycle, type ScheduleInputs } from "../supabase/functions/_shared/class-scheduler/run-cycle";
import { createChangeInboxWriter, type InboxSnapshot } from "./change-inbox";

const date = "2026-12-28";
const schedule: ScheduleInputs["schedule"] = [
  { id: "1", user_id: "a", day_of_week: 1, subject: "Math", start_time: "08:00:00", end_time: null, location: null },
  { id: "2", user_id: "b", day_of_week: 1, subject: "English", start_time: "09:00:00", end_time: null, location: null },
];

test("scheduler cycle delivers, skips, retries and handles deleted schedules", async () => {
  const rows: Array<InboxSnapshot & { user: string }> = [];
  let inputs: ScheduleInputs = { schedule, overrides: [], notes: [] };
  let failUser = "b";
  const writeInbox = createChangeInboxWriter({
    async latest(user, titles) {
      return [...rows].reverse().find(row => row.user === user && titles.includes(row.title)) ?? null;
    },
    async insert(user, title, body) {
      if (user === failUser) throw new Error("simulated");
      rows.push({ user, title, body });
    },
  });
  const cycle = () => runClassCycle(date, {
    loadInputs: async () => inputs,
    previousRecipients: async () => rows.map(row => row.user),
    writeInbox,
  });
  assert.deepEqual((await cycle()).inbox, { sent: 1, skipped: 0, failed: 1 });
  failUser = "";
  assert.deepEqual((await cycle()).inbox, { sent: 1, skipped: 1, failed: 0 });
  assert.deepEqual((await cycle()).inbox, { sent: 0, skipped: 2, failed: 0 });
  inputs = {
    schedule: [schedule[0]!],
    overrides: [{ id: "m", user_id: "a", subject: "Math", action: "move",
      original_date: date, new_date: "2026-12-29", created_at: date }],
    notes: [{ id: "n", user_id: "a", note_date: date, kind: "homework", content: "Exercises", created_at: date }],
  };
  assert.deepEqual((await cycle()).inbox, { sent: 2, skipped: 0, failed: 0 });
  assert.match(rows.filter(row => row.user === "a").at(-1)!.body, /Exercises/);
  assert.match(rows.filter(row => row.user === "b").at(-1)!.body, /ບໍ່ມີຄາບຮຽນ/);
  assert.deepEqual((await cycle()).inbox, { sent: 0, skipped: 2, failed: 0 });
});

test("a failed input read does not write inbox", async () => {
  let writes = 0;
  await assert.rejects(runClassCycle(date, {
    loadInputs: async () => { throw new Error("simulated read failure"); },
    previousRecipients: async () => [],
    writeInbox: async () => { writes++; return "sent"; },
  }));
  assert.equal(writes, 0);
});
