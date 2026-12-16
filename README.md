# ylsh-ai-control-center

宜蘭高中 AI 工作中心。公開網站只放人工核過的摘要。

## 公開頁

- 首頁讀 `status.json`，是專案進度的安全摘要。
- [AI 辦公室](office/)讀 `office/office-public.json`，只有人數和座位狀態（工作中、待命、卡住了），沒有任務名稱、步驟或網址。
- 瀏覽器不呼叫需要權限的 API，頁面裡也沒有金鑰。
- 任務板上的文字如果出現在別的頁，只當成資料顯示，不會當成網頁指令。

這兩個 JSON 都是人工留下的快照，不是從私有庫自動抄過來的。規則見 `STATUS_CONTRACT.md`。

## 完整看板

完整看板在 `office/full`，由 `office-app/server.mjs` 提供。它只在伺服器讀私有庫 `shinwei0623/ylsh-ai-knowledge` 的 `knowledge/TASK_BOARD.md`。瀏覽器只跟自己的 `/api/office` 要已經整理好的 JSON。

讀取用環境變數 `KNOWLEDGE_GITHUB_TOKEN`，一把只開給該私有庫 Contents 唯讀的 GitHub 細粒度權杖。權杖只在伺服器讀 `process.env.KNOWLEDGE_GITHUB_TOKEN`，不進 git、不進網頁。

## 部署到 Vercel（Hobby）

完整看板改放 Vercel，不從 Grok Bot 發布私人 App。公開的 GitHub Pages 仍只提供去識別化摘要。

1. 在 Vercel 用 GitHub 匯入 `shinwei0623/ylsh-ai-control-center`。建置命令留空，輸出就是專案根目錄。
2. 環境變數 `KNOWLEDGE_GITHUB_TOKEN` 填那把唯讀權杖，類型選 Secret（Sensitive）。不要寫進檔案。
3. 環境變數 `OFFICE_AUTH_MODE` 設為 `vercel`。在 Vercel 上若沒設這個值，`/api/office` 會回 401。
4. Deployment Protection 選 Vercel Authentication，並套用到 All Deployments。登入保護靠這層，不在程式裡另做密碼頁。
5. 部署完成後，完整看板網址是這個 Vercel 站的 `/office/full`。`/office-app/` 與 `/cursor/` 會回 404，避免原始碼被當成靜態檔公開。

`knowledge/office.json` 若 `review` 為 `approved`，伺服器改讀那份機器可讀格式。在那之前，伺服器直接解析任務板表格。任務板目前沒有固定的負責人和狀態欄，畫面上的負責人和「在等誰」是判斷出來的，原文附在卡片上。虛線卡是版面示意，不算進人數。

「問 Stark」會把那張卡整理成一段問句複製到剪貼簿。Stark 的對話網址存在這台瀏覽器，預設不跳轉。

## 檢查

```bash
npm test
python3 validate_status.py
python3 validate_office_public.py
```

本機看完整看板：

```bash
OFFICE_TASK_BOARD_PATH=/tmp/task-board.md npm start
```

正式環境不讀本機路徑，只讀上面的唯讀權杖。預設讀 `main`。要改讀其他分支再設 `OFFICE_KNOWLEDGE_REF`。
