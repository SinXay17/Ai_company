import { google } from "googleapis";
import { createClient } from "@supabase/supabase-js";
import {
  buildScheduleReports,
  laosDate,
  type ScheduleRow,
  type OverrideRow,
  type NoteRow,
} from "./daily-reports";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;
const SERVICE_ACCOUNT_KEY = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
const WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;
const LOG_SHEET_ID = process.env.LOG_SHEET_ID;

type RunStatus = "SUCCESS" | "FAILURE";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function loadScheduleInputs(date: string): Promise<{
  schedule: ScheduleRow[];
  overrides: OverrideRow[];
  notes: NoteRow[];
}> {
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY)
    throw new Error("ຂາດການຕັ້ງຄ່າ Supabase");
  const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Read every page, including weekly rows for classes moved from other days.
  async function pages<T>(
    fetchPage: (
      from: number,
      to: number,
    ) => PromiseLike<{
      data: unknown[] | null;
      error: { message: string } | null;
    }>,
  ): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += 500) {
      const { data, error } = await fetchPage(from, from + 499);
      if (error) throw new Error("ດຶງຂໍ້ມູນບໍ່ສຳເລັດ: " + error.message);
      rows.push(...((data ?? []) as T[]));
      if (!data || data.length < 500) return rows;
    }
  }
  const [schedule, overrides, notes] = await Promise.all([
    pages<ScheduleRow>((from, to) =>
      supabase
        .from("class_schedule")
        .select(
          "id, user_id, day_of_week, subject, location, start_time, end_time",
        )
        .order("id")
        .range(from, to),
    ),
    pages<OverrideRow>((from, to) =>
      supabase
        .from("class_overrides")
        .select(
          "id, user_id, subject, action, original_date, new_date, created_at",
        )
        .order("id")
        .range(from, to),
    ),
    pages<NoteRow>((from, to) =>
      supabase
        .from("class_notes")
        .select("id, user_id, note_date, kind, content, created_at")
        .eq("note_date", date)
        .order("id")
        .range(from, to),
    ),
  ]);
  return { schedule, overrides, notes };
}

async function writeInbox(
  userId: string,
  body: string,
  date: string,
): Promise<void> {
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY)
    throw new Error("ຂາດການຕັ້ງຄ່າ Supabase");
  const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.from("inbox").insert({
    user_id: userId,
    agent: "class-agent",
    title: "ຕາຕະລາງຮຽນ " + date,
    body,
  });
  if (error) throw new Error("ບັນທຶກ Inbox ບໍ່ສຳເລັດ: " + error.message);
}

async function sendToDiscord(message: string): Promise<void> {
  if (!WEBHOOK_URL) throw new Error("ຂາດ DISCORD_WEBHOOK_URL ໃນ environment");

  const response = await fetch(WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: message }),
  });
  if (!response.ok)
    throw new Error(`ສົ່ງເຂົ້າ Discord ບໍ່ສຳເລັດ: ${response.status}`);
}

async function logRun(status: RunStatus, detail: string): Promise<void> {
  if (!SERVICE_ACCOUNT_KEY || !LOG_SHEET_ID) {
    throw new Error(
      "ຂາດ GOOGLE_SERVICE_ACCOUNT_KEY ຫຼື LOG_SHEET_ID ສຳລັບບັນທຶກຜົນ",
    );
  }

  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(SERVICE_ACCOUNT_KEY),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const sheets = google.sheets({ version: "v4", auth });
  const { data: spreadsheet } = await sheets.spreadsheets.get({
    spreadsheetId: LOG_SHEET_ID,
    fields: "sheets(properties(title))",
  });
  const sheetTitle = spreadsheet.sheets?.[0]?.properties?.title;
  if (!sheetTitle) throw new Error("ບໍ່ພົບແທັບໃນ Google Sheet");

  const timestamp = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Vientiane",
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date());

  await sheets.spreadsheets.values.append({
    spreadsheetId: LOG_SHEET_ID,
    range: `'${sheetTitle.replace(/'/g, "''")}'!A:D`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [[timestamp, "class-agent", status, detail.slice(0, 1000)]],
    },
  });
}

async function main(): Promise<void> {
  let status: RunStatus = "SUCCESS";
  let detail = "";
  let failure: unknown;

  try {
    const date = laosDate(new Date());
    const { schedule, overrides, notes } = await loadScheduleInputs(date);
    const reports = buildScheduleReports(date, schedule, overrides, notes);
    const failures: string[] = [];
    for (const [userId, message] of reports) {
      try {
        await writeInbox(userId, message, date);
      } catch (error) {
        failures.push(errorMessage(error));
      }
    }
    if (reports.size <= 1) {
      const message = reports.values().next().value ?? "ມື້ນີ້ບໍ່ມີຄາບຮຽນ";
      try {
        await sendToDiscord(message);
      } catch (error) {
        failures.push(errorMessage(error));
      }
    } else {
      failures.push("ຂ້າມ Discord: ຍັງບໍ່ມີຊ່ອງແຍກສຳລັບຫຼາຍຜູ້ໃຊ້");
    }
    detail = `ລາຍງານ ${reports.size} ຜູ້ໃຊ້`;
    if (failures.length) throw new Error(failures.join("; "));
    console.log(detail);
  } catch (error: unknown) {
    status = "FAILURE";
    detail = errorMessage(error);
    failure = error;
    console.error("Agent ເຮັດວຽກລົ້ມເຫຼວ:", detail);
  }

  try {
    await logRun(status, detail);
    console.log("ບັນທຶກຜົນລົງ Google Sheets ສຳເລັດ");
  } catch (error: unknown) {
    console.error("ບັນທຶກຜົນລົງ Google Sheets ບໍ່ສຳເລັດ:", errorMessage(error));
    failure ||= error;
  }

  if (failure) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error("Agent ເຮັດວຽກລົ້ມເຫຼວ:", errorMessage(error));
  process.exitCode = 1;
});
