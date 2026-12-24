import { supabase } from "../supabase";
import { parseNote } from "../note-parser";
import { askClassChat, type Proposal } from "../class-chat-client";

interface InboxRow {
  id: string;
  agent: string;
  title: string;
  body: string | null;
  read_at: string | null;
  created_at: string;
}

// agent ທີ່ໜ້ານີ້ສະແດງລາຍງານ (ຕ້ອງກົງກັບຄໍລຳ agent ໃນຕາຕະລາງ inbox)
const AGENT_ID = "class-agent";
const TZ = "Asia/Vientiane";
const DAYS = ["", "ຈັນ", "ອັງຄານ", "ພຸດ", "ພະຫັດ", "ສຸກ", "ເສົາ", "ອາທິດ"];

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c] ?? c);
const fmt = (iso: string): string => new Date(iso).toLocaleString("sv-SE", { timeZone: TZ });

// Turn a validated AI proposal into one line of text for the student.
// cancel/move have no required message, so we build the sentence from the fields.
function describeProposal(p: Proposal): string {
  if (p.intent === "cancel") {
    return `ຢຸດຮຽນ ${p.subject ?? ""} ວັນທີ ${p.date ?? ""}`;
  }
  if (p.intent === "move" && p.scope === "once") {
    return `ຍ້າຍ ${p.subject ?? ""} ຈາກວັນທີ ${p.date ?? ""} ໄປ ${p.to_date ?? ""}`;
  }
  if (p.intent === "move" && p.scope === "permanent") {
    const from = DAYS[p.from_day_of_week ?? 0] ?? "";
    const to = DAYS[p.to_day_of_week ?? 0] ?? "";
    return `ຍ້າຍ ${p.subject ?? ""} ຖາວອນ ຈາກມື້${from} ໄປມື້${to}`;
  }
  return p.message;
}

async function loadRows(): Promise<InboxRow[]> {
  const { data, error } = await supabase
    .from("inbox")
    .select("id, agent, title, body, read_at, created_at")
    .eq("agent", AGENT_ID)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return data as InboxRow[];
}

function listHtml(rows: InboxRow[]): string {
  if (rows.length === 0) {
    return `<div class="empty"><p class="emoji">📭</p><p>ຍັງບໍ່ມີລາຍງານ</p></div>`;
  }
  return rows
    .map((r) => {
      const unread = r.read_at === null;
      const mark = unread ? `<button class="pill read" data-id="${r.id}">ໝາຍວ່າອ່ານແລ້ວ</button>` : "";
      const body = r.body ? `<p style="white-space:pre-wrap;margin-top:8px">${esc(r.body)}</p>` : "";
      return `<div class="day">
        <div class="between">
          <h3>${esc(r.title)}</h3>
          ${unread ? `<span class="badge ok">ໃໝ່</span>` : ""}
        </div>
        <p class="mono muted">${esc(fmt(r.created_at))}</p>
        ${body}
        <div class="row" style="margin-top:8px">${mark}</div>
      </div>`;
    })
    .join("");
}

export async function mountAgent(app: HTMLElement): Promise<void> {
  app.innerHTML = `<main class="wrap">
    <header class="top">
      <div><h1>class_ai</h1><p class="muted">ລາຍງານຈາກຜູ້ຊ່ວຍຕາຕະລາງຮຽນ</p></div>
      <div class="row">
        <a class="pill" href="#/class">ຕາຕະລາງຮຽນ</a>
        <a class="pill" href="#/">← ກັບໜ້າຫຼັກ</a>
      </div>
    </header>
    <section class="card form" style="margin-top:24px">
      <h3>ແຊັດກັບຜູ້ຊ່ວຍ</h3>
      <div class="row">
        <input id="chat" type="text" placeholder="ເຊັ່ນ no class today" style="flex:1;min-width:200px" />
        <button id="send" class="primary">ສົ່ງ</button>
      </div>
      <p id="chat-msg" class="muted"></p>
    </section>
    <section class="card" id="list"><p class="muted">ກຳລັງໂຫຼດ…</p></section>
    <p id="err" class="err" role="alert"></p>
  </main>`;

  const list = app.querySelector<HTMLElement>("#list");
  const err = app.querySelector<HTMLElement>("#err");
  const chat = app.querySelector<HTMLInputElement>("#chat");
  const send = app.querySelector<HTMLButtonElement>("#send");
  const chatMsg = app.querySelector<HTMLElement>("#chat-msg");
  if (!list || !err || !chat || !send || !chatMsg) return;

  const refresh = async (): Promise<void> => {
    try {
      list.innerHTML = listHtml(await loadRows());
    } catch (e) {
      list.innerHTML = `<p class="err">ໂຫຼດບໍ່ໄດ້: ${esc(e instanceof Error ? e.message : String(e))}</p>`;
    }
  };

  // Step 5b-4: ask the AI first. A valid proposal is only SHOWN (no DB write until the 5c confirm card).
  // If the AI fails for any reason, fall back to the keyword parser and save to class_notes as before.
  const submitChat = async (): Promise<void> => {
    chatMsg.className = "muted";
    chatMsg.textContent = "";
    const text = chat.value.trim();
    if (text === "") {
      chatMsg.textContent = "ກະລຸນາພິມຂໍ້ຄວາມກ່ອນ";
      return;
    }
    send.disabled = true;
    try {
      chatMsg.textContent = "AI ກຳລັງຄິດ…";
      const proposal = await askClassChat(text);
      if (proposal) {
        chatMsg.textContent = `🤖 ${describeProposal(proposal)} (intent = ${proposal.intent}) — ຍັງບໍ່ໄດ້ບັນທຶກ`;
        return;
      }

      const parsed = parseNote(text);
      if (!parsed) {
        chatMsg.textContent = "ກະລຸນາພິມຂໍ້ຄວາມກ່ອນ";
        return;
      }
      const { error } = await supabase
        .from("class_notes")
        .insert({ kind: parsed.kind, content: parsed.content });
      if (error) {
        chatMsg.className = "err";
        chatMsg.textContent = error.message;
        return;
      }
      chat.value = "";
      chatMsg.textContent = `ບັນທຶກແລ້ວ (kind = ${parsed.kind}) — AI ບໍ່ຕອບ ໃຊ້ຕົວຈັບຄຳແທນ`;
    } finally {
      send.disabled = false;
    }
  };

  send.addEventListener("click", () => void submitChat());
  chat.addEventListener("keydown", (e) => {
    if (e.key === "Enter") void submitChat();
  });

  list.addEventListener("click", (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>(".read")?.dataset["id"];
    if (!id) return;
    void (async () => {
      err.textContent = "";
      const { error } = await supabase
        .from("inbox")
        .update({ read_at: new Date().toISOString() })
        .eq("id", id);
      if (error) err.textContent = error.message;
      await refresh();
    })();
  });

  await refresh();
}