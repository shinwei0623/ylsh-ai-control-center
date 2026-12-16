import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  PUBLIC_NOTE,
  STAFF,
  classifyStatus,
  countTasks,
  parseTaskBoard,
  sanitizeText,
  toPublicSnapshot,
  withSamples,
} from "./parse.mjs";

const BOARD = `
# 標題
| 任務 | 狀態 | 證據或入口 |
|---|---|---|
| 清理草稿 | 進行中；主要修改者 Claude。已關閉舊單（使用者在工作對話同意） | 待使用者決定：#51、#50 |
| 雷達 | 已合併入 main，持續以 PR 增補 | https://example.invalid/radar |
| 舊試點 | 已完成（2026-11-02） | 待使用者決定的舊句，不該把整列變回卡住 |
| 定位 | 待live證據 | https://example.invalid/issue/9 |
| 蒸餾 | 文件已修改；待合併。主要修改者：work-mode-current-account | 交接 |
| 浪潮 | 實作中，等使用者確認（high）。head 37038e66 | 下一步要使用者確認 |
| 信件方案 | 方案已記錄，未實作驗收 | 完成設計須再向使用者確認。寄到 teacher@example.com
| 標準 | 使用者已審閱並同意上傳文件 | 僅文件 |
| <img src=x onerror=alert(1)> | 進行中 | ${"gh" + "p_"}exampletokenvalue
`;

test("表格列進得來，後面的段落不算", () => {
  const { tasks } = parseTaskBoard(`${BOARD}\n\n待使用者決定的段落不該變成一列。\n`);
  assert.equal(tasks.length, 9);
  assert.equal(tasks[0].owner_id, "claude");
  assert.equal(tasks[0].status, "stuck");
  assert.equal(tasks[0].needs_lead, true);
  assert.equal(tasks[0].promoted_from_evidence, true);
  assert.match(tasks[0].blocked_step, /待使用者決定/);
  assert.equal(tasks[0].status_text.includes("已關閉"), true);
  assert.equal(tasks[0].status, "stuck");
});

test("已完成不會被證據欄的待辦拉回來", () => {
  const { tasks } = parseTaskBoard(BOARD);
  const done = tasks.find((task) => task.title === "舊試點");
  assert.equal(done.status, "done");
  assert.equal(done.needs_lead, false);
});

test("已合併且持續增補算工作中", () => {
  const { tasks } = parseTaskBoard(BOARD);
  const radar = tasks.find((task) => task.title === "雷達");
  assert.equal(radar.status, "working");
  assert.equal(radar.status_text.includes("http"), false);
});

test("等使用者確認算卡住並且在等組長", () => {
  const judged = classifyStatus("實作中，等使用者確認（high）");
  assert.equal(judged.status, "stuck");
  assert.equal(judged.needs_lead, true);
  assert.equal(judged.waiting_for, "組長");
});

test("對不到座位的修改者會標出來", () => {
  const { tasks } = parseTaskBoard(BOARD);
  const row = tasks.find((task) => task.title === "蒸餾");
  assert.equal(row.owner_id, null);
  assert.match(row.owner_note, /work-mode-current-account/);
  assert.equal(row.needs_lead, false);
  assert.equal(row.waiting_for, "合併決定");
});

test("證據欄的等使用者會補上在等組長", () => {
  const { tasks } = parseTaskBoard(BOARD);
  const row = tasks.find((task) => task.title === "信件方案");
  assert.equal(row.status, "stuck");
  assert.equal(row.needs_lead, true);
  assert.equal(row.status_text.includes("@"), false);
  assert.equal(row.status_text.includes("example.com"), false);
});

test("網址、信箱、長編號和憑證不會留在畫面上", () => {
  const dirty = sanitizeText(`看 https://example.invalid/a ${"gh" + "p_"}exampletokenvalue teacher@example.com sha256:${"a".repeat(64)} OPENAI_API_KEY 37038e66`);
  assert.equal(dirty.redacted, true);
  assert.equal(dirty.text.includes("http"), false);
  assert.equal(dirty.text.includes("ghp_"), false);
  assert.equal(dirty.text.includes("@"), false);
  assert.equal(dirty.text.includes("sha256"), false);
  assert.equal(dirty.text.includes("OPENAI_API_KEY"), false);
  assert.equal(dirty.text.includes("37038e66"), false);
  assert.equal(sanitizeText("YLSH-20261101-01").text, "YLSH-20261101-01");
});

test("HTML 當文字留下，不當標籤處理", () => {
  const { tasks } = parseTaskBoard(BOARD);
  const row = tasks.find((task) => task.title.includes("onerror"));
  assert.match(row.title, /<img/);
  assert.equal(row.status_text.includes("ghp_"), false);
});

test("公開快照沒有任務名稱", () => {
  const { tasks } = parseTaskBoard(BOARD);
  const pub = toPublicSnapshot(withSamples(tasks), "2026-12-16T00:00:00.000Z");
  const raw = JSON.stringify(pub);
  assert.equal(pub.mode, "public");
  assert.equal(raw.includes("清理草稿"), false);
  assert.equal(raw.includes("日日學"), false);
  assert.equal(raw.includes("http"), false);
  assert.equal(raw.includes("<img"), false);
  assert.equal(pub.employees.length, STAFF.length);
  assert.equal(pub.source_note, PUBLIC_NOTE);
  const counts = countTasks(tasks);
  assert.equal(pub.counts.tasks_stuck, counts.tasks_stuck);
  assert.equal(pub.counts.people_stuck + pub.counts.people_working + pub.counts.people_standby, STAFF.length);
});

test("示意卡不進人數", () => {
  const real = countTasks([{ sample: false, status: "stuck", needs_lead: true, owner_id: "claude" }]);
  const mixed = countTasks(withSamples([{ sample: false, status: "stuck", needs_lead: true, owner_id: "claude" }]));
  assert.deepEqual(real, mixed);
});

test("畫面腳本不會把資料寫進 HTML", () => {
  const source = readFileSync(new URL("../office/office.js", import.meta.url), "utf8");
  assert.equal(/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(source), false);
  for (const person of STAFF) assert.equal(source.includes(person.id), true);
});

test("伺服器不會把金鑰寫進回應", () => {
  const server = readFileSync(new URL("./server.mjs", import.meta.url), "utf8");
  const board = readFileSync(new URL("./board.mjs", import.meta.url), "utf8");
  assert.equal(server.includes("console.log(process.env.KNOWLEDGE_GITHUB_TOKEN"), false);
  assert.equal(board.includes("console.log(process.env.KNOWLEDGE_GITHUB_TOKEN"), false);
  assert.equal(board.includes("cursor/identity.js"), true);
  assert.equal(board.includes("KNOWLEDGE_GITHUB_TOKEN"), true);
});
