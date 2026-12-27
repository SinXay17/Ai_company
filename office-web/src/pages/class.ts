import { supabase } from "../supabase";
import { loadHtmlTemplate } from "../load-html-template";
import pageUrl from "./class.html?url";

type ClassRow = {
  id: string;
  day_of_week: number;
  subject: string;
  location: string | null;
  start_time: string;
  end_time: string | null;
};

const DAYS = ["", "ຈັນ", "ອັງຄານ", "ພຸດ", "ພະຫັດ", "ສຸກ", "ເສົາ", "ອາທິດ"];

export async function mountClass(app: HTMLElement): Promise<void> {
  app.innerHTML = await loadHtmlTemplate(pageUrl);

  const form = app.querySelector<HTMLFormElement>("#class-form")!;
  const list = app.querySelector<HTMLElement>("#class-list")!;
  const message = app.querySelector<HTMLElement>("#class-message")!;
  const title = app.querySelector<HTMLElement>("#class-form-title")!;
  const cancel = app.querySelector<HTMLButtonElement>("#cancel-edit")!;
  const submit = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  const daySelect = app.querySelector<HTMLSelectElement>("#class-day")!;
  const dayTemplate = app.querySelector<HTMLTemplateElement>("#class-day-template")!;
  const rowTemplate = app.querySelector<HTMLTemplateElement>("#class-row-template")!;
  DAYS.slice(1).forEach((day, i) => {
    const option = document.createElement("option");
    option.value = String(i + 1);
    option.textContent = day;
    daySelect.append(option);
  });
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  let editing: string | null = null;

  function reset(): void {
    editing = null;
    form.reset();
    title.textContent = "ເພີ່ມຄາບຮຽນ";
    cancel.hidden = true;
  }

  function edit(row: ClassRow): void {
    editing = row.id;
    field("subject").value = row.subject;
    field("day").value = String(row.day_of_week);
    field("start").value = row.start_time.slice(0, 5);
    field("end").value = row.end_time?.slice(0, 5) ?? "";
    field("location").value = row.location ?? "";
    title.textContent = "ແກ້ໄຂຄາບຮຽນ";
    cancel.hidden = false;
    message.textContent = "";
    field("subject").focus();
  }

  async function refresh(): Promise<void> {
    list.textContent = "ກຳລັງໂຫຼດ…";
    const { data, error } = await supabase.from("class_schedule")
      .select("id, day_of_week, subject, location, start_time, end_time")
      .order("day_of_week").order("start_time");
    if (error) {
      list.textContent = `ໂຫຼດຂໍ້ມູນບໍ່ສໍາເລັດ: ${error.message}`;
      return;
    }
    const rows = (data ?? []) as ClassRow[];
    list.replaceChildren();
    if (!rows.length) {
      list.textContent = "ຍັງບໍ່ມີຄາບຮຽນ";
      return;
    }
    for (let day = 1; day <= 7; day++) {
      const daily = rows.filter(row => row.day_of_week === day);
      if (!daily.length) continue;
      const section = dayTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement;
      section.querySelector("h3")!.textContent = DAYS[day] ?? "";
      for (const row of daily) {
        const item = rowTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement;
        const end = row.end_time ? `–${row.end_time.slice(0, 5)}` : "";
        item.querySelector(".class-detail")!.textContent = `${row.start_time.slice(0, 5)}${end} · ${row.subject}${row.location ? ` · ${row.location}` : ""}`;
        const editButton = item.querySelector<HTMLButtonElement>(".edit-class")!;
        editButton.onclick = () => edit(row);
        const deleteButton = item.querySelector<HTMLButtonElement>(".delete-class")!;
        deleteButton.onclick = () => {
          if (!window.confirm("ລຶບຄາບຮຽນນີ້ບໍ?")) return;
          deleteButton.disabled = true;
          void (async () => {
            try {
              const { error: problem } = await supabase.from("class_schedule").delete().eq("id", row.id);
              if (problem) { message.textContent = problem.message; return; }
              if (editing === row.id) reset();
              message.textContent = "ລຶບແລ້ວ";
              await refresh();
            } finally { deleteButton.disabled = false; }
          })();
        };
        section.append(item);
      }
      list.append(section);
    }
  }

  cancel.onclick = () => { reset(); message.textContent = ""; };
  form.onsubmit = event => {
    event.preventDefault();
    const subject = field("subject").value.trim();
    const start = field("start").value;
    const end = field("end").value;
    if (!subject || (end && end <= start)) {
      message.textContent = "ກະລຸນາກວດຊື່ວິຊາ ແລະ ເວລາໃຫ້ຖືກຕ້ອງ";
      return;
    }
    const values = {
      subject, day_of_week: Number(field("day").value),
      start_time: start, end_time: end || null, location: field("location").value.trim() || null,
    };
    submit.disabled = true;
    void (async () => {
      try {
        const result = editing
          ? await supabase.from("class_schedule").update(values).eq("id", editing)
          : await supabase.from("class_schedule").insert(values);
        if (result.error) { message.textContent = result.error.message; return; }
        reset();
        message.textContent = "ບັນທຶກແລ້ວ";
        await refresh();
      } finally { submit.disabled = false; }
    })();
  };
  await refresh();
}
