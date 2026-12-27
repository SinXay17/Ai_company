import { parseNote } from "./note-parser";
import type { Proposal } from "../../supabase/functions/_shared/class-proposal";

export type ChatResult = { proposal: Proposal; fallback: boolean };

const empty = {
  subject: null, scope: "none" as const, date: null, to_date: null,
  from_day_of_week: null, to_day_of_week: null,
};

// ການພົບຄໍາສໍາຄັນຢ່າງດຽວຍັງລະບຸວິຊາ ຫຼືວັນທີບໍ່ໄດ້. ຂໍລາຍລະອຽດກ່ອນປ່ຽນຕາຕະລາງ ແລະສະແດງໝາຍເຫດເພື່ອຢືນຢັນ.
export function fallbackProposal(text: string): Proposal {
  const parsed = parseNote(text);
  const scheduleChange = parsed?.kind === "cancel" ||
    /\b(move|reschedule|postpone)\b|ຍ້າຍ|ເລື່ອນ|ย้าย|เลื่อน|ຍົກເລີກ|ຢຸດຮຽນ|ยกเลิก|งดเรียน/i.test(text);
  if (scheduleChange || /[?？]/.test(text)) {
    return { ...empty, intent: "ask_back", message: "AI ຍັງບໍ່ພ້ອມ. ກະລຸນາລະບຸວິຊາ, ວັນທີ ແລະ ລາຍລະອຽດ ແລ້ວລອງອີກຄັ້ງ." };
  }
  return { ...empty, intent: parsed?.kind === "homework" ? "homework" : "note", message: text.trim() };
}

export async function resolveChat(
  text: string, ask: (text: string) => Promise<Proposal | null>,
): Promise<ChatResult> {
  let proposal: Proposal | null = null;
  try { proposal = await ask(text); } catch { /* use keyword fallback */ }
  return proposal ? { proposal, fallback: false } : { proposal: fallbackProposal(text), fallback: true };
}

export async function withChatTimeout<T>(call: Promise<T>, ms: number, onTimeout: () => void): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      call,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => { resolve(null); onTimeout(); }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// ບັດແຕ່ລະໃບມີຕົວຄວບຄຸມຂອງຕົນເອງ. ການປິດບັດຈະບໍ່ເອີ້ນໃຊ້ຟັງຊັນບັນທຶກ.
export function createConfirmation(save: () => Promise<void>) {
  let state: "open" | "saving" | "closed" = "open";
  return {
    cancel(): boolean {
      if (state !== "open") return false;
      state = "closed";
      return true;
    },
    async confirm(): Promise<boolean> {
      if (state !== "open") return false;
      state = "saving";
      try {
        await save();
        state = "closed";
        return true;
      } catch (error) {
        state = "open";
        throw error;
      }
    },
  };
}
