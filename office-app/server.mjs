import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { getIdentity } from "../cursor/identity.js";
import { buildPayload, parseTaskBoard, tasksFromOfficeJson } from "./parse.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const REPO = "shinwei0623/ylsh-ai-knowledge";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

function send(res, status, body, type) {
  res.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(body);
}

function sendJson(res, status, payload) {
  send(res, status, JSON.stringify(payload), "application/json; charset=utf-8");
}

function safeRef(raw) {
  const ref = raw || "main";
  if (!/^[A-Za-z0-9._/-]{1,160}$/.test(ref) || ref.includes("..")) return null;
  return ref;
}

function staticPath(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath.split("?")[0]); } catch { return null; }
  if (decoded.includes("\0")) return null;
  const rel = decoded.replace(/^\/+/, "");
  if (!rel) return resolve(ROOT, "index.html");
  const parts = rel.split("/");
  if (parts.some((part) => part === ".." || part === "." || part.startsWith("."))) return null;
  if (rel.startsWith("cursor/") || rel.startsWith("office-app/") || rel.startsWith("node_modules/")) return null;
  const full = resolve(ROOT, rel);
  if (full !== ROOT && !full.startsWith(`${ROOT}${sep}`)) return null;
  return full;
}

async function githubFile(token, filePath, ref) {
  const url = new URL(`https://api.github.com/repos/${REPO}/contents/${filePath}`);
  url.searchParams.set("ref", ref);
  const response = await fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "user-agent": "ylsh-ai-office",
      "x-github-api-version": "2022-11-28",
    },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    const error = new Error("github");
    error.status = response.status;
    throw error;
  }
  const payload = await response.json();
  if (!payload || payload.encoding !== "base64" || typeof payload.content !== "string") {
    throw new Error("github-shape");
  }
  const text = Buffer.from(payload.content.replace(/\n/g, ""), "base64").toString("utf8");
  if (text.length > 800000) throw new Error("github-size");
  return { text, sha: typeof payload.sha === "string" ? payload.sha.slice(0, 12) : "" };
}

function localBoard() {
  if (process.env.CURSOR_APP_ID) return null;
  const filePath = process.env.OFFICE_TASK_BOARD_PATH;
  if (!filePath) return null;
  const full = resolve(filePath);
  if (!full.startsWith("/tmp/") || !existsSync(full)) return null;
  const text = readFileSync(full, "utf8");
  if (text.length > 800000) throw new Error("local-size");
  const revision = process.env.OFFICE_SOURCE_REVISION || "";
  return {
    text,
    source: {
      repo: REPO,
      path: "knowledge/TASK_BOARD.md",
      ref: process.env.OFFICE_SOURCE_REF || "local-file",
      revision: /^[a-f0-9]{7,40}$/.test(revision) ? revision.slice(0, 12) : "",
      format: "parsed-markdown",
      note: "這次用本機存下的任務板原文來預覽，沒有把原文放進公開網站。負責人和在等誰是解析結果。機器可讀格式尚未核定。",
    },
  };
}

async function loadBoard() {
  const local = localBoard();
  if (local) {
    const parsed = parseTaskBoard(local.text);
    return buildPayload({ tasks: parsed.tasks, source: local.source, includeSamples: true });
  }
  const token = (process.env.KNOWLEDGE_GITHUB_TOKEN || "").trim();
  if (!token) {
    return buildPayload({
      tasks: [],
      includeSamples: true,
      source: {
        repo: REPO,
        path: "knowledge/TASK_BOARD.md",
        ref: "",
        revision: "",
        format: "missing-token",
        note: "還沒有唯讀金鑰，所以現在只有示意卡。金鑰只放在伺服器的 Secrets，不會進到網頁。",
      },
    });
  }
  const ref = safeRef(process.env.OFFICE_KNOWLEDGE_REF || "main");
  if (!ref) throw new Error("bad-ref");
  const office = await githubFile(token, "knowledge/office.json", ref);
  if (office) {
    const data = JSON.parse(office.text);
    if (data && data.review === "approved" && data.schema_version === 1) {
      return buildPayload({
        tasks: tasksFromOfficeJson(data),
        includeSamples: false,
        source: {
          repo: REPO,
          path: "knowledge/office.json",
          ref,
          revision: office.sha,
          format: "approved-json",
          note: "讀的是已核定的機器可讀格式。任務敘述仍以任務板為準。",
        },
      });
    }
  }
  const board = await githubFile(token, "knowledge/TASK_BOARD.md", ref);
  if (!board) throw new Error("missing-board");
  const parsed = parseTaskBoard(board.text);
  const suggested = office ? "知識庫裡有一份尚未核定的建議格式，畫面仍直接讀任務板。" : "機器可讀格式尚未核定，畫面直接讀任務板表格。";
  return buildPayload({
    tasks: parsed.tasks,
    includeSamples: true,
    source: {
      repo: REPO,
      path: "knowledge/TASK_BOARD.md",
      ref,
      revision: board.sha,
      format: "parsed-markdown",
      note: suggested,
    },
  });
}

async function officeApi(req, res) {
  const identity = await getIdentity(req);
  if (!identity.verified || identity.kind !== "person") {
    sendJson(res, 401, { error: "完整看板只給已登入的人。" });
    return;
  }
  try {
    sendJson(res, 200, await loadBoard());
  } catch {
    sendJson(res, 502, { error: "讀取任務板失敗。公開頁沒有任務內容。" });
  }
}

function serveFull(res) {
  const file = resolve(ROOT, "office/index.html");
  const html = readFileSync(file, "utf8").replace(
    'data-endpoint="office-public.json"',
    'data-endpoint="/api/office"',
  );
  if (!html.includes('data-endpoint="/api/office"')) {
    send(res, 500, "完整看板頁面沒有接上。", "text/plain; charset=utf-8");
    return;
  }
  send(res, 200, html, TYPES[".html"]);
}

function serveStatic(res, urlPath) {
  const full = staticPath(urlPath);
  if (!full || !existsSync(full)) {
    send(res, 404, "找不到頁面。", "text/plain; charset=utf-8");
    return;
  }
  const target = statSync(full).isDirectory() ? resolve(full, "index.html") : full;
  if (!existsSync(target) || !target.startsWith(`${ROOT}${sep}`)) {
    send(res, 404, "找不到頁面。", "text/plain; charset=utf-8");
    return;
  }
  const type = TYPES[extname(target)] || "application/octet-stream";
  res.writeHead(200, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
  createReadStream(target).pipe(res);
}

const host = process.env.HOST || (process.env.CURSOR_APP_ID ? "0.0.0.0" : "127.0.0.1");
const port = Number(process.env.PORT || 43123);

createServer((req, res) => {
  const path = (req.url || "/").split("?")[0];
  if (req.method !== "GET" && req.method !== "HEAD") {
    send(res, 405, "只接受讀取。", "text/plain; charset=utf-8");
    return;
  }
  if (path === "/api/office") {
    officeApi(req, res).catch(() => sendJson(res, 500, { error: "完整看板暫時讀不到。" }));
    return;
  }
  if (path === "/office/full") {
    serveFull(res);
    return;
  }
  serveStatic(res, path);
}).listen(port, host, () => {
  console.log(`office listening on http://${host}:${port}/office/full`);
});
