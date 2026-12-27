/// <reference types="vite/client" />
import "./style.css";
import { getSession, onAuthChange } from "./auth";
import { mountLogPage } from "./log-page";
import { mountHome } from "./pages/home";
import { mountClass } from "./pages/class";
import { mountLogin } from "./pages/login";
import { mountAgent } from "./pages/agent";

const app = document.getElementById("app");
let routeController: AbortController | undefined;

async function route(): Promise<void> {
  if (!app) return;
  routeController?.abort();
  const controller = new AbortController();
  routeController = controller;
  const session = await getSession();
  if (controller.signal.aborted) return;
  const path = location.hash.replace(/^#/, "") || "/";

  // ໜ້າ log ເປັນສາທາລະນະ (ຂໍ້ມູນຢູ່ໃນ log.json ຢູ່ແລ້ວ)
  if (path === "/log") {
    await mountLogPage(app);
    return;
  }
  // ໜ້າອື່ນຕ້ອງ login ກ່ອນ
  if (!session) {
    await mountLogin(app);
    return;
  }
  if (path === "/agent/class") {
    await mountAgent(app, controller.signal, session.user.id);
    return;
  }
  if (path === "/class") {
    await mountClass(app);
    return;
  }
  await mountHome(app);
}

window.addEventListener("hashchange", () => void route());
onAuthChange(() => {
  routeController?.abort();
  // Run outside the auth callback so session operations can finish.
  setTimeout(() => void route(), 0);
});
void route();
