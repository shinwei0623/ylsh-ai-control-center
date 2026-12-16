const STAFF = [
  { id: "stark", name: "Stark", role: "幕僚長", robe: "#2f5f9e" },
  { id: "natasha", name: "娜塔莎", role: "日日學", robe: "#b84a3a" },
  { id: "pepper", name: "小辣椒", role: "數位合作社", robe: "#e7a0b0" },
  { id: "vision", name: "幻視", role: "校園任務後台", robe: "#e6c36a" },
  { id: "cleant", name: "克林特", role: "整潔評分・日報", robe: "#f7f4ee" },
  { id: "daredevil", name: "夜魔俠", role: "智能改考卷", robe: "#2a2a2a" },
  { id: "strange", name: "史傳奇", role: "創意製作", robe: "#e7d3a1" },
  { id: "thor", name: "索爾", role: "即時創意", robe: "#3d5a99" },
  { id: "rogers", name: "羅傑斯", role: "教會與家庭", robe: "#d8c3a5" },
  { id: "wanda", name: "汪達", role: "助理・職務未定", robe: "#c9a0d4" },
  { id: "ultron", name: "奧創", role: "助理・職務未定", robe: "#6a7a4a" },
  { id: "caesar", name: "凱撒", role: "外部顧問・GPT", robe: "#6b3fa0" },
  { id: "claude", name: "Claude", role: "外部顧問", robe: "#8c3a2f" },
  { id: "gemini", name: "Gemini", role: "外部顧問・雙人一座", robe: "#2f7c78" },
];
const ROWS = [
  ["natasha", "pepper", "stark", "daredevil"],
  ["vision", "cleant", "rogers", "ultron"],
  ["strange", "thor", "wanda"],
  ["caesar", "claude", "gemini"],
];
const LABEL = { stuck: "卡住了", working: "工作中", standby: "待命", done: "已完成" };
const $ = (id) => document.getElementById(id);
const staffById = new Map(STAFF.map((person) => [person.id, person]));
let board = null;
let lastCopy = "";
const copyTimers = new WeakMap();

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function personName(id) {
  return staffById.get(id)?.name || "任務板沒寫負責人";
}

function bubbleLabel(state) {
  const base = LABEL[state.status] || "待命";
  return state.sample ? `示意・${base}` : base;
}

function isSeated(state) {
  return !state.sample && (state.status === "working" || state.status === "stuck");
}

function starkUrl() {
  try {
    const raw = localStorage.getItem("ylsh-stark-url") || "";
    if (!raw) return "";
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.toString();
  } catch {
    return "";
  }
}

function questionForTask(task) {
  const lines = [
    "Stark，請看這張卡。我只問現況，不新增工作。",
    task.sample ? "這張是版面示意，不是任務板原文。" : "這張來自任務板解析，欄位是判斷出來的。",
    `負責：${personName(task.owner_id)}`,
    `任務：${task.title}`,
    `狀態：${LABEL[task.status] || task.status}`,
    `卡在：${task.blocked_step || "沒寫"}`,
    `在等：${task.waiting_for || "沒寫"}`,
    "請依任務板原文回答。",
  ];
  return lines.join("\n").slice(0, 1500);
}

function questionForPerson(person, tasks) {
  if (!board || board.mode !== "private") {
    return `Stark，公開摘要只看得到${person.name}是${bubbleLabel(stateFor(person.id))}。請依任務板說明，不要把任務細節貼回公開頁。`;
  }
  const real = tasks.filter((task) => task.owner_id === person.id && !task.sample);
  const lines = [`Stark，我想問${person.name}現在手上的工作。只問現況，不派新工作。`];
  if (!real.length) lines.push("任務板沒有寫給這位的工作。");
  real.forEach((task) => lines.push(`- ${task.title}（${LABEL[task.status]}）卡在：${task.blocked_step}`));
  lines.push("請依任務板原文回答。");
  return lines.join("\n").slice(0, 1500);
}

function stateFor(id) {
  const found = (board?.employees || []).find((person) => person.id === id);
  return found || { status: "standby", sample: false };
}

function legacyCopy(text) {
  const previous = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    if (previous && previous.focus) previous.focus({ preventScroll: true });
  }
}

