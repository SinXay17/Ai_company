import { signIn } from "../auth";
import { loadHtmlTemplate } from "../load-html-template";
import pageUrl from "./login.html?url";

export async function mountLogin(app: HTMLElement): Promise<void> {
  app.innerHTML = await loadHtmlTemplate(pageUrl);

  const email = app.querySelector<HTMLInputElement>("#email");
  const password = app.querySelector<HTMLInputElement>("#password");
  const go = app.querySelector<HTMLButtonElement>("#go");
  const err = app.querySelector<HTMLElement>("#err");
  if (!email || !password || !go || !err) return;

  const submit = async (): Promise<void> => {
    err.textContent = "";
    go.disabled = true;
    try {
      await signIn(email.value.trim(), password.value);
      location.hash = "#/";
    } catch (e) {
      err.textContent = e instanceof Error ? e.message : String(e);
    } finally {
      go.disabled = false;
    }
  };

  go.addEventListener("click", () => void submit());
  password.addEventListener("keydown", (e) => {
    if (e.key === "Enter") void submit();
  });
}
