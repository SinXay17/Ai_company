import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import { google } from "npm:googleapis@150.0.1";
import { laosDate, buildScheduleReports, type ScheduleRow, type OverrideRow, type NoteRow } from "../_shared/class-scheduler/daily-reports.ts";
import { createChangeInboxWriter } from "../_shared/class-scheduler/change-inbox.ts";
import { runClassCycle } from "../_shared/class-scheduler/run-cycle.ts";
import { sendClassInboxPush } from "../_shared/class-scheduler/web-push.ts";

// The hosted runtime supplies the project connection settings.
export async function runScheduler(mode: "preview" | "live" = "preview"): Promise<{ sent: number; skipped: number; failed: number }> {
  try {
    return await processSchedule(mode);
  } catch (error) {
    try {
      await logRun("FAILURE", error instanceof Error ? error.message : "Scheduler failed");
    } catch {
      console.error("Class scheduler failure could not be recorded in Google Sheets");
    }
    throw error;
  }
}

async function processSchedule(mode: "preview" | "live"): Promise<{ sent: number; skipped: number; failed: number }> {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase runtime configuration is missing");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const date = laosDate(new Date());

  async function pages<T>(query: (from: number, to: number) => PromiseLike<{
    data: unknown[] | null; error: { message: string } | null;
  }>): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += 500) {
      const { data, error } = await query(from, from + 499);
      if (error) throw new Error("Supabase read failed");
      rows.push(...(data ?? []) as T[]);
      if (!data || data.length < 500) return rows;
    }
  }

  const previewWriter = createChangeInboxWriter({
    async latest(userId, titles) {
      const { data, error } = await db.from("inbox").select("title, body")
        .eq("user_id", userId).eq("agent", "class-agent").in("title", titles)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
      if (error) throw new Error("Inbox read failed");
      return data?.[0] ?? null;
    },
    async insert() { },
  });
  const writer: typeof previewWriter = mode === "preview" ? previewWriter : async (userId, body, day) => {
    const { data, error } = await db.rpc("deliver_class_schedule_report", {
      p_user_id: userId, p_date: day, p_body: body,
    });
    if (error || (data !== "sent" && data !== "skipped")) throw new Error("Inbox delivery failed");
    if (data === "sent") {
      try {
        const { data: subscriptions, error: subscriptionError } = await db.from("push_subscriptions")
          .select("endpoint, subscription").eq("user_id", userId);
        if (subscriptionError) throw new Error(`Push subscription read failed: ${subscriptionError.code ?? "unknown"} ${subscriptionError.message}`);
        await sendClassInboxPush(subscriptions ?? [], async endpoint => {
          const { error: deleteError } = await db.from("push_subscriptions").delete()
            .eq("user_id", userId).eq("endpoint", endpoint);
          if (deleteError) throw new Error(`Expired push cleanup failed: ${deleteError.code ?? "unknown"} ${deleteError.message}`);
        }, "ລາຍງານຕາຕະລາງຮຽນໃໝ່", "ເປີດ Inbox ເພື່ອເບິ່ງລາຍງານ.");
      } catch (error) {
        console.error("Class inbox push delivery failed:", error instanceof Error ? error.message : String(error));
      }
    }
    return data;
  };
  const result = await runClassCycle(date, {
    async loadInputs() {
      const [schedule, overrides, notes] = await Promise.all([
    pages<ScheduleRow>((from, to) => db.from("class_schedule")
      .select("id, user_id, day_of_week, subject, location, start_time, end_time")
      .order("id").range(from, to)),
    pages<OverrideRow>((from, to) => db.from("class_overrides")
      .select("id, user_id, subject, action, original_date, new_date, created_at")
      .order("id").range(from, to)),
    pages<NoteRow>((from, to) => db.from("class_notes")
      .select("id, user_id, note_date, kind, content, created_at")
      .gte("note_date", date).order("id").range(from, to)),
      ]);
      return { schedule, overrides, notes };
    },
    async previousRecipients(day) {
      const title = "ຕາຕະລາງຮຽນ " + day;
      const rows = await pages<{ user_id: string }>((from, to) => db.from("inbox")
        .select("user_id").eq("agent", "class-agent")
        .in("title", [title, "ປ່ຽນແປງ " + title]).order("id").range(from, to));
      return rows.map(row => row.user_id);
    },
    writeInbox: writer,
  });
  if (result.errors.length) {
    throw new Error("Inbox delivery counts: " + JSON.stringify(result.inbox));
  }
  if (mode === "live") await deliverScheduledReminders(db, date, pages);
  await logRun("SUCCESS", JSON.stringify({ mode, ...result.inbox }));
  return result.inbox;
}