function reportCopy(button, ok) {
  const tip = $("copy-status");
  clearTimeout(copyTimers.get(button));
  button.removeAttribute("data-copied");
  button.removeAttribute("data-failed");
  let message = ok ? "已複製，貼給 Stark 就好" : "沒複製成功，請再按一次";
  if (message === lastCopy) message += "\u00A0";
  lastCopy = message;
  tip.textContent = "";
  button.setAttribute(ok ? "data-copied" : "data-failed", "");
  tip.setAttribute("data-show", "");
  requestAnimationFrame(() => { tip.textContent = message; });
  copyTimers.set(button, setTimeout(() => {
    button.removeAttribute("data-copied");
    button.removeAttribute("data-failed");
    tip.textContent = "";
    tip.removeAttribute("data-show");
  }, 2500));
}

async function askStark(button, text) {
  const url = starkUrl();
  if (url) window.open(url, "_blank", "noopener,noreferrer");
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    try { ok = legacyCopy(text); } catch { ok = false; }
  }
  reportCopy(button, ok);
}

function askButton(label, text) {
  const button = el("button", "問 Stark", "ask");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => { askStark(button, text); });
  return button;
}

function badge(text, className) {
  return el("span", text, `badge ${className}`);
}

function taskCard(task) {
  const card = el("article", null, `card${task.needs_lead ? " lead" : ""}${task.sample ? " sample" : ""}${task.status === "working" ? " working" : ""}`);
  const head = el("div", null, "card-head");
  head.append(el("span", personName(task.owner_id), "who"));
  if (task.needs_lead) head.append(badge("等組長", "lead"));
  if (task.sample) head.append(badge("示意", "sample"));
  head.append(askButton(`問 Stark：${personName(task.owner_id)}的${task.title}`, questionForTask(task)));
  card.append(head);
  card.append(el("h3", task.title));
  card.append(el("p", `卡在：${task.blocked_step || "沒寫"}`, "step"));
  card.append(el("p", `在等：${task.waiting_for || "沒寫"}`, "wait"));
  card.append(el("p", task.waiting_basis || "", "basis"));
  if (task.owner_note) card.append(el("p", task.owner_note, "meta"));
  if (!task.sample && task.status_text) {
    const more = document.createElement("details");
    more.append(el("summary", "狀態原文"));
    more.append(el("p", task.status_text));
    if (task.redacted) more.append(el("p", "網址、信箱、長編號和憑證已略過。", "meta"));
    card.append(more);
  }
  return card;
}

function renderStuck(tasks) {
  const section = $("stuck");
  section.replaceChildren();
  section.className = "zone stuck";
  const title = el("h2", "卡住區");
  title.id = "stuck-title";
  section.append(title);
  const counts = board.counts || {};
  section.append(el("p", `卡住 ${counts.tasks_stuck ?? 0} 件，其中在等組長 ${counts.tasks_waiting_for_lead ?? 0} 件。`, "meta"));
  if (board.mode !== "private") {
    section.append(el("p", "公開頁不寫任務名稱，也不寫卡在哪一步。", "meta"));
    return;
  }
  const stuck = tasks.filter((task) => task.status === "stuck");
  const real = stuck.filter((task) => !task.sample);
  const samples = stuck.filter((task) => task.sample);
  const list = el("div", null, "cards stuck-cards");
  real.sort((a, b) => Number(b.needs_lead) - Number(a.needs_lead));
  real.forEach((task) => list.append(taskCard(task)));
  section.append(list);
  if (!real.length) section.append(el("p", "任務板目前沒有卡住的列。", "empty"));
  if (samples.length) {
    section.append(el("h3", "示意卡，不是任務板"));
    const sampleList = el("div", null, "cards");
    samples.forEach((task) => sampleList.append(taskCard(task)));
    section.append(sampleList);
  }
}

function renderWorking(tasks) {
  const section = $("working");
  section.replaceChildren();
  if (board.mode !== "private") {
    section.hidden = true;
    return;
  }
  const rows = tasks.filter((task) => task.status === "working" && !task.sample);
  section.hidden = false;
  section.className = "zone";
  const title = el("h2", "進行中");
  title.id = "working-title";
  section.append(title);
  if (!rows.length) {
    section.append(el("p", "目前沒有進行中的列。", "empty"));
    return;
  }
  const list = el("div", null, "cards");
  rows.forEach((task) => list.append(taskCard(task)));
  section.append(list);
}

