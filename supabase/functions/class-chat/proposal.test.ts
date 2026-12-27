import { strict as assert } from "node:assert";
import { test } from "node:test";
import { checkProposal, laosCalendar, type Proposal, type Row } from "../_shared/class-proposal";
import { createConfirmation, resolveChat, withChatTimeout } from "../../../office-web/src/class-chat-flow";

const calendar = laosCalendar(14, Date.parse("2026-12-27T17:00:00Z"));
const rows: Row[] = [
  { subject: "Math", day_of_week: 1, start_time: "08:00", end_time: null, location: null },
  { subject: "English", day_of_week: 2, start_time: "09:00", end_time: null, location: null },
];
const base: Proposal = {
  intent: "cancel", subject: "Math", scope: "none", date: "2026-12-28",
  to_date: null, from_day_of_week: null, to_day_of_week: null, message: "ຢຸດຮຽນ",
};
const valid = (p: Proposal) => checkProposal(p, rows, calendar).ok;

test("Laos calendar uses local midnight and correct weekdays", () => {
  assert.equal(calendar[0]?.date, "2026-12-28");
  assert.equal(calendar[0]?.day_of_week, 1);
  assert.equal(laosCalendar(1, Date.parse("2026-12-27T16:59:59Z"))[0]?.date, "2026-12-27");
});
test("cancel requires the exact subject and its scheduled date", () => {
  assert.equal(valid(base), true);
  assert.equal(valid({ ...base, subject: "Unknown" }), false);
  assert.equal(valid({ ...base, date: "2026-12-29" }), false);
  assert.equal(valid({ ...base, date: "2027-02-01" }), false);
});
test("move once requires both calendar dates and a matching original class", () => {
  const move: Proposal = { ...base, intent: "move", scope: "once", to_date: "2026-12-30" };
  assert.equal(valid(move), true);
  assert.equal(valid({ ...move, to_date: null }), false);
  assert.equal(valid({ ...move, to_date: move.date }), false);
  assert.equal(valid({ ...move, date: "2026-12-29" }), false);
});
test("permanent move requires distinct weekdays and a unique source", () => {
  const move: Proposal = { ...base, intent: "move", scope: "permanent", date: null,
    from_day_of_week: 1, to_day_of_week: 3 };
  assert.equal(valid(move), true);
  assert.equal(valid({ ...move, to_day_of_week: 1 }), false);
  assert.equal(valid({ ...move, from_day_of_week: null }), false);
  assert.equal(checkProposal(move, [...rows, rows[0]!], calendar).ok, false);
});
test("homework, note, question, unclear and ask_back require a message", () => {
  for (const intent of ["homework", "note", "question", "unclear", "ask_back"] as const) {
    assert.equal(valid({ ...base, intent, message: "ລາຍລະອຽດ" }), true);
    assert.equal(valid({ ...base, intent, message: " " }), false);
  }
});
test("mock Gemini timeout uses fallback without saving", async () => {
  let aborted = false;
  const result = await resolveChat("homework exercises", () =>
    withChatTimeout(new Promise<Proposal>(() => {}), 5, () => { aborted = true; }));
  assert.equal(aborted, true);
  assert.equal(result.fallback, true);
  assert.equal(result.proposal.intent, "homework");
  assert.equal(result.proposal.message, "homework exercises");
});
test("fallback schedule changes ask for details and mock errors fall back", async () => {
  const result = await resolveChat("cancel Math", async () => { throw new Error("timeout"); });
  assert.equal(result.proposal.intent, "ask_back");
  const move = await resolveChat("move Math", async () => null);
  assert.equal(move.proposal.intent, "ask_back");
  const ai = await resolveChat("hello", async () => ({ ...base, intent: "ask_back", message: "ວັນໃດ?" }));
  assert.equal(ai.fallback, false);
});
test("card cancel never saves and prevents later confirmation", async () => {
  let saves = 0;
  const card = createConfirmation(async () => { saves++; });
  assert.equal(card.cancel(), true);
  assert.equal(await card.confirm(), false);
  assert.equal(saves, 0);
});
test("card saves only on confirm and ignores concurrent or repeated clicks", async () => {
  let saves = 0;
  let finish!: () => void;
  const card = createConfirmation(() => { saves++; return new Promise<void>((resolve) => { finish = resolve; }); });
  assert.equal(saves, 0);
  const first = card.confirm();
  assert.equal(await card.confirm(), false);
  assert.equal(card.cancel(), false);
  finish();
  assert.equal(await first, true);
  assert.equal(await card.confirm(), false);
  assert.equal(saves, 1);
});
test("failed save can be retried", async () => {
  let attempts = 0;
  const card = createConfirmation(async () => { if (++attempts === 1) throw new Error("failed"); });
  await assert.rejects(card.confirm());
  assert.equal(await card.confirm(), true);
});

