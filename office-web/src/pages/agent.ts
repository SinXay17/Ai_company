import { supabase } from "../supabase";
import { resolveChat, createConfirmation } from "../class-chat-flow";
import { askClassChat, type Proposal } from "../class-chat-client";
import { loadHtmlTemplate } from "../load-html-template";
import pageUrl from "./agent.html?url";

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

const fmt = (iso: string): string => new Date(iso).toLocaleString("sv-SE", { timeZone: TZ });

// "2026-12-28" -> "2026-12-28 (ຈັນ)". The weekday is computed by code, never by the AI.
function dateLabel(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`).getUTCDay();
  const dow = d === 0 ? 7 : d;
  return `${iso} (${DAYS[dow] ?? ""})`;
}

// One line of text for the student. cancel/move have no required message,
// so we build the sentence from the fields.
function describeProposal(p: Proposal): string {
  if (p.intent === "cancel") {
    return `ຢຸດຮຽນ ${p.subject ?? ""} ວັນທີ ${dateLabel(p.date)}`;
  }
  if (p.intent === "move" && p.scope === "once") {
    return `ຍ້າຍ ${p.subject ?? ""} ຈາກ ${dateLabel(p.date)} ໄປ ${dateLabel(p.to_date)}`;
  }
  if (p.intent === "move" && p.scope === "permanent") {
    const from = DAYS[p.from_day_of_week ?? 0] ?? "";
    const to = DAYS[p.to_day_of_week ?? 0] ?? "";
    return `ຍ້າຍ ${p.subject ?? ""} ຖາວອນ ຈາກມື້${from} ໄປມື້${to}`;
  }
  if (p.intent === "homework") return `ບັນທຶກການບ້ານ: ${p.message}`;
  if (p.intent === "note") return `ບັນທຶກໝາຍເຫດ: ${p.message}`;
  return p.message;
}

// Only these proposals get a confirm card. The server validator already checked them;
// this also narrows the types so applyProposal can trust the fields.
function isActionable(p: Proposal): boolean {
  switch (p.intent) {
    case "cancel":
      return p.subject !== null && p.date !== null;
    case "move":
      if (p.subject === null) return false;
      if (p.scope === "once") return p.date !== null && p.to_date !== null;
      return p.scope === "permanent" && p.from_day_of_week !== null && p.to_day_of_week !== null;
    case "homework":
    case "note":
      return p.message !== "";
    default:
      return false;
  }
}

// Returns an error message for the student, or null on success.
function explain(error: { code?: string; message: string } | null): string | null {
  if (!error) return null;
  if (error.code === "23505") return "ມີບັນທຶກນີ້ແລ້ວ";
  if (error.code === "23502") return "ຂາດຂໍ້ມູນທີ່ຈຳເປັນ (23502)";
  if (error.code === "23514") return "ຂໍ້ມູນບໍ່ກົງກັບຂໍ້ກຳນົດ (23514)";
  return error.code ? `ບັນທຶກບໍ່ສຳເລັດ (${error.code})` : "ບັນທຶກບໍ່ສຳເລັດ. ກະລຸນາກວດການເຊື່ອມຕໍ່.";
}

class SaveProblem extends Error {}

// The logged-in user writes the DB (RLS applies). The AI never writes anything.
async function applyProposal(p: Proposal): Promise<string | null> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (sessionError || !userId) return "ກະລຸນາເຂົ້າສູ່ລະບົບອີກຄັ້ງ";

  if (p.intent === "cancel" && p.subject && p.date) {
    const { error } = await supabase
      .from("class_overrides")
      .insert({ user_id: userId, subject: p.subject, action: "cancel", original_date: p.date });
    return explain(error);
  }

  if (p.intent === "move" && p.scope === "once" && p.subject && p.date && p.to_date) {
    const { error } = await supabase
      .from("class_overrides")
      .insert({ user_id: userId, subject: p.subject, action: "move", original_date: p.date, new_date: p.to_date });
    return explain(error);
  }

  if (p.intent === "move" && p.scope === "permanent" && p.subject && p.from_day_of_week && p.to_day_of_week) {
    const { data, error } = await supabase
      .from("class_schedule")
      .update({ day_of_week: p.to_day_of_week })
      .eq("subject", p.subject)
      .eq("day_of_week", p.from_day_of_week)
      .select("id");
    if (error) return explain(error);
    if (!data || data.length === 0) return "ບໍ່ພົບຄາບຮຽນທີ່ຈະຍ້າຍ";
    return null;
  }

  if ((p.intent === "homework" || p.intent === "note") && p.message) {
    const { error } = await supabase.from("class_notes").insert({ user_id: userId, kind: p.intent, content: p.message });
    return explain(error);
  }

  return "ບໍ່ຮູ້ວິທີບັນທຶກຄຳຂໍນີ້";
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

function renderRows(list: HTMLElement, rows: InboxRow[], template: HTMLTemplateElement): void {
  list.replaceChildren();
  if (rows.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    const message = document.createElement("p");
    message.textContent = "ຍັງບໍ່ມີລາຍງານ";
    empty.append(message);
    list.append(empty);
    return;
  }
  for (const row of rows) {
    const item = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
    const unread = row.read_at === null;
    item.querySelector(".inbox-title")!.textContent = row.title;
    item.querySelector(".inbox-time")!.textContent = fmt(row.created_at);
    item.querySelector<HTMLElement>(".inbox-new")!.hidden = !unread;
    const body = item.querySelector<HTMLElement>(".inbox-body")!;
    body.textContent = row.body ?? "";
    body.hidden = !row.body;
    const mark = item.querySelector<HTMLButtonElement>(".read")!;
    mark.dataset["id"] = row.id;
    mark.hidden = !unread;
    list.append(item);
  }
}

export async function mountAgent(app: HTMLElement): Promise<void> {
  app.innerHTML = await loadHtmlTemplate(pageUrl);

  const list = app.querySelector<HTMLElement>("#list");
  const err = app.querySelector<HTMLElement>("#err");
  const chat = app.querySelector<HTMLInputElement>("#chat");
  const send = app.querySelector<HTMLButtonElement>("#send");
  const chatMsg = app.querySelector<HTMLElement>("#chat-msg");
  const proposalBox = app.querySelector<HTMLElement>("#proposal");
  const inboxTemplate = app.querySelector<HTMLTemplateElement>("#inbox-row-template");
  const proposalTemplate = app.querySelector<HTMLTemplateElement>("#proposal-template");
  if (!list || !err || !chat || !send || !chatMsg || !proposalBox || !inboxTemplate || !proposalTemplate) return;

  const refresh = async (): Promise<void> => {
    try {
      renderRows(list, await loadRows(), inboxTemplate);
    } catch (e) {
      const error = document.createElement("p");
      error.className = "err";
      error.textContent = `ໂຫຼດບໍ່ໄດ້: ${e instanceof Error ? e.message : String(e)}`;
      list.replaceChildren(error);
    }
  };

  // Confirm card: shows what will be saved (with code-computed weekdays) and waits for the student.
  const showCard = (p: Proposal): void => {
    const card = proposalTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement;
    card.querySelector(".proposal-description")!.textContent = describeProposal(p);
    proposalBox.replaceChildren(card);
    const confirmBtn = card.querySelector<HTMLButtonElement>(".confirm-btn")!;
    const dismissBtn = card.querySelector<HTMLButtonElement>(".dismiss-btn")!;

    const confirmation = createConfirmation(async () => {
      const problem = await applyProposal(p);
      if (problem) throw new SaveProblem(problem);
    });
    dismissBtn.addEventListener("click", () => {
      if (!confirmation.cancel()) return;
      proposalBox.innerHTML = "";
      chatMsg.className = "muted";
      chatMsg.textContent = "";
    });
    let saving = false;
    confirmBtn.addEventListener("click", () => {
      if (saving) return;
      saving = true;
      dismissBtn.disabled = true;
      send.disabled = true;
      void (async () => {
        confirmBtn.disabled = true;
        try {
          if (!await confirmation.confirm()) return;
          proposalBox.innerHTML = "";
          chat.value = "";
          chatMsg.className = "muted";
          chatMsg.textContent = "ບັນທຶກແລ້ວ";
        } catch (error) {
          chatMsg.className = "err";
          chatMsg.textContent = error instanceof SaveProblem ? error.message : "ບັນທຶກບໍ່ສຳເລັດ. ກະລຸນາກວດເບິ່ງກ່ອນລອງອີກຄັ້ງ.";
          saving = false;
          confirmBtn.disabled = false;
        } finally {
          dismissBtn.disabled = false;
          send.disabled = false;
        }
      })();
    });
  };

  // Ask the AI first. A valid proposal is shown (card or plain message); nothing is saved
  // until the student confirms, including when the keyword parser is used.
  const submitChat = async (): Promise<void> => {
    if (send.disabled) return;
    chatMsg.className = "muted";
    chatMsg.textContent = "";
    proposalBox.innerHTML = "";
    const text = chat.value.trim();
    if (text === "") {
      chatMsg.textContent = "ກະລຸນາພິມຂໍ້ຄວາມກ່ອນ";
      return;
    }
    send.disabled = true;
    try {
      chatMsg.textContent = "AI ກຳລັງຄິດ…";
      const { proposal, fallback } = await resolveChat(text, askClassChat);
      if (fallback) chatMsg.textContent = "AI ບໍ່ຕອບ ໃຊ້ການຈັບຄຳແທນ. ";
      if (isActionable(proposal)) {
        chatMsg.textContent += "ກະລຸນາກວດເບິ່ງແລ້ວກົດຢືນຢັນ";
        showCard(proposal);
      } else {
        chatMsg.textContent += proposal.message;
      }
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
