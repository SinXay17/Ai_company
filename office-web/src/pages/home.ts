import { signOut } from "../auth";
import { loadHtmlTemplate } from "../load-html-template";
import pageUrl from "./home.html?url";

interface AiCard {
  id: string;
  name: string;
  desc: string;
  href: string | null;
}

const CARDS: AiCard[] = [
  { id: "class_ai", name: "ຜູ້ຊ່ວຍຕາຕະລາງຮຽນ", desc: "ຈັດການຄາບຮຽນ ແລະບັນທຶກການບ້ານ", href: "#/agent/class" },
  { id: "stock_ai", name: "ຜູ້ຊ່ວຍຕິດຕາມລາຄາຫຸ້ນ", desc: "ສະຫຼຸບຂໍ້ມູນຕະຫຼາດ (ໄວໆນີ້)", href: null },
];

export async function mountHome(app: HTMLElement): Promise<void> {
  app.innerHTML = await loadHtmlTemplate(pageUrl);
  const cards = app.querySelector<HTMLElement>("#agent-cards");
  const template = app.querySelector<HTMLTemplateElement>("#agent-card-template");
  if (!cards || !template) return;

  for (const card of CARDS) {
    const item = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
    item.classList.toggle("disabled", card.href === null);
    item.classList.toggle("clickable", card.href !== null);
    item.querySelector("h3")!.textContent = card.name;
    item.querySelector(".muted")!.textContent = card.desc;
    if (card.href !== null) {
      const link = document.createElement("a");
      link.className = item.className;
      link.href = card.href;
      for (const child of [...item.children]) link.append(child);
      cards.append(link);
    } else {
      cards.append(item);
    }
  }

  app.querySelector<HTMLButtonElement>("#out")?.addEventListener("click", () => {
    void signOut();
  });
}
