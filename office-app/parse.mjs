import { createHash } from "node:crypto";

export const STAFF = [
  { id: "stark", name: "Stark", role: "幕僚長", group: "內部" },
  { id: "natasha", name: "娜塔莎", role: "日日學", group: "內部" },
  { id: "pepper", name: "小辣椒", role: "數位合作社", group: "內部" },
  { id: "vision", name: "幻視", role: "校園任務後台", group: "內部" },
  { id: "cleant", name: "克林特", role: "整潔評分・日報", group: "內部" },
  { id: "daredevil", name: "夜魔俠", role: "智能改考卷", group: "內部" },
  { id: "strange", name: "史傳奇", role: "創意製作", group: "內部" },
  { id: "thor", name: "索爾", role: "即時創意", group: "內部" },
  { id: "rogers", name: "羅傑斯", role: "教會與家庭", group: "內部" },
  { id: "wanda", name: "汪達", role: "助理・職務未定", group: "內部" },
  { id: "ultron", name: "奧創", role: "助理・職務未定", group: "內部" },
  { id: "caesar", name: "凱撒", role: "外部顧問・GPT", group: "外部" },
  { id: "claude", name: "Claude", role: "外部顧問", group: "外部" },
  { id: "gemini", name: "Gemini", role: "外部顧問・雙人一座", group: "外部" },
];

export const SEAT_ROWS = [
  ["natasha", "pepper", "stark", "daredevil"],
  ["vision", "cleant", "rogers", "ultron"],
  ["strange", "thor", "wanda"],
  ["caesar", "claude", "gemini"],
];

const STAFF_IDS = new Set(STAFF.map((person) => person.id));
const NEEDS_LEAD = /等使用者|待使用者|等組長|待組長|向使用者確認|使用者確認|待決定/;
const OWNER_RULES = [
  [/娜塔莎|natasha/i, "natasha"],
  [/小辣椒|pepper/i, "pepper"],
  [/幻視|(?:^|[^A-Za-z])vision(?:[^A-Za-z]|$)/i, "vision"],
  [/克林特|cleant|clint/i, "cleant"],
  [/夜魔俠|daredevil/i, "daredevil"],
  [/史傳奇|strange/i, "strange"],
  [/索爾|(?:^|[^A-Za-z])thor(?:[^A-Za-z]|$)/i, "thor"],
  [/羅傑斯|rogers/i, "rogers"],
  [/汪達|wanda/i, "wanda"],
  [/奧創|ultron/i, "ultron"],
  [/凱撒|caesar/i, "caesar"],
  [/gemini/i, "gemini"],
  [/claude/i, "claude"],
  [/(?:^|[^A-Za-z])stark(?:[^A-Za-z]|$)/i, "stark"],
  [/ai:gpt|(?:^|[^A-Za-z])gpt(?:[^A-Za-z]|$)/i, "caesar"],
];

export const PUBLIC_NOTE = "去識別化摘要。只留人數與座位狀態。沒有任務名稱、步驟、網址或憑證。這是人工留下的快照，不是自動同步。";

export function sanitizeText(input) {
  let text = String(input ?? "");
  let redacted = false;
  const replace = (pattern, replacement) => {
    const next = text.replace(pattern, replacement);
    if (next !== text) redacted = true;
    text = next;
  };
  replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:)[^)\s]+\)/g, "$1");
  replace(/https?:\/\/\S+/g, "〔網址已省略〕");
  replace(/\bjavascript:\S+/gi, "〔已省略〕");
  replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "〔信箱已省略〕");
  replace(/\bsha256:[a-f0-9]+\b/gi, "〔校驗已省略〕");
  replace(/\b(?:ghp_|github_pat_|gho_|sk-|AIza|AKIA)[A-Za-z0-9_-]{8,}\b/g, "〔憑證已省略〕");
  replace(/\b[A-Z][A-Z0-9_]{2,}(?:KEY|TOKEN|SECRET|PASSWORD)\b/g, "〔憑證已省略〕");
  replace(/\b(?=[a-f0-9]*[a-f])[a-f0-9]{8,}\b/gi, "〔編號已省略〕");
  text = text.replace(/\s+/g, " ").trim();
  return { text, redacted };
}

function excerptAround(text, pattern) {
  const match = String(text).match(pattern);
  if (!match || match.index == null) return "";
  const start = Math.max(0, match.index - 8);
  const end = Math.min(text.length, match.index + match[0].length + 70);
  let slice = text.slice(start, end).trim();
  if (start > 0) slice = `…${slice}`;
  if (end < text.length) slice = `${slice}…`;
  return slice;
}