async function deliverScheduledReminders(
  db: ReturnType<typeof createClient>,
  date: string,
  pages: <T>(query: (from: number, to: number) => PromiseLike<{
    data: unknown[] | null; error: { message: string } | null;
  }>) => Promise<T[]>,
): Promise<void> {
  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Vientiane", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const nowTime = `${timeParts.find(part => part.type === "hour")?.value}:${timeParts.find(part => part.type === "minute")?.value}`;
  const { data: settings, error: settingsError } = await db.from("class_reminder_settings")
    .select("user_id, reminder_time").eq("enabled", true);
  if (settingsError) throw new Error(`Class reminder settings read failed: ${settingsError.message}`);
  const due = (settings ?? []).filter(setting => String(setting.reminder_time).slice(0, 5) <= nowTime);
  if (!due.length) return;

  const [schedule, overrides, notes] = await Promise.all([
    pages<ScheduleRow>((from, to) => db.from("class_schedule")
      .select("id, user_id, day_of_week, subject, location, start_time, end_time")
      .order("id").range(from, to)),
    pages<OverrideRow>((from, to) => db.from("class_overrides")
      .select("id, user_id, subject, action, original_date, new_date, created_at")
      .order("id").range(from, to)),
    pages<NoteRow>((from, to) => db.from("class_notes")
      .select("id, user_id, note_date, kind, content, created_at")
      .gte("note_date", date).order("id").range(from, to)),
  ]);
  const reports = buildScheduleReports(date, schedule, overrides, notes);

  for (const setting of due) {
    const userId = String(setting.user_id);
    const report = reports.get(userId);
    if (!report || report.includes("ມື້ນີ້ບໍ່ມີຄາບຮຽນ")) continue;
    const { data: claim, error: claimError } = await db.from("class_reminder_deliveries")
      .upsert({ user_id: userId, reminder_date: date }, {
        onConflict: "user_id,reminder_date", ignoreDuplicates: true,
      }).select("user_id");
    if (claimError) throw new Error(`Class reminder claim failed: ${claimError.message}`);
    if (!claim?.length) continue;

    try {
      const { data: subscriptions, error: subscriptionError } = await db.from("push_subscriptions")
        .select("endpoint, subscription").eq("user_id", userId);
      if (subscriptionError) throw new Error(`Push subscription read failed: ${subscriptionError.message}`);
      await sendClassInboxPush(subscriptions ?? [], async endpoint => {
        const { error } = await db.from("push_subscriptions").delete()
          .eq("user_id", userId).eq("endpoint", endpoint);
        if (error) throw new Error(`Expired push cleanup failed: ${error.message}`);
      }, "ແຈ້ງເຕືອນຕາຕະລາງຮຽນມື້ນີ້", report, "class-reminder");
    } catch (error) {
      await db.from("class_reminder_deliveries").delete().eq("user_id", userId).eq("reminder_date", date);
      throw error;
    }
  }
}

async function logRun(status: "SUCCESS" | "FAILURE", detail: string): Promise<void> {
  const credentials = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_KEY");
  const spreadsheetId = Deno.env.get("LOG_SHEET_ID");
  if (!credentials || !spreadsheetId) throw new Error("Google Sheets configuration is missing");
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(credentials),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const sheets = google.sheets({ version: "v4", auth });
  const { data } = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets(properties(title))" });
  const title = data.sheets?.[0]?.properties?.title;
  if (!title) throw new Error("Google Sheets tab not found");
  const timestamp = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Vientiane", dateStyle: "short", timeStyle: "medium",
  }).format(new Date());
  await sheets.spreadsheets.values.append({
    spreadsheetId, range: `'${title.replace(/'/g, "''")}'!A:D`,
    valueInputOption: "RAW", insertDataOption: "INSERT_ROWS",
    requestBody: { values: [[timestamp, "class-agent", status, detail]] },
  });
}

