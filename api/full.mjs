import { authorizeOffice, renderFullPage } from "../office-app/board.mjs";

export default async function handler(req, res) {
  const method = req.method || "GET";
  if (method !== "GET" && method !== "HEAD") {
    res.status(405).json({ error: "只接受讀取。" });
    return;
  }
  const auth = await authorizeOffice(req);
  if (!auth.ok) {
    res.setHeader("cache-control", "private, no-store");
    res.status(401).json({ error: "完整看板只給已登入的人。" });
    return;
  }
  const html = renderFullPage();
  if (!html) {
    res.status(500).send("完整看板頁面沒有接上。");
    return;
  }
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.setHeader("cache-control", "private, no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.status(200).send(html);
}
