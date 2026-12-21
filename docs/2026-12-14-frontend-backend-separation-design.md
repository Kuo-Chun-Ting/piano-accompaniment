# 第一階段｜前後端分離

靜態網站和轉譜服務自 `407fd9c` 起分開部署。本文依 `95215e3` 核對現行流程。[部署指南](development.md#deploy-the-azure-demo) · [後續 Python 移植方案](2026-12-15-python-backend-design.md) · [待辦事項](../todo.md)

## 分離前的等待時間

舊站由同一個容器提供首頁和轉譜服務。2026-12-14 在 Azure 副本數為零時，首頁首次回應花了 154.36 秒，包含拉取映像約 91 秒、準備模型約 56 秒。緊接著再開只花 0.32 秒。這筆資料只代表當時的舊站。後續模型與映像測量見[冷啟動報告](reports/2026-12-17-azure-model-storage-benchmark.md)。

## 分開部署

### 使用者會看到什麼

靜態站開首頁時從瀏覽器的樂譜架讀取資料。沒有待恢復工作時，開舊譜、播放、匯入匯出和預覽音訊都不需要轉譜 API。若有未完成的工作，網頁會依工作編號查詢進度，即使網址裡的樂譜書籤已失效也一樣。

| 來源 | 確認前 | 確認後 |
| --- | --- | --- |
| 本機 WAV | 選檔或拖入檔案，檢查格式、大小和長度，試聽。 | 按「開始轉譜」後檢查服務狀態，再上傳 WAV。 |
| [YouTube 選段](2026-12-21-youtube-clip-recording.md) | 桌面版 Chrome 載入影片、選段，使用者分享本站分頁音訊後在瀏覽器產生 WAV，可下載留存。 | 同一份 WAV 走本機檔案的上傳流程。後端不接收影片連結或畫面。 |
| 試用範例 | 從靜態站選一首範例並試聽。 | 按「開啟範例樂譜」開啟已有副本或匯入預製樂譜，全程不呼叫轉譜 API。 |

影片、範例檔和鋼琴音色仍可能需要網路。

### 部署方式

保留同一個 GitHub 專案，從同一份程式產生兩份部署產物。

```mermaid
flowchart TB
    Static["Azure Static Web Apps Free · Nuxt 3 靜態網站"] -->|HTML、JS、CSS| Browser["瀏覽器 · Vue 3 / TypeScript"]
    Browser <-->|讀寫樂譜、草稿和音軌| Local[("IndexedDB")]
    Browser <-->|直接呼叫轉譜 API| API
    subgraph Service["Azure Container Apps · 0～1 個副本"]
        API["Nitro / h3 · Node.js / TypeScript"] --> Transcribe["既有轉譜程序 · TypeScript / Python / FFmpeg"]
        Old["舊網址 · 仍提供 Nuxt 網頁"]
    end
```

- [靜態前端](../nuxt.config.ts)用 `STATIC_API_ORIGIN` 指定後端 HTTPS 來源，`nuxt generate` 產生 `.output/static/public`。發布前檢查首頁及[靜態站容量](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas)。保留 `/?score=…`，不為每份譜產生 HTML。
- 瀏覽器直接呼叫容器的 API，音訊不經靜態站。[內建 Container Apps 代理](https://learn.microsoft.com/en-us/azure/static-web-apps/apis-container-apps)需要 Standard 方案。網站使用 Free 方案，後端另使用 ACR 和 Azure Files。
- [容器](../Dockerfile)掛載唯讀模型，啟動時檢查模型版本與檔案。Azure 上的轉譜程序可在分離鋼琴時把 Whisper 複製到本機快取。[Node.js 工作管理](../server/services/audioScoreJobs.ts)啟動[轉譜子程序](../server/services/audioScoreWorker.ts)，以 FFmpeg 處理音訊、Python 辨識、TypeScript 排譜。
- [本機樂譜架](../composables/useScoreLibrary.ts)將音軌與樂譜寫入 IndexedDB。瀏覽器無法開啟資料庫時改用記憶體，重整後無法保留。

### 開始轉譜

1. [送件頁](../composables/useAudioScoreWorkspace.ts)先呼叫 [`GET /api/ready`](../server/api/ready.get.ts)，不傳檔名或音訊。回應為 HTTP 200、`Cache-Control: no-store` 與 `{"ready":true,"busy":false}`。若 `busy` 為 `true`，服務已啟動但名額已滿，網頁保留檔案並提示稍後重試，不上傳。
2. [等待面板](../components/AudioScoreWorkspace.vue)顯示計時，滿一秒後顯示啟動提示。關閉面板只會收起，按取消才中止等待。等待上限 210 秒，不自動重試。逾時、連線失敗或未收到 `ready: true` 時可手動重試。
3. 檢查通過才上傳一次。就緒檢查不預留名額，若另一項工作先占用名額，上傳端點仍會回 409。成功回 202 和工作編號，前端用該編號查進度。重新連線只查原工作，不重送檔案。
4. [後端](../server/services/audioScoreJobs.ts)一次處理一件，啟動轉譜後限時 30 分鐘。已結束的工作一小時後可清理。容器重啟後若結果檔仍在，可從工作編號恢復已完成的工作。中斷的轉譜無法續跑。

[送出前](../shared/audio-transcription/trackedJob.ts)用 Web Locks 防止重複上傳，未取得送出權的分頁不排隊。取得工作編號後，各頁在紀錄變更或回到前景時重讀進度與書架。缺少 Web Locks 時從取得編號後才同步，無法共用書架時維持單頁操作。

### 跨網域請求

靜態站的 [API 來源](../shared/ui/apiOrigin.ts)在建置時固定，不含路徑或憑證。本機開發和容器內的舊站未設定 `STATIC_API_ORIGIN`，以同源路徑呼叫 API。

| 請求 | 用途與失敗處理 |
| --- | --- |
| `GET /api/ready` | 只在開始新轉譜或手動重試前呼叫。恢復已接受的工作時直接查工作 ID。 |
| `POST /api/audio-scores` | 原始 WAV，最多 60 秒、25 MB，檔名經過編碼。前端依 [HTTP 狀態碼與錯誤代碼](../shared/audio-transcription/jobErrors.ts)顯示本地化提示。 |
| `GET /api/audio-scores/{id}` | 各分頁從 `localStorage` 讀取工作編號。[工作紀錄](../shared/audio-transcription/trackedJob.ts)自接受起滿 90 分鐘即失效。仍在執行就等一秒再查。已開譜時在背景恢復。查詢回 404 或音軌下載失敗時，先確認其他頁是否已存好同一份譜。 |
| `GET /api/audio-scores/{id}/audio` | [下載音軌](../composables/useScoreLibrary.ts)時才把後端網址加到相對路徑，整份下載 16 位元 FLAC。保留儲存的 `source`，重開譜時從本機 Blob 播放。 |
| `POST /api/audio-scores/{id}/cancel` | 只對 `running` 的工作發出中止要求，回傳目前狀態。仍在執行就繼續查詢，已成功就照常存譜。 |
| `DELETE /api/audio-scores/{id}` | 只清理已結束的工作，上傳或執行中回 409。網站等譜和音訊都寫入書架才清理。下載或存檔失敗可重試，清理失敗不影響已存的譜。 |

在 [Container Apps 的 CORS 設定](https://learn.microsoft.com/en-us/azure/container-apps/cors) 只允許正式靜態網站的確切來源。允許 GET、POST、DELETE，處理 OPTIONS 預檢，允許 `Content-Type` 和 `X-Audio-Filename`。新站整份下載音軌，不另外為 HEAD 或 Range 配置跨域權限。保留[既有音訊端點](../server/api/audio-scores/%5Bid%5D/audio.ts)的同源行為。預覽站不連正式後端。CORS 只控制瀏覽器跨來源讀取，公開 API 仍需另行處理[展示存取限制](../todo.md)。

### 舊書架怎麼辦

[IndexedDB 依網站來源隔離](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)。同一台電腦開啟新網址也會看到新的書架。網址內的 ID 無法搬移已存的譜，伺服器上的暫存檔可能早已刪除。

保留舊網址，不自動跳轉或清空資料。新舊站共用轉譜服務，各自保存書架與工作編號。正在轉譜的使用者先在舊站完成並存檔。

1. 在原瀏覽器開舊站，按「樂譜架」旁的「匯出所有樂譜」，確認後下載 `Scores.library.json`。只搬一首時，在曲名旁或樂譜頁選「匯出 → 樂譜」，下載 `*.score.json`。
2. 在新站按「匯入」或把檔案拖到書架。網站依內容辨識格式，逐首驗證並解碼。確認後一次寫入所有副本，保留原有樂譜和同名曲目。取消、驗證失敗或寫入失敗時不留下部分副本。
3. 重新整理新站，核對曲目順序、已存修改、未存草稿、移調和 Original Piano。每個副本都有新 ID，需重新建立書籤。

**搬移限制**　[每首樂譜上限 40 MiB](development.md#score-files)，包含 Base64 編碼的 FLAC。書架檔目前沒有另設總量上限，仍受裝置記憶體與瀏覽器儲存空間限制。整批匯出遇到舊版 WAV、缺音軌、超限或驗證失敗時，會列出有問題的曲名並停止下載。可逐首匯出其餘樂譜。

舊版 WAV 樂譜仍可留在舊站播放、編輯和匯出 PDF。用原始錄音重新轉譜會建立新譜，舊譜的修改和草稿不會跟著搬過去。

[獨立的 source Schema](schemas/score-source.schema.json) 描述樂譜來源，供轉譜實驗使用。網站匯入需要完整的單首或書架檔，單獨的 `source` 或轉譜流程產生的 `score.json` 都不能直接匯入。

### 發布與回復

[GitHub Actions](../.github/workflows/deploy.yml) 依序執行 `test → publish → deploy`。同一版靜態檔和後端映像通過 E2E 後，將映像推到 GHCR，靜態檔保存為 `static-site`。部署時核對來源與版本，將指定摘要的映像匯入 ACR。摘要不符、模型掛載非唯讀或後端未就緒，都不發布前端。

前端發布失敗時先查實際版本和 API 相容性。依[回復流程](development.md#deployment-rollback)回復並重新建置兩站。回復部署無法搬移樂譜架或續跑中斷的轉譜。

### 驗收

- **首頁與書架**　在副本數為零且沒有待恢復工作時，開空書架、失效書籤、預覽 WAV、重開已存譜、改譜、播放、匯出 PDF、匯入匯出單首和整個書架。確認瀏覽器沒有向轉譜服務送請求，Azure 副本仍為零。分開記錄首頁可操作時間、服務就緒時間及轉譜處理時間。
- **恢復工作**　同一網站有工作 B，開啟已刪除的書籤 A，只能查 B。[固定樂譜測試](../tests/e2e/restoreJob.ts)以工作編號載入轉譜結果，[書架搬移測試](../tests/static/separation.spec.ts)以書籤重開本機譜。
- **搬移書架**　[單曲](../tests/e2e/score-file.spec.ts)與[整架](../tests/static/separation.spec.ts)搬移由 E2E 驗證。[元件測試](../tests/component/AudioScoreWorkspace.test.ts)檢查舊 WAV 的匯出限制。另用新舊兩個網址驗證。先確認新站能持久保存資料，再搬移舊譜。兩首各小於 40 MiB、合計超過 40 MiB 的書架應可搬移。混入一首舊 WAV 時要能指出曲名，舊站資料仍在，其餘曲目可逐首搬移。
- **自動測試**　[API 測試](../tests/unit/server/audioScoreApi.test.ts)涵蓋就緒、忙碌、衝突與上傳限制。[元件測試](../tests/component/AudioScoreWorkspace.test.ts)驗證等待與取消，[跨分頁測試](../tests/e2e/audio-studio.spec.ts)驗證重新接回同一次上傳。
- **跨來源測試**　依[E2E 設計](2026-12-16-e2e-design.md)，本機與 CI 共用 `npm run test:e2e`。從靜態站（3500）上傳到本機正式容器（3400），只替換四個 AI 推論工具。驗證工作查詢、排譜、FLAC 下載、存好後刪除工作及阻斷 API 後重開。
- **正式環境**　從零副本開始，用可供測試的一分鐘 WAV 驗證等待、上傳、取消和完整轉譜。確認預檢通過、前端可讀取成功與錯誤回應，再用未允許的來源確認跨域限制。核對新舊書架移轉及前端回復後的資料。同步更新 [開發與部署文件](development.md)。
