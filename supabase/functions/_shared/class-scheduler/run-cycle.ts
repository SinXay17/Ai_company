import { buildScheduleReports, type ScheduleRow, type OverrideRow, type NoteRow } from "./daily-reports.ts";
import { includeUpcomingChanges } from "./upcoming-changes.ts";
import { deliverReports, type InboxDelivery, type DeliveryResult } from "./inbox-delivery.ts";

export type ScheduleInputs = {
  schedule: ScheduleRow[];
  overrides: OverrideRow[];
  notes: NoteRow[];
};

// One cycle, with storage supplied by the hosting environment.
export async function runClassCycle(date: string, deps: {
  loadInputs: () => Promise<ScheduleInputs>;
  previousRecipients: (date: string) => Promise<string[]>;
  writeInbox: InboxDelivery;
}): Promise<DeliveryResult> {
  const { schedule, overrides, notes } = await deps.loadInputs();
  const reports = buildScheduleReports(date, schedule, overrides, notes);
  includeUpcomingChanges(date, reports, schedule, overrides, notes);
  for (const userId of await deps.previousRecipients(date)) {
    if (!reports.has(userId)) {
      reports.set(userId, `ຕາຕະລາງຮຽນ ${date}\nມື້ນີ້ບໍ່ມີຄາບຮຽນ`);
    }
  }
  return deliverReports(reports, date, deps.writeInbox);
}
