import assert from "node:assert/strict";
import test from "node:test";
import { officeResponse, renderFullPage } from "./board.mjs";

const TOKEN = "fixture-read-token";
const BOARD = `| 任務 | 狀態 | 證據或入口 |
|---|---|---|
| 假任務 | 進行中 | 沒有網址 |
`;

function githubResponse(url) {
  const href = String(url);
  if (href.includes("office.json")) {
    return { status: 404, ok: false, json: async () => ({}) };
  }
  if (href.includes("TASK_BOARD.md")) {
    return {
      status: 200,
      ok: true,
      json: async () => ({
        encoding: "base64",
        content: Buffer.from(BOARD).toString("base64"),
        sha: "abc1234def89",
      }),
    };
  }
  throw new Error("unexpected url");
}

test("Vercel 沒設 OFFICE_AUTH_MODE 時完整看板回 401", async () => {
  let called = false;
  const result = await officeResponse({ method: "GET", headers: {} }, {
    env: { VERCEL: "1", KNOWLEDGE_GITHUB_TOKEN: TOKEN },
    fetchImpl: async () => {
      called = true;
      throw new Error("should not fetch");
    },
  });
  assert.equal(result.status, 401);
  assert.equal(result.body.error, "完整看板只給已登入的人。");
  assert.equal(called, false);
  assert.equal(JSON.stringify(result.body).includes(TOKEN), false);
});

test("Vercel 設了 OFFICE_AUTH_MODE 時用假權杖讀模擬的任務板", async () => {
  let authorization = "";
  const result = await officeResponse({ method: "GET", headers: {} }, {
    env: { VERCEL: "1", OFFICE_AUTH_MODE: "vercel", KNOWLEDGE_GITHUB_TOKEN: TOKEN },
    fetchImpl: async (url, init) => {
      authorization = init.headers.authorization;
      return githubResponse(url);
    },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.mode, "private");
  assert.equal(result.body.tasks.some((task) => task.title === "假任務" && task.status === "working"), true);
  assert.equal(authorization, `Bearer ${TOKEN}`);
  assert.equal(JSON.stringify(result.body).includes(TOKEN), false);
  assert.equal(result.body.source.revision, "abc1234def89");
});

test("完整看板頁面改指向 /api/office", () => {
  const html = renderFullPage();
  assert.match(html, /data-endpoint="\/api\/office"/);
  assert.equal(html.includes('data-endpoint="office-public.json"'), false);
});
