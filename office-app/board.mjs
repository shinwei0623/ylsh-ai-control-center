import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getIdentity } from "../cursor/identity.js";
import { buildPayload, parseTaskBoard, tasksFromOfficeJson } from "./parse.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const REPO = "shinwei0623/ylsh-ai-knowledge";
const UNAUTHORIZED = { error: "完整看板只給已登入的人。" };

function envOf(env) {
  return env || process.env;
}

function safeRef(raw) {
  const ref = raw || "main";
  if (!/^[A-Za-z0-9._/-]{1,160}$/.test(ref) || ref.includes("..")) return null;
  return ref;
}

async function githubFile(token, filePath, ref, fetchImpl) {
  const url = new URL(`https://api.github.com/repos/${REPO}/contents/${filePath}`);
  url.searchParams.set("ref", ref);
  const response = await fetchImpl(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "user-agent": "ylsh-ai-office",
      "x-github-api-version": "2022-11-28",
    },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("github");
  const payload = await response.json();
  if (!payload || payload.encoding !== "base64" || typeof payload.content !== "string") {
    throw new Error("github-shape");
  }
  const text = Buffer.from(payload.content.replace(/\n/g, ""), "base64").toString("utf8");
  if (text.length > 800000) throw new Error("github-size");
  return { text, sha: typeof payload.sha === "string" ? payload.sha.slice(0, 12) : "" };
}

function localBoard(env) {
  if (env.CURSOR_APP_ID) return null;
  const filePath = env.OFFICE_TASK_BOARD_PATH;
  if (!filePath) return null;
  const full = resolve(filePath);
  if (!full.startsWith("/tmp/") || !existsSync(full)) return null;
  const text = readFileSync(full, "utf8");
  if (text.length > 800000) throw new Error("local-size");
  const revision = env.OFFICE_SOURCE_REVISION || "";
  return {
    text,
    source: {
      repo: REPO,
      path: "knowledge/TASK_BOARD.md",
      ref: env.OFFICE_SOURCE_REF || "local-file",
      revision: /^[a-f0-9]{7,40}$/.test(revision) ? revision.slice(0, 12) : "",
      format: "parsed-markdown",
      note: "這次用本機存下的任務板原文來預覽，沒有把原文放進公開網站。負責人和在等誰是解析結果。機器可讀格式尚未核定。",
    },
  };
}

export async function loadBoard(options = {}) {
  const env = envOf(options.env);
  const fetchImpl = options.fetchImpl || fetch;
  const local = localBoard(env);
  if (local) {
    const parsed = parseTaskBoard(local.text);
    return buildPayload({ tasks: parsed.tasks, source: local.source, includeSamples: true });
  }
  const token = String(env.KNOWLEDGE_GITHUB_TOKEN || "").trim();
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
  const ref = safeRef(env.OFFICE_KNOWLEDGE_REF || "main");
  if (!ref) throw new Error("bad-ref");
  const office = await githubFile(token, "knowledge/office.json", ref, fetchImpl);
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
  const board = await githubFile(token, "knowledge/TASK_BOARD.md", ref, fetchImpl);
  if (!board) throw new Error("missing-board");
  const parsed = parseTaskBoard(board.text);
  const suggested = office
    ? "知識庫裡有一份尚未核定的建議格式，畫面仍直接讀任務板。"
    : "機器可讀格式尚未核定，畫面直接讀任務板表格。";
  return buildPayload({
    tasks: parsed.tasks,
    source: {
      repo: REPO,
      path: "knowledge/TASK_BOARD.md",
      ref,
      revision: board.sha,
      format: "parsed-markdown",
      note: suggested,
    },
    includeSamples: true,
  });
}

export async function authorizeOffice(req, env = process.env) {
  if (String(env.VERCEL || "").trim()) {
    if (env.OFFICE_AUTH_MODE === "vercel") return { ok: true };
    return { ok: false };
  }
  const identity = await getIdentity(req);
  if (!identity.verified || identity.kind !== "person") return { ok: false };
  return { ok: true };
}

export function renderFullPage() {
  const html = readFileSync(resolve(ROOT, "office/index.html"), "utf8").replace(
    'data-endpoint="office-public.json"',
    'data-endpoint="/api/office"',
  );
  if (!html.includes('data-endpoint="/api/office"')) return null;
  return html;
}

export async function officeResponse(req, options = {}) {
  const method = req?.method || "GET";
  if (method !== "GET" && method !== "HEAD") {
    return { status: 405, body: { error: "只接受讀取。" } };
  }
  const env = envOf(options.env);
  const auth = await authorizeOffice(req, env);
  if (!auth.ok) return { status: 401, body: UNAUTHORIZED };
  try {
    return { status: 200, body: await loadBoard({ env, fetchImpl: options.fetchImpl }) };
  } catch {
    return { status: 502, body: { error: "讀取任務板失敗。公開頁沒有任務內容。" } };
  }
}
