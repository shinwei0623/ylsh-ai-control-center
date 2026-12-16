import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { officeResponse, renderFullPage } from "./board.mjs";

const ROOT = resolve(import.meta.dirname, "..");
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

async function officeApi(req, res) {
  try {
    const result = await officeResponse(req);
    sendJson(res, result.status, result.body);
  } catch {
    sendJson(res, 500, { error: "完整看板暫時讀不到。" });
  }
}

function serveFull(res) {
  const html = renderFullPage();
  if (!html) {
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
    officeApi(req, res);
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
