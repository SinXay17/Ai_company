import type { InboxDelivery } from "./inbox-delivery.ts";

export type InboxSnapshot = { title: string; body: string };
export type SnapshotStorage = {
  latest: (userId: string, titles: string[]) => Promise<InboxSnapshot | null>;
  insert: (userId: string, title: string, body: string) => Promise<void>;
};

// The last delivered report is the baseline, including changes back to an earlier state.
export function createChangeInboxWriter(storage: SnapshotStorage): InboxDelivery {
  const pending = new Map<string, Promise<"sent" | "skipped">>();
  return async (userId, body, date) => {
    const key = JSON.stringify([userId, date]);
    const prior = pending.get(key);
    if (prior) {
      await prior;
      return "skipped";
    }
    const operation = (async (): Promise<"sent" | "skipped"> => {
      const daily = "ຕາຕະລາງຮຽນ " + date;
      const update = "ປ່ຽນແປງ " + daily;
      const last = await storage.latest(userId, [daily, update]);
      if (last?.body === body) return "skipped";
      await storage.insert(userId, last ? update : daily, body);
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