export function classifyStatus(status) {
  const text = String(status ?? "");
  if (/已完成/.test(text) && !/未完成/.test(text)) {
    return { status: "done", needs_lead: false, waiting_for: "", waiting_basis: "狀態原文寫了已完成" };
  }
  if (NEEDS_LEAD.test(text)) {
    return { status: "stuck", needs_lead: true, waiting_for: "組長", waiting_basis: "狀態原文寫到要等使用者" };
  }
  if (/待|未合併|未實作|BLOCKED/i.test(text)) {
    return {
      status: "stuck",
      needs_lead: false,
      waiting_for: waitingFor(text),
      waiting_basis: "狀態原文有待辦，但沒寫在等組長",
    };
  }
  if (/已合併/.test(text) && /持續/.test(text)) {
    return { status: "working", needs_lead: false, waiting_for: "", waiting_basis: "狀態原文是已合併且持續增補" };
  }
  if (/已合併|已發布|已核准|已審閱|已同意/.test(text)) {
    return { status: "done", needs_lead: false, waiting_for: "", waiting_basis: "狀態原文寫了已合併、已發布或已同意" };
  }
  if (/進行中|實作中|持續/.test(text)) {
    return { status: "working", needs_lead: false, waiting_for: "", waiting_basis: "狀態原文寫了進行中" };
  }
  return { status: "standby", needs_lead: false, waiting_for: "", waiting_basis: "狀態原文對不到進行、卡住或完成" };
}

function waitingFor(text) {
  if (/待合併|未合併/.test(text)) return "合併決定";
  if (/live|實機|證據/.test(text)) return "實機證據";
  if (/匯出|藝廊/.test(text)) return "最新匯出";
  if (/授權/.test(text)) return "另一個帳號授權";
  return "任務板沒寫在等誰";
}

function findOwner(title, status) {
  const haystack = `${title}\n${status}`;
  for (const [pattern, id] of OWNER_RULES) {
    if (pattern.test(haystack)) return id;
  }
  return null;
}

function ownerNote(status, ownerId) {
  if (ownerId) return "狀態原文點到這位";
  const match = String(status).match(/主要修改者[:：]?\s*([^\s；。，]{1,80})/);
  if (match) {
    const name = sanitizeText(match[1]).text;
    return name ? `任務板寫的修改者對不到座位：${name}` : "任務板沒寫負責人";
  }
  return "任務板沒寫負責人";
}

function splitRow(line) {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|")) text = text.slice(0, -1);
  return text.split("|").map((cell) => cell.trim());
}

export function taskId(title) {
  return `t-${createHash("sha256").update(String(title)).digest("hex").slice(0, 10)}`;
}

function blockedStep(status, evidence, judged, promoted) {
  if (promoted) return excerptAround(evidence, NEEDS_LEAD);
  if (judged.needs_lead) return excerptAround(status, NEEDS_LEAD) || status.slice(0, 90);
  if (judged.status === "stuck") return excerptAround(status, /待[^。；]{0,40}|未合併|未實作/) || status.slice(0, 90);
  return status.slice(0, 90);
}

export function parseTaskBoard(markdown) {
  const lines = String(markdown ?? "").replace(/\r\n/g, "\n").split("\n");
  const tasks = [];
  const warnings = [];
  let inTable = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) {
      if (inTable) break;
      continue;
    }
    const cells = splitRow(trimmed);
    if (cells.length < 2) continue;
    if (/^任務$/.test(cells[0])) {
      inTable = true;
      continue;
    }
    if (/^[-:| ]+$/.test(trimmed)) {
      inTable = true;
      continue;
    }
    inTable = true;
    const titleRaw = cells[0];
    const statusRaw = cells[1] || "";
    const evidenceRaw = cells[2] || "";
    if (!titleRaw || titleRaw === "---") continue;
    let judged = classifyStatus(statusRaw);
    let promoted = false;
    if (judged.status !== "done" && NEEDS_LEAD.test(evidenceRaw) && !judged.needs_lead) {
      judged = {
        status: "stuck",
        needs_lead: true,
        waiting_for: "組長",
        waiting_basis: "證據或入口欄寫到要等使用者",
      };
      promoted = true;
    }
    const ownerId = findOwner(titleRaw, statusRaw);
    const step = sanitizeText(blockedStep(statusRaw, evidenceRaw, judged, promoted));
    const statusText = sanitizeText(statusRaw);
    const title = sanitizeText(titleRaw);
    tasks.push({
      id: taskId(titleRaw),
      title: title.text,
      status: judged.status,
      owner_id: ownerId,
      owner_note: ownerNote(statusRaw, ownerId),
      needs_lead: judged.needs_lead,
      waiting_for: judged.waiting_for,
      waiting_basis: judged.waiting_basis,
      blocked_step: step.text,
      status_text: statusText.text.slice(0, 400),
      redacted: title.redacted || step.redacted || statusText.redacted,
      inferred: true,
      sample: false,
      promoted_from_evidence: promoted,
    });
  }
  if (!tasks.length) warnings.push("任務板表格是空的");
  return { tasks, warnings };
}

