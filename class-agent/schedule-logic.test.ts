import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  buildScheduleReports, laosDate, type ScheduleRow, type OverrideRow, type NoteRow,
} from "./daily-reports";

// 2026-12-28 is Monday, 2026-12-29 is Tuesday.
const monday = "2026-12-28";
const tuesday = "2026-12-29";
const schedule = (user_id: string, subject: string, day_of_week: number, start_time = "08:00:00"): ScheduleRow =>
  ({ id: user_id + subject + day_of_week, user_id, subject, day_of_week, start_time, end_time: null, location: null });
const change = (user_id: string, subject: string, action: string, original_date: string,
  new_date: string | null, id = "1", created_at = "2026-12-27T00:00:00Z"): OverrideRow =>
  ({ id, user_id, subject, action, original_date, new_date, created_at });
const note = (user_id: string, kind: string, content: string, note_date = monday): NoteRow =>
  ({ id: content, user_id, kind, content, note_date, created_at: "2026-12-27T00:00:00Z" });

test("Laos date changes at local midnight", () => {
  assert.equal(laosDate(new Date("2026-12-27T16:59:59Z")), "2026-12-27");
  assert.equal(laosDate(new Date("2026-12-27T17:00:00Z")), monday);
});

test("cancel applies only to the matching user, subject and date", () => {
  const rows = [schedule("a", "Math", 1), schedule("b", "Math", 1), schedule("a", "Physics", 1)];
  const changes = [change("a", "Math", "cancel", monday, null)];
  const reports = buildScheduleReports(monday, rows, changes, []);
  assert.match(reports.get("a")!, /ຍົກເລີກ: Math/);
  assert.doesNotMatch(reports.get("a")!, /\d{2}:\d{2}.*Math/);
  assert.match(reports.get("a")!, /Physics/);
  assert.match(reports.get("b")!, /\d{2}:\d{2}.*Math/);
  assert.match(buildScheduleReports("2027-01-04", rows, changes, []).get("a")!, /\d{2}:\d{2}.*Math/);
});

test("move removes original occurrence and adds it to destination with original time", () => {
  const rows = [schedule("a", "Math", 1, "09:30:00"), schedule("a", "English", 2, "08:00:00")];
  const changes = [change("a", "Math", "move", monday, tuesday)];
  const from = buildScheduleReports(monday, rows, changes, []).get("a")!;
  const to = buildScheduleReports(tuesday, rows, changes, []).get("a")!;
  assert.doesNotMatch(from, /\d{2}:\d{2}.*Math/);
  assert.match(from, /ຍ້າຍ Math/);
  assert.match(to, /09:30 - Math/);
  assert.match(to, /English[\s\S]*Math/);
  assert.match(to, /ຍ້າຍມາຈາກ 2026-12-28/);
});

test("latest override wins even when an earlier move targeted today", () => {
  const rows = [schedule("a", "Math", 1)];
  const changes = [
    change("a", "Math", "move", monday, tuesday),
    change("a", "Math", "cancel", monday, null, "2", "2026-12-27T01:00:00Z"),
  ];
  assert.doesNotMatch(buildScheduleReports(tuesday, rows, changes, []).get("a")!, /\d{2}:\d{2}.*Math/);
  assert.match(buildScheduleReports(monday, rows, changes, []).get("a")!, /ຍົກເລີກ: Math/);
});

test("homework and notes are included only for their date and owner", () => {
  const reports = buildScheduleReports(monday, [schedule("a", "Math", 1)], [], [
    note("a", "homework", "Exercises"), note("a", "note", "Bring book"),
    note("b", "note", "Private"), note("a", "note", "Tomorrow", tuesday),
  ]);
  assert.match(reports.get("a")!, /ການບ້ານ: Exercises/);
  assert.match(reports.get("a")!, /ໝາຍເຫດ: Bring book/);
  assert.doesNotMatch(reports.get("a")!, /Private|Tomorrow/);
  assert.doesNotMatch(reports.get("b")!, /Math|Exercises/);
  assert.match(reports.get("b")!, /Private/);
});

test("legacy date-only cancel note cancels the day for its owner", () => {
  const reports = buildScheduleReports(monday, [schedule("a", "Math", 1), schedule("b", "Math", 1)], [],
    [note("a", "cancel", "Holiday")]);
  assert.doesNotMatch(reports.get("a")!, /\d{2}:\d{2}/);
  assert.match(reports.get("a")!, /Holiday/);
  assert.match(reports.get("b")!, /\d{2}:\d{2}.*Math/);
});

test("unmatched moves do not create classes and empty inputs have no recipients", () => {
  assert.equal(buildScheduleReports(monday, [], [], []).size, 0);
  const reports = buildScheduleReports(tuesday, [schedule("a", "Math", 1)],
    [change("b", "Math", "move", monday, tuesday)], []);
  assert.doesNotMatch(reports.get("a")!, /\d{2}:\d{2}/);
  assert.equal(reports.has("b"), false);
});
