export type DeliveryResult = {
  inbox: { sent: number; skipped: number; failed: number };
  discord: "sent" | "failed" | "skipped";
  errors: string[];
};

// The storage adapter checks the user, agent and dated title before inserting.
export type InboxDelivery = (userId: string, body: string, date: string) => Promise<"sent" | "skipped">;

export async function deliverReports(
  reports: Map<string, string>,
  date: string,
  writeInbox: InboxDelivery,
  sendDiscord: (message: string) => Promise<void>,
  shouldSendDiscord = true,
): Promise<DeliveryResult> {
  const result: DeliveryResult = {
    inbox: { sent: 0, skipped: 0, failed: 0 }, discord: "skipped", errors: [],
  };
  for (const [userId, message] of reports) {
    try {
      const outcome = await writeInbox(userId, message, date);
      result.inbox[outcome]++;
    } catch (error) {
      result.inbox.failed++;
      result.errors.push(`Inbox: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  // Preserve the existing single-webhook behavior for zero or one recipient.
  if (reports.size <= 1 && shouldSendDiscord) {
    try {
      await sendDiscord(reports.values().next().value ?? "ມື້ນີ້ບໍ່ມີຄາບຮຽນ");
      result.discord = "sent";
    } catch (error) {
      result.discord = "failed";
      result.errors.push(`Discord: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return result;
}

export function createDailyInboxWriter(storage: {
  exists: (userId: string, title: string) => Promise<boolean>;
  insert: (userId: string, title: string, body: string) => Promise<void>;
}): InboxDelivery {
  const pending = new Map<string, Promise<"sent" | "skipped">>();
  return async (userId, body, date) => {
    const title = "ຕາຕະລາງຮຽນ " + date;
    const key = JSON.stringify([userId, "class-agent", date]);
    const previous = pending.get(key);
    if (previous) {
      await previous;
      return "skipped";
    }
    const operation = (async (): Promise<"sent" | "skipped"> => {
      if (await storage.exists(userId, title)) return "skipped";
      await storage.insert(userId, title, body);
      return "sent";
    })();
    pending.set(key, operation);
    try {
      return await operation;
    } finally {
      pending.delete(key);
    }
  };
}