export const SAMPLE_TASKS = [
  {
    id: "sample-natasha",
    title: "日日學",
    status: "stuck",
    owner_id: "natasha",
    owner_note: "示意卡，任務板沒有這件事",
    needs_lead: true,
    waiting_for: "組長",
    waiting_basis: "版面示意",
    blocked_step: "等組長看截圖",
    status_text: "示意：等組長看截圖",
    redacted: false,
    inferred: false,
    sample: true,
    promoted_from_evidence: false,
  },
  {
    id: "sample-stark",
    title: "Charming 同步",
    status: "stuck",
    owner_id: "stark",
    owner_note: "示意卡，任務板沒有這件事",
    needs_lead: true,
    waiting_for: "組長",
    waiting_basis: "版面示意",
    blocked_step: "等組長設金鑰",
    status_text: "示意：等組長設金鑰",
    redacted: false,
    inferred: false,
    sample: true,
    promoted_from_evidence: false,
  },
  {
    id: "sample-strange",
    title: "動畫樣片",
    status: "stuck",
    owner_id: "strange",
    owner_note: "示意卡，任務板沒有這件事",
    needs_lead: true,
    waiting_for: "組長",
    waiting_basis: "版面示意",
    blocked_step: "等組長確認配音",
    status_text: "示意：等組長確認配音",
    redacted: false,
    inferred: false,
    sample: true,
    promoted_from_evidence: false,
  },
];

export function withSamples(tasks) {
  return [...tasks, ...SAMPLE_TASKS];
}

function realOpen(tasks, id) {
  return tasks.filter((task) => !task.sample && task.owner_id === id && task.status !== "done");
}

export function bubbleFor(id, tasks) {
  const real = realOpen(tasks, id);
  if (real.some((task) => task.status === "stuck")) return { status: "stuck", sample: false };
  if (real.some((task) => task.status === "working")) return { status: "working", sample: false };
  if (real.length) return { status: "standby", sample: false };
  const samples = tasks.filter((task) => task.sample && task.owner_id === id && task.status !== "done");
  if (samples.some((task) => task.status === "stuck")) return { status: "stuck", sample: true };
  if (samples.some((task) => task.status === "working")) return { status: "working", sample: true };
  return { status: "standby", sample: false };
}

export function employeeStates(tasks) {
  return STAFF.map((person) => ({ id: person.id, ...bubbleFor(person.id, tasks) }));
}

export function countTasks(tasks) {
  const real = tasks.filter((task) => !task.sample);
  const employees = employeeStates(real);
  return {
    tasks_stuck: real.filter((task) => task.status === "stuck").length,
    tasks_working: real.filter((task) => task.status === "working").length,
    tasks_done: real.filter((task) => task.status === "done").length,
    tasks_waiting_for_lead: real.filter((task) => task.needs_lead && task.status !== "done").length,
    people_stuck: employees.filter((person) => person.status === "stuck").length,
    people_working: employees.filter((person) => person.status === "working").length,
    people_standby: employees.filter((person) => person.status === "standby").length,
  };
}

export function toPublicSnapshot(tasks, updatedAt) {
  const real = tasks.filter((task) => !task.sample);
  return {
    schema_version: 1,
    mode: "public",
    updated_at: updatedAt,
    source_note: PUBLIC_NOTE,
    counts: countTasks(real),
    employees: employeeStates(real).map((person) => ({ id: person.id, status: person.status })),
  };
}

const STATUSES = new Set(["stuck", "working", "standby", "done"]);

export function tasksFromOfficeJson(data) {
  if (!data || data.schema_version !== 1 || !Array.isArray(data.tasks)) {
    throw new Error("office.json 格式不對");
  }
  return data.tasks.map((task, index) => {
    const title = sanitizeText(task.title);
    const statusText = sanitizeText(task.status_text || "");
    const step = sanitizeText(task.blocked_step || "");
    const waiting = sanitizeText(task.waiting_for || "");
    const basis = sanitizeText(task.waiting_basis || "");
    const note = sanitizeText(task.owner_note || "");
    const owner = STAFF_IDS.has(task.owner_id) ? task.owner_id : null;
    return {
      id: typeof task.id === "string" && /^[a-z0-9-]{1,40}$/.test(task.id) ? task.id : `json-${index}`,
      title: title.text || "未命名",
      status: STATUSES.has(task.status) ? task.status : "standby",
      owner_id: owner,
      owner_note: note.text,
      needs_lead: task.needs_lead === true,
      waiting_for: waiting.text,
      waiting_basis: basis.text,
      blocked_step: step.text,
      status_text: statusText.text.slice(0, 400),
      redacted: title.redacted || statusText.redacted || step.redacted,
      inferred: task.inferred !== false,
      sample: false,
      promoted_from_evidence: false,
    };
  });
}

export function buildPayload({ tasks, source, includeSamples }) {
  const shown = includeSamples ? withSamples(tasks) : tasks;
  return {
    schema_version: 1,
    mode: "private",
    availability: "ready",
    source,
    counts: countTasks(shown),
    employees: employeeStates(shown),
    tasks: shown,
  };
}
