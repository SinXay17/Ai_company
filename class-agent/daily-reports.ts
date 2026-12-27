export type ClassRow = {
  user_id: string;
  subject: string;
  location: string | null;
  start_time: string;
  end_time: string | null;
};

export type ScheduleRow = ClassRow & { id: string; day_of_week: number };
export type OverrideRow = {
  id: string;
  user_id: string;
  subject: string;
  action: string;
  original_date: string;
  new_date: string | null;
  created_at: string;
};
export type NoteRow = {
  id: string;
  user_id: string;
  note_date: string;
  kind: string;
  content: string | null;
  created_at: string;
};

export function laosDate(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Vientiane", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (name: string) => parts.find(p => p.type === name)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function weekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

// The latest entry for a subject and its original date determines that occurrence.
export function buildScheduleReports(
  date: string, schedule: ScheduleRow[], overrides: OverrideRow[], notes: NoteRow[],
): Map<string, string> {
  const latest = new Map<string, OverrideRow>();
  for (const row of [...overrides].sort((a, b) =>
    Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id))) {
    if (row.action !== "cancel" && row.action !== "move") continue;
    latest.set(JSON.stringify([row.user_id, row.subject, row.original_date]), row);
  }
  const groups = new Map<string, { classes: ClassRow[]; notices: string[]; notes: NoteRow[] }>();
  const group = (id: string) => {
    let value = groups.get(id);
    if (!value) {
      value = { classes: [], notices: [], notes: [] };
      groups.set(id, value);
    }
    return value;
  };
  for (const row of schedule) {
    const own = group(row.user_id);
    const todayOverride = latest.get(JSON.stringify([row.user_id, row.subject, date]));
    if (row.day_of_week === weekday(date)) {
      if (!todayOverride || (todayOverride.action === "move" && todayOverride.new_date === date)) {
        own.classes.push(row);
      } else if (todayOverride.action === "cancel") {
        own.notices.push(`ຍົກເລີກ: ${row.subject}`);
      } else if (todayOverride.new_date) {
        own.notices.push(`ຍ້າຍ ${row.subject} ໄປ ${todayOverride.new_date}`);
      } else {
        own.notices.push(`ຍັງບໍ່ມີວັນທີຍ້າຍ: ${row.subject}`);
      }
    }
    for (const change of latest.values()) {
      if (change.user_id === row.user_id && change.subject === row.subject &&
          change.action === "move" && change.new_date === date &&
          change.original_date !== date && weekday(change.original_date) === row.day_of_week) {
        own.classes.push(row);
        own.notices.push(`ຍ້າຍມາຈາກ ${change.original_date}: ${row.subject}`);
      }
    }
  }
  for (const note of [...notes].sort((a, b) =>
    Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id))) {
    if (note.note_date === date && ["homework", "note", "cancel"].includes(note.kind)) {
      group(note.user_id).notes.push(note);
    }
  }
  const reports = new Map<string, string>();
  for (const [id, own] of groups) {
    // Legacy cancel notes have only a date, so they apply to the entire day.
    const dayCancelled = own.notes.some(n => n.kind === "cancel");
    const lines = dayCancelled ? ["ຍົກເລີກຄາບຮຽນທັງມື້"] : own.classes
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map(row => {
        const end = row.end_time ? `–${row.end_time.slice(0, 5)}` : "";
        const room = row.location ? ` (${row.location})` : "";
        return `${row.start_time.slice(0, 5)}${end} - ${row.subject}${room}`;
      });
    lines.push(...own.notices);
    for (const note of own.notes) {
      const label = note.kind === "homework" ? "ການບ້ານ" : note.kind === "cancel" ? "ໝາຍເຫດການຍົກເລີກ" : "ໝາຍເຫດ";
      if (note.content?.trim()) lines.push(`${label}: ${note.content.trim()}`);
    }
    if (!lines.length) lines.push("ມື້ນີ້ບໍ່ມີຄາບຮຽນ");
    reports.set(id, `ຕາຕະລາງຮຽນ ${date}\n${lines.join("\n")}`);
  }
  return reports;
}

// Phase 3 helper retained for existing callers.
export function buildDailyReports(rows: ClassRow[]): Map<string, string> {
  const groups = new Map<string, ClassRow[]>();
  for (const row of rows) groups.set(row.user_id, [...(groups.get(row.user_id) ?? []), row]);
  return new Map([...groups].map(([id, classes]) => [id,
    `ຕາຕະລາງຮຽນມື້ນີ້\n${classes.sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map(row => `${row.start_time.slice(0, 5)} - ${row.subject}${row.location ? ` (${row.location})` : ""}`)
      .join("\n")}`]));
}
