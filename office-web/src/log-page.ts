/// <reference types="vite/client" />
import type { Agent, LogRow, RunStatus } from "./types";
import { loadHtmlTemplate } from "./load-html-template";
import pageUrl from "./log-page.html?url";

type Filter = "ALL" | RunStatus;

const BASE = import.meta.env.BASE_URL;
const TZ = "Asia/Vientiane";
const state = { agents: [] as Agent[], rows: [] as LogRow[], filter: "ALL" as Filter, q: "" };

const today = (): string => new Date().toLocaleDateString("en-CA", { timeZone: TZ });

async function load<T>(file: string): Promise<T> {
  const res = await fetch(`${BASE}data/${file}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

function badge(status: RunStatus): HTMLSpanElement {
  const element = document.createElement("span");
  element.className = `badge ${status === "SUCCESS" ? "ok" : "bad"}`;
  element.textContent = status === "SUCCESS" ? "ສໍາເລັດ" : "ລົ້ມເຫຼວ";
  return element;
}

function renderAgentCard(agent: Agent, template: HTMLTemplateElement): HTMLElement {
  const card = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
  const last = state.rows.find((row) => row.agent === agent.id);
  card.classList.toggle("failed", last?.status === "FAILURE");
  card.querySelector(".agent-name")!.textContent = agent.name;
  card.querySelector(".agent-role")!.textContent = agent.role;
  card.querySelector(".agent-schedule")!.textContent = agent.schedule;
  const status = card.querySelector<HTMLElement>(".agent-status")!;
  if (last) {
    status.replaceWith(badge(last.status));
  } else {
    status.className = "badge idle agent-status";
    status.textContent = "ຍັງບໍ່ມີການເຮັດວຽກ";
  }
  card.querySelector(".agent-timestamp")!.textContent = last?.timestamp ?? "—";
  const message = card.querySelector<HTMLElement>(".agent-message")!;
  message.textContent = last?.message ?? "ລໍຖ້າການເຮັດວຽກຄັ້ງທໍາອິດ";
  message.classList.toggle("bad", last?.status === "FAILURE");
  return card;
}

function renderFeed(feed: HTMLElement, template: HTMLTemplateElement): void {
  const q = state.q.trim().toLowerCase();
  const list = state.rows.filter(
    (r) => (state.filter === "ALL" || r.status === state.filter) && (!q || `${r.agent} ${r.message}`.toLowerCase().includes(q)),
  );
  feed.replaceChildren();
  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    const message = document.createElement("p");
    message.textContent = "ຍັງບໍ່ມີກິດຈະກໍາໃຫ້ສະແດງ.";
    empty.append(message);
    feed.append(empty);
    return;
  }
  for (const row of list) {
    const item = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
    item.classList.toggle("failed", row.status === "FAILURE");
    item.querySelector(".feed-time")!.textContent = row.timestamp;
    item.querySelector(".feed-agent")!.textContent = row.agent;
    item.querySelector(".feed-message")!.textContent = row.message;
    item.querySelector(".feed-status")!.replaceWith(badge(row.status));
    feed.append(item);
  }
}

async function render(app: HTMLElement): Promise<void> {
  app.innerHTML = await loadHtmlTemplate(pageUrl);
  const t = today();
  const rows = state.rows;
  const ok = rows.filter((r) => r.status === "SUCCESS").length;
  const rate = rows.length ? `${Math.round((ok / rows.length) * 1000) / 10}%` : "—";
  const runsToday = rows.filter((r) => r.timestamp.startsWith(t)).length;
  const failToday = rows.filter((r) => r.timestamp.startsWith(t) && r.status === "FAILURE").length;
  const open = Math.max(0, 1);

  app.querySelector("#last-run")!.textContent = `ເຮັດວຽກລ່າສຸດ: ${rows[0]?.timestamp ?? "—"} (${TZ})`;
  const statTemplate = app.querySelector<HTMLTemplateElement>("#stat-template")!;
  const stats = app.querySelector<HTMLElement>("#stats")!;
  const statValues: [string, string, string][] = [
    ["ພະນັກງານທັງໝົດ", String(state.agents.length), `${open} ໂຕະວ່າງ`],
    ["ຈໍານວນວຽກມື້ນີ້", String(runsToday), "ບັນທຶກໄວ້ໃນ Google Sheets"],
    ["ອັດຕາສໍາເລັດ", rate, "ທຸກລາຍການທີ່ບັນທຶກໄວ້"],
    ["ວຽກລົ້ມເຫຼວມື້ນີ້", String(failToday), failToday ? "ກວດເບິ່ງບັນທຶກດ້ານລຸ່ມ" : "ທຸກຢ່າງປົກກະຕິ"],
  ];
  for (const [label, value, hint] of statValues) {
    const card = statTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement;
    card.querySelector(".label")!.textContent = label;
    card.querySelector(".num")!.textContent = value;
    card.querySelector(".stat-hint")!.textContent = hint;
    stats.append(card);
  }
  const agents = app.querySelector<HTMLElement>("#agents")!;
  const agentTemplate = app.querySelector<HTMLTemplateElement>("#log-agent-template")!;
  state.agents.forEach((agent) => agents.append(renderAgentCard(agent, agentTemplate)));
  agents.append(app.querySelector<HTMLTemplateElement>("#vacancy-template")!.content.firstElementChild!.cloneNode(true));
  const feed = app.querySelector<HTMLElement>("#feed");
  const feedTemplate = app.querySelector<HTMLTemplateElement>("#feed-row-template");
  const seg = app.querySelector<HTMLElement>("#seg");
  const q = app.querySelector<HTMLInputElement>("#q");
  if (!feed || !feedTemplate || !seg || !q) return;
  renderFeed(feed, feedTemplate);

  q.addEventListener("input", () => {
    state.q = q.value;
    renderFeed(feed, feedTemplate);
  });
  seg.addEventListener("click", (e) => {
    const f = (e.target as HTMLElement).dataset["f"] as Filter | undefined;
    if (!f) return;
    state.filter = f;
    seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset["f"] === f));
    renderFeed(feed, feedTemplate);
  });
  feed.addEventListener("click", (e) => {
    (e.target as HTMLElement).closest(".feed-row")?.classList.toggle("open");
  });
}

export async function mountLogPage(app: HTMLElement): Promise<void> {
  try {
    const [agents, rows] = await Promise.all([load<Agent[]>("agents.json"), load<LogRow[]>("log.json")]);
    state.agents = agents;
    state.rows = [...rows].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    render(app);
  } catch (e) {
    const message = document.createElement("p");
    message.className = "empty";
    message.textContent = `ບໍ່ສາມາດໂຫຼດຂໍ້ມູນໄດ້: ${String(e)}`;
    app.replaceChildren(message);
  }
}