function portrait(person) {
  const figure = el("span", null, "figure");
  const robe = el("span", null, "robe");
  robe.style.setProperty("--robe", person.robe);
  robe.setAttribute("aria-hidden", "true");
  const img = document.createElement("img");
  img.alt = "";
  img.hidden = true;
  img.decoding = "async";
  if (/^[a-z]+$/.test(person.id)) img.src = `assets/staff/${person.id}.webp`;
  img.addEventListener("load", () => {
    img.hidden = false;
    robe.hidden = true;
  });
  img.addEventListener("error", () => {
    const note = document.getElementById("photo-note");
    if (note) note.hidden = false;
  });
  figure.append(robe, img);
  return figure;
}

function renderRoom() {
  const section = $("room");
  section.replaceChildren();
  section.className = "room";
  const boardNote = el("div", null, "board");
  boardNote.append(el("h2", "公布欄"));
  boardNote.append(el("p", "這面牆只公布現況，不在這裡派工。", "note"));
  if (board.mode === "private") {
    const unassigned = (board.tasks || []).filter((task) => !task.sample && !task.owner_id && task.status !== "done").length;
    boardNote.append(el("p", `有 ${unassigned} 件進行或卡住的事，任務板沒寫負責人。`, "note"));
  } else {
    boardNote.append(el("p", "公開頁只看誰在忙，不寫任務內容。", "note"));
  }
  boardNote.append(el("p", "沒有進行中或卡住的工作，座位就空著。點名牌可以看已完成的事。", "note"));
  const photoNote = el("p", "定稿人物圖還沒放進來，座位先用服裝色。", "note");
  photoNote.id = "photo-note";
  photoNote.hidden = true;
  boardNote.append(photoNote);
  section.append(boardNote);
  const seats = el("div", null, "seats");
  const wide = new Set(ROWS[2].concat(ROWS[3]));
  ROWS.flat().forEach((id) => {
    const person = staffById.get(id);
    const state = stateFor(id);
    const seated = isSeated(state);
    const seat = el("div", null, `${wide.has(id) ? "seat wide" : "seat"}${seated ? "" : " empty"}`);
    const open = el("button", null, "seat-open");
    open.type = "button";
    open.append(seated ? portrait(person) : el("span", null, "figure vacant"), el("span", person.name, "who"), el("span", person.role, "role"));
    open.addEventListener("click", () => openPerson(person));
    const ask = askButton(`問 Stark：${person.name}`, questionForPerson(person, board.tasks || []));
    if (seated) {
      const bubble = el("p", null, `bubble ${state.status}`);
      const dot = el("span", null, "dot");
      dot.setAttribute("aria-hidden", "true");
      bubble.append(dot, document.createTextNode(bubbleLabel(state)));
      seat.append(bubble);
    }
    seat.append(open, ask);
    seats.append(seat);
  });
  section.append(seats);
}

function renderDone(tasks) {
  const box = $("done");
  box.replaceChildren();
  if (board.mode !== "private") {
    box.hidden = true;
    return;
  }
  const done = tasks.filter((task) => task.status === "done" && !task.sample);
  box.hidden = false;
  box.append(el("summary", `已完成的列（${done.length}）`));
  const list = el("ul", null, "done-list");
  done.forEach((task) => {
    const item = document.createElement("li");
    item.append(el("span", `${task.title}。${personName(task.owner_id)}。`));
    list.append(item);
  });
  box.append(list);
}

function renderLegend() {
  const footer = $("legend");
  footer.replaceChildren();
  footer.className = "legend-wrap";
  const row = el("div", null, "legend");
  ["working", "standby", "stuck"].forEach((status) => {
    const item = el("span", null, `bubble ${status}`);
    const dot = el("span", null, "dot");
    dot.setAttribute("aria-hidden", "true");
    item.append(dot, document.createTextNode(LABEL[status]));
    row.append(item);
  });
  footer.append(row);
}

