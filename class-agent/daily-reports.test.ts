import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildDailyReports, type ClassRow } from "./daily-reports";

test("reports are grouped by user and sorted by start time", () => {
  const row = (user_id: string, subject: string, start_time: string): ClassRow =>
    ({ user_id, subject, start_time, end_time: null, location: null });
  const reports = buildDailyReports([
    row("a", "Physics", "10:00:00"),
    row("b", "English", "08:00:00"),
    row("a", "Math", "08:30:00"),
  ]);
  assert.equal(reports.size, 2);
  assert.match(reports.get("a")!, /Math[\s\S]*Physics/);
  assert.doesNotMatch(reports.get("a")!, /English/);
  assert.doesNotMatch(reports.get("b")!, /Math|Physics/);
});

test("empty input produces no recipient", () => {
  assert.equal(buildDailyReports([]).size, 0);
});
