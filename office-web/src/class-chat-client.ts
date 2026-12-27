import { withChatTimeout } from "./class-chat-flow";
import { supabase } from "./supabase";
import type { Proposal } from "../../supabase/functions/_shared/class-proposal";
export type { Intent, Proposal } from "../../supabase/functions/_shared/class-proposal";

const TIMEOUT_MS = 8000;

export function readProposal(data: unknown): Proposal | null {
  if (typeof data !== "object" || data === null) return null;
  const verdict = (data as { verdict?: unknown }).verdict;
  if (typeof verdict !== "object" || verdict === null) return null;
  const v = verdict as { ok?: unknown; proposal?: unknown };
  if (v.ok !== true || typeof v.proposal !== "object" || v.proposal === null) return null;
  return v.proposal as Proposal;
}

// ຖ້າຄໍາຂໍຜິດພາດ ຫຼືໝົດເວລາລໍຖ້າ ໃຫ້ໃຊ້ຂັ້ນຕອນຢືນຢັນໃນເຄື່ອງແທນ.
export async function askClassChat(chat: string): Promise<Proposal | null> {
  const controller = new AbortController();

  try {
    const call = supabase.functions.invoke("class-chat", {
      body: { chat }, signal: controller.signal,
    });
    const result = await withChatTimeout(call, TIMEOUT_MS, () => controller.abort());
    return !result || result.error ? null : readProposal(result.data);
  } catch {
    return null;
  }
}