function renderBanner() {
  const banner = $("banner");
  if (board.mode !== "private") {
    banner.textContent = `${board.source_note || "這是公開摘要。"} 完整任務在私人看板，這次還沒發布。`;
    return;
  }
  const source = board.source || {};
  const bits = [
    "任務板沒有固定的負責人和狀態欄。卡片上的負責人和「在等誰」是從原文判斷的，原文附在卡片裡。",
    source.note || "",
    source.ref ? `讀取：${source.ref}` : "",
  ];
  banner.textContent = bits.filter(Boolean).join(" ");
}

function render() {
  const tasks = board.mode === "private" ? (board.tasks || []) : [];
  renderBanner();
  renderStuck(tasks);
  renderWorking(tasks);
  renderRoom();
  renderDone(tasks);
  renderLegend();
}

function openPerson(person) {
  const dialog = $("person");
  $("person-title").textContent = person.name;
  const body = $("person-body");
  body.replaceChildren();
  body.append(el("p", person.role, "meta"));
  body.append(el("p", `現在：${bubbleLabel(stateFor(person.id))}`));
  if (board.mode !== "private") {
    body.append(el("p", "公開頁不顯示這位手上的任務。"));
  } else {
    const mine = (board.tasks || []).filter((task) => task.owner_id === person.id);
    const real = mine.filter((task) => !task.sample);
    const samples = mine.filter((task) => task.sample);
    if (!real.length) body.append(el("p", "任務板沒有寫給這位的工作。", "empty"));
    real.forEach((task) => body.append(taskCard(task)));
    if (samples.length) {
      body.append(el("h2", "示意"));
      samples.forEach((task) => body.append(taskCard(task)));
    }
  }
  body.append(askButton(`問 Stark：${person.name}`, questionForPerson(person, board.tasks || [])));
  dialog.showModal();
}

function openSettings() {
  const input = $("stark-url");
  input.value = starkUrl();
  $("settings-error").hidden = true;
  $("settings").showModal();
}

function saveSettings(event) {
  event.preventDefault();
  const input = $("stark-url");
  if (input.dataset.composing === "1") return;
  const raw = input.value.trim();
  const error = $("settings-error");
  if (!raw) {
    localStorage.removeItem("ylsh-stark-url");
    $("settings").close();
    return;
  }
  let url;
  try { url = new URL(raw); } catch { url = null; }
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) {
    error.hidden = false;
    error.textContent = "只接受 http 或 https 網址。";
    return;
  }
  localStorage.setItem("ylsh-stark-url", url.toString());
  $("settings").close();
}

function wireDialogs() {
  $("person-close").addEventListener("click", () => $("person").close());
  $("settings-close").addEventListener("click", () => $("settings").close());
  $("open-settings").addEventListener("click", openSettings);
  $("settings-form").addEventListener("submit", saveSettings);
  $("settings-clear").addEventListener("click", () => {
    localStorage.removeItem("ylsh-stark-url");
    $("stark-url").value = "";
    $("settings").close();
  });
  const input = $("stark-url");
  input.addEventListener("compositionstart", () => { input.dataset.composing = "1"; });
  input.addEventListener("compositionend", () => { input.dataset.composing = "0"; });
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    for (const dialog of document.querySelectorAll("dialog[closedby='any']")) {
      let pressedOutside = false;
      const outside = (event) => {
        const rect = dialog.getBoundingClientRect();
        return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
      };
      dialog.addEventListener("pointerdown", (event) => { pressedOutside = outside(event); });
      dialog.addEventListener("pointerup", (event) => {
        if (pressedOutside && outside(event)) dialog.close();
      });
    }
  }
}

async function load() {
  const endpoint = document.body.dataset.endpoint || "office-public.json";
  const error = $("error");
  try {
    const response = await fetch(endpoint, { cache: "no-store" });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    if (!data || (data.mode !== "public" && data.mode !== "private")) throw new Error("format");
    board = data.mode === "private" ? data : { ...data, tasks: [], mode: "public" };
    error.hidden = true;
    render();
  } catch {
    error.hidden = false;
    error.textContent = endpoint === "/api/office"
      ? "讀不到完整看板。請確認已登入，或稍後再試。"
      : "讀不到公開摘要。請稍後重新整理。";
  }
}

wireDialogs();
load();
