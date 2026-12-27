import type { ScheduleRow, OverrideRow, NoteRow } from "./daily-reports.ts";

// Include upcoming changes in the stored report so edits outside today are detected too.
export function includeUpcomingChanges(
  date: string, reports: Map<string, string>, schedule: ScheduleRow[],
  overrides: OverrideRow[], notes: NoteRow[],
): void {
  const sections = new Map<string, string[]>();
  const add = (user: string, line: string) => {
    const lines = sections.get(user) ?? [];
    lines.push(line);
    sections.set(user, lines);
  };
  for (const row of [...schedule].sort((a, b) =>
    a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time) ||
    a.subject.localeCompare(b.subject) || (a.location ?? "").localeCompare(b.location ?? "") ||
    (a.end_time ?? "").localeCompare(b.end_time ?? ""))) {
    add(row.user_id, `ມື້ທີ ${row.day_of_week}: ${row.start_time.slice(0, 5)}${row.end_time ? "–" + row.end_time.slice(0, 5) : ""} - ${row.subject}${row.location ? " (" + row.location + ")" : ""}`);
  }
  const latest = new Map<string, OverrideRow>();
  for (const row of [...overrides].sort((a, b) =>
    Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id))) {
    if (row.action === "cancel" || row.action === "move") {
      latest.set(JSON.stringify([row.user_id, row.subject, row.original_date]), row);
    }
  }
  for (const row of [...latest.values()].sort((a, b) =>
    a.original_date.localeCompare(b.original_date) || a.subject.localeCompare(b.subject))) {
    if (row.original_date > date || (row.new_date && row.new_date > date && row.action === "move")) {
      add(row.user_id, `${row.original_date}: ${row.action === "cancel" ? "ຍົກເລີກ" : "ຍ້າຍ"} ${row.subject}${row.action === "move" && row.new_date ? " → " + row.new_date : ""}`);
    }
  }
  for (const row of [...notes].filter(n => n.note_date > date).sort((a, b) =>
    a.note_date.localeCompare(b.note_date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))) {
    add(row.user_id, `${row.note_date}: ${row.kind === "homework" ? "ການບ້ານ" : row.kind === "cancel" ? "ຍົກເລີກ" : "ໝາຍເຫດ"}${row.content ? " - " + row.content.trim() : ""}`);
  }
  for (const [user, lines] of sections) {
    const base = reports.get(user) ?? `ຕາຕະລາງຮຽນ ${date}\nມື້ນີ້ບໍ່ມີຄາບຮຽນ`;
    reports.set(user, base + "\n\nຕາຕະລາງປະຈຳອາທິດ ແລະ ລາຍການລ່ວງໜ້າ\n" + lines.join("\n"));
  }
}
