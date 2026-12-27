export type CalendarDay = { date: string; day_of_week: number; name: string };
export type Row = { subject: string; location: string | null; day_of_week: number; start_time: string; end_time: string | null };

const INTENTS = ["ask_back", "move", "cancel", "homework", "note", "question", "unclear"] as const;
export type Intent = (typeof INTENTS)[number];

export type Proposal = {
  intent: Intent;
  subject: string | null;
  scope: "once" | "permanent" | "none";
  date: string | null;
  to_date: string | null;
  from_day_of_week: number | null;
  to_day_of_week: number | null;
  message: string;
};

export type Verdict = { ok: true; proposal: Proposal } | { ok: false; reason: string };

const isDow = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 7;
const fail = (reason: string): Verdict => ({ ok: false, reason });

export function checkProposal(value: unknown, schedule: Row[], calendar: CalendarDay[]): Verdict {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return fail("proposal is not an object");
  const p = value as Record<string, unknown>;

  const rawIntent = p.intent;
  if (typeof rawIntent !== "string" || !(INTENTS as readonly string[]).includes(rawIntent)) {
    return fail("unknown intent");
  }
  const rawFrom = p.from_day_of_week;
  const rawTo = p.to_day_of_week;

  const proposal: Proposal = {
    intent: rawIntent as Intent,
    subject: typeof p.subject === "string" ? p.subject : null,
    scope: p.scope === "once" || p.scope === "permanent" ? p.scope : "none",
    date: typeof p.date === "string" ? p.date : null,
    to_date: typeof p.to_date === "string" ? p.to_date : null,
    from_day_of_week: isDow(rawFrom) ? rawFrom : null,
    to_day_of_week: isDow(rawTo) ? rawTo : null,
    message: typeof p.message === "string" ? p.message.trim() : "",
  };

  if (!proposal.message) return fail("message is empty");

  const dayOf = (d: string | null) => calendar.find((c) => c.date === d) ?? null;
  // subject must match a real subject exactly AND have a class on that weekday
  const hasClass = (subject: string | null, dow: number) =>
    subject !== null && schedule.filter((r) => r.subject === subject && r.day_of_week === dow).length === 1;

  if (proposal.intent === "cancel") {
    const day = dayOf(proposal.date);
    if (!day) return fail("cancel: date is not in the calendar");
    if (!hasClass(proposal.subject, day.day_of_week)) return fail("cancel: subject has no class on that day in the real schedule");
    return { ok: true, proposal };
  }

  if (proposal.intent === "move") {
    if (proposal.scope === "once") {
      const from = dayOf(proposal.date);
      const to = dayOf(proposal.to_date);
      if (!from || !to) return fail("move once: date or to_date is not in the calendar");
      if (!hasClass(proposal.subject, from.day_of_week)) return fail("move once: subject has no class on the original date");
      if (from.date === to.date) return fail("move once: to_date equals date");
      return { ok: true, proposal };
    }
    if (proposal.scope === "permanent") {
      const { from_day_of_week: f, to_day_of_week: t } = proposal;
      if (f === null || t === null) return fail("move permanent: from/to day missing");
      if (!hasClass(proposal.subject, f)) return fail("move permanent: subject has no class on from_day_of_week");
      if (f === t) return fail("move permanent: same day");
      return { ok: true, proposal };
    }
    return fail("move: scope must be once or permanent (should have been ask_back)");
  }

  // ask_back, homework, note, question, unclear: the student must get a non-empty message
  if (proposal.message === "") return fail("message is empty");
  return { ok: true, proposal };
}



const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];


// The code (not the LLM) builds the next `days` dates in Laos time (UTC+7).
export function laosCalendar(days = 14, now = Date.now()): CalendarDay[] {
  const out: CalendarDay[] = [];
  for (let i = 0; i < days; i++) {
    const shifted = new Date(now + 7 * 60 * 60 * 1000 + i * 24 * 60 * 60 * 1000);
    const utcDay = shifted.getUTCDay();
    const dow = utcDay === 0 ? 7 : utcDay; // 1 = Monday ... 7 = Sunday
    out.push({ date: shifted.toISOString().slice(0, 10), day_of_week: dow, name: DAY_NAMES[dow] ?? "" });
  }
  return out;
}
