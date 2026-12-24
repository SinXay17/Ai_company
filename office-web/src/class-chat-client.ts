import { supabase } from "./supabase";

export type Intent = "ask_back" | "move" | "cancel" | "homework" | "note" | "question" | "unclear";

// Same shape as the Proposal type in supabase/functions/class-chat/index.ts
export interface Proposal {
  intent: Intent;
  subject: string | null;
  scope: "once" | "permanent" | "none";
  date: string | null;
  to_date: string | null;
  from_day_of_week: number | null;
  to_day_of_week: number | null;
  message: string;
}

const TIMEOUT_MS = 8000;

// The Edge Function always answers HTTP 200 and puts the result in `verdict`.
// verdict.ok === true  -> the proposal already passed the server-side validator.
function readProposal(data: unknown): Proposal | null {
  if (typeof data !== "object" || data === null) return null;
  const verdict = (data as { verdict?: unknown }).verdict;
  if (typeof verdict !== "object" || verdict === null) return null;
  const v = verdict as { ok?: unknown; proposal?: unknown };
  if (v.ok !== true || typeof v.proposal !== "object" || v.proposal === null) return null;
  return v.proposal as Proposal;
}

// Returns a validated proposal, or null for ANY failure
// (not signed in, network error, Gemini 503, validator rejected, timeout).
// The caller treats null as "use the keyword parser instead".
export async function askClassChat(chat: string): Promise<Proposal | null> {
  const call = supabase.functions
    .invoke("class-chat", { body: { chat } })
    .then(({ data, error }) => (error ? null : readProposal(data)))
    .catch(() => null);
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS));
  return Promise.race([call, timeout]);
}