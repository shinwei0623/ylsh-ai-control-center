import { readFileSync, writeFileSync } from "node:fs";
import { parseTaskBoard, tasksFromOfficeJson, toPublicSnapshot } from "./parse.mjs";

const args = process.argv.slice(2);
function flag(name) {
  const index = args.indexOf(name);
  return index === -1 ? "" : args[index + 1] || "";
}

const markdown = readFileSync(flag("--markdown"), "utf8");
const parsed = parseTaskBoard(markdown);
const updatedAt = flag("--updated-at") || new Date().toISOString();
const publicOut = flag("--public");
const suggestedOut = flag("--suggested");

if (publicOut) {
  writeFileSync(publicOut, `${JSON.stringify(toPublicSnapshot(parsed.tasks, updatedAt), null, 2)}\n`);
}
if (suggestedOut) {
  const suggested = {
    schema_version: 1,
    review: "suggested",
    source: "knowledge/TASK_BOARD.md",
    note: "這是從任務板表格判斷出來的建議欄位，不是改寫。任務敘述仍以 TASK_BOARD.md 為準。核定前請把 review 留成 suggested。",
    tasks: parsed.tasks.map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      owner_id: task.owner_id,
      owner_note: task.owner_note,
      needs_lead: task.needs_lead,
      waiting_for: task.waiting_for,
      waiting_basis: task.waiting_basis,
      blocked_step: task.blocked_step,
      status_text: task.status_text,
      inferred: true,
    })),
  };
  tasksFromOfficeJson(suggested);
  writeFileSync(suggestedOut, `${JSON.stringify(suggested, null, 2)}\n`);
}
console.log(JSON.stringify({ tasks: parsed.tasks.length, counts: toPublicSnapshot(parsed.tasks, updatedAt).counts }));
