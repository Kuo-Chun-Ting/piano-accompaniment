# 第一階段｜前後端分離

2026-12-14 起草，2026-12-15 依 `bb74b95` 更新。[公開展示待辦](../todo.md) · [現有部署流程](development.md) · [第二階段｜後端改成 Python](2026-12-15-python-backend-design.md)

此設計已於 `407fd9c` 實作。下文保留當時的架構與驗收條件，現行部署步驟見[開發指南](development.md#deploy-the-azure-demo)。

這一階段只分開部署網站和轉譜服務，讓使用者開書架時不用等 AI 服務啟動。前端沿用 Vue 3 和 TypeScript，後端沿用 Node.js 和 TypeScript 管理 API、轉譜工作和排譜，現有的 Python 辨識流程也維持原樣。

## 分離前｜網頁和轉譜服務一起啟動

```mermaid
flowchart TB
    Browser["瀏覽器 · Vue 3 / TypeScript"] <--> DB[("本機書架 · IndexedDB")]
    subgraph ACA["Azure Container Apps · 同一個 Docker 容器"]
        Web["網頁 · Nuxt 3"]
        API["API · Nitro / h3 · TypeScript"]
        Job["工作管理 · Node.js 24 / TypeScript"]
        Worker["轉譜子程序 · Node.js / TypeScript"]
        Audio["音訊格式轉換 · FFmpeg"]
        AI["分軌、音符、拍點與歌詞 · Python 3.12"]
        Score["排譜與提示 · TypeScript"]
        API --> Job --> Worker
        Worker --> Audio
        Worker --> AI
        AI -->|辨識資料| Score
        Audio -->|鋼琴音軌| Files[("暫存檔 · piano.flac 和 score.json")]
        Score --> Files
        Files --> API
    end
    Web -->|提供首頁| Browser
    Browser <-->|上傳、查詢與下載| API
```

[容器](../Dockerfile)會先準備模型，再啟動 Nuxt。Node.js 的 [Job 管理程式](../server/services/audioScoreJobs.ts)記錄每次轉譜的狀態，[Worker](../server/services/audioScoreWorker.ts)負責啟動子程序。子程序呼叫 Python 做辨識，再用 TypeScript 排譜。這些步驟共用一個容器。

## 分開部署

### 使用者會看到什麼

分開部署後，開首頁、編輯已存的譜、播放本機音軌、匯入匯出單首或整個書架、匯出 PDF 和試聽 WAV 都不需要啟動轉譜服務。**開始新轉譜時，按下 Transcribe 才喚醒服務，等服務就緒再上傳。** 等待時可以取消，也可以收起視窗繼續看其他譜。

重整時，樂譜書籤只查本機書架。轉譜工作另從同一網站的共用紀錄恢復，找不到書籤不影響轉譜。

12 月 14 日在 Azure 確認副本數為零後，首頁首次回應花了 154.36 秒，緊接著再開只花 0.32 秒。第一次光是拉取映像就用了 91 秒，準備模型又用了約 56 秒。這是一次實測。分開部署讓首頁不用等這兩步，第一次轉譜仍可能要等幾分鐘。這次不改模型、辨識流程或容器規格，也不承諾離線使用，鋼琴音色仍從外部 CDN 載入。

### 部署方式與費用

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

- 前端用 Azure 提供的固定 HTTPS 網址。[Free 方案](https://azure.microsoft.com/en-us/pricing/details/app-service/static/)每訂閱每月共用 100 GB 流量，超額會停服，不自動加收流量費。[單一環境上限 250 MB，所有環境共 500 MB](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas)。發布前量測靜態建置的實際大小。
- [內建的 Container Apps 代理需要 Standard](https://learn.microsoft.com/en-us/azure/static-web-apps/apis-container-apps)。免費版改由瀏覽器直接連現有後端，WAV 和結果不經靜態網站。後端仍依用量計費。第一版不買新網域、不增加常駐副本或儲存服務。

### 分離前的行為與修改範圍

| 位置 | 現況與設計 |
| --- | --- |
| [首頁](../pages/index.vue)、[Nuxt 設定](../nuxt.config.ts) | 只有一個頁面，書架在瀏覽器載入。用 [Nuxt 預先產生首頁](https://nuxt.com/docs/3.x/getting-started/prerendering)，發布 `nuxt generate` 產生的 `.output/public`。保留 `/?score=…`，不為每份譜產生 HTML。 |
| [Dockerfile](../Dockerfile)、[部署工作流程](../.github/workflows/deploy.yml) | 目前依序執行 `test → publish → deploy`。正式 image 通過 E2E 後才推到 GHCR，容器準備好模型才啟動 Nuxt。保留原容器、4 vCPU、8 GiB、目標埠 3200 和舊站入口。新站只向容器取 API。 |
| [轉譜操作](../composables/useAudioScoreWorkspace.ts)、[工作區](../components/AudioScoreWorkspace.vue) | 現在按下按鈕直接送檔。加上送檔前的等待與取消，沿用現有視窗、書架進度列和錯誤區。 |
| [書架](../composables/useScoreLibrary.ts)、[資料儲存](../composables/useScoreDocumentStore.ts) | 轉譜完成後，下載 FLAC 與清理工作要改用後端網址。保留 IndexedDB 儲存方式。瀏覽器無法開啟 IndexedDB 時仍用記憶體暫存，重整後無法保留。 |
| [匯入匯出](../composables/useScoreTransfers.ts)、[檔案格式](../shared/score-library/scoreFile.ts) | 沿用現有選檔、拖放、確認和錯誤處理。匯入只在本機建立副本，不查詢轉譜工作，也不向後端下載音軌。 |
| [工作管理](../server/services/audioScoreJobs.ts) | 沿用一次一件、忙碌回 409、執行上限 30 分鐘，以及結束一小時後可清理的規則。工作狀態在記憶體，檔案在容器內，重啟後無法保證找回。 |

### 開始轉譜

1. 選檔、拖放、WAV 試聽和樂譜 JSON 匯入維持本機處理。按下 `Transcribe` 或 `Retry` 後，沿用檔案檢查，先送一次 `GET /api/ready`，不含檔名或音訊。新增的路由回應 `200 {"ready":true}` 並設 `Cache-Control: no-store`。此時模型已準備好，是否有空位仍由上傳時判斷。
2. 同一瀏覽器、同一網站的分頁共用[轉譜進度](../shared/audio-transcription/trackedJob.ts)。等待時顯示「Starting transcription service…」，按 × 只收起。上傳後顯示[五階段進度](../shared/audio-transcription/job.ts)。各頁暫停新增、匯入和拖放，仍可開啟已存的譜。其他頁已選的 WAV 不會被替換或自動送出。
   - 送出頁的面板從 `00:00` 顯示已等待的分秒，收起再開仍接續計時。等滿 1 秒後，第一行顯示「The server may take about a minute to wake up.」，第二行說明「It sleeps when inactive to stay on Azure’s free tier.」。開始上傳或結束等待時移除計時和提示，重試從零開始。
   - 等待時按 `Cancel` 中止請求並保留選檔。即使重試時還留有上次的 ID，也不送 DELETE。離頁也中止等待。遲到的回應不能觸發上傳。
3. 單次等待上限 210 秒，低於 [Azure 入口的 240 秒逾時](https://learn.microsoft.com/en-us/azure/container-apps/ingress-overview)。關閉自動重試。逾時、離線、跨來源失敗或回應格式不符時，解除鎖定，提示「Couldn't connect to the transcription service. Please try again.」，保留檔案供手動重試。取消只停止本次操作，已喚醒的副本會依閒置規則關閉。
4. 確認這次等待仍有效才切換為上傳。只送一次 WAV，收到 202 後用這次回傳的工作 ID 輪詢。上傳途中不自動重送，避免斷線後重複建立工作。已存在的工作用 `Reconnect` 重查進度，不重新上傳。

[送出前](../shared/audio-transcription/trackedJob.ts)用 Web Locks 防止重複上傳，未取得送出權的分頁不排隊。取得工作編號後，各頁在紀錄變更或回到前景時重讀進度與書架。缺少 Web Locks 時從取得編號後才同步，無法共用書架時維持單頁操作。

### 跨網域請求

在 [Nuxt 設定](../nuxt.config.ts) 加入公開的 `runtimeConfig.public.apiOrigin`。靜態建置時填入完整的 Container Apps HTTPS 來源，缺值或格式錯誤就停止發布。本機與原容器留空，繼續用同源路徑。`useAudioScoreWorkspace` 和 `useScoreLibrary` 共用一個函式處理 API 路徑，保留現有回傳格式。不得把憑證寫入前端。

| 請求 | 用途與失敗處理 |
| --- | --- |
| `GET /api/ready`（新增） | 只在開始新轉譜或手動重試前呼叫。恢復已接受的工作時直接查工作 ID。 |
| `POST /api/audio-scores` | 原始 WAV，最多 60 秒、25 MB，檔名經過編碼。顯示伺服器傳回的格式、大小或忙碌錯誤。 |
| `GET /api/audio-scores/{id}` | 各頁從 `localStorage` 讀取工作編號，執行時每秒查一次。已開譜時在背景恢復。查詢回 404 或音軌下載失敗時，先確認其他頁是否已存好同一份譜。 |
| `GET /api/audio-scores/{id}/audio` | [下載音軌](../composables/useScoreLibrary.ts)時才把後端網址加到相對路徑，整份下載 16 位元 FLAC。保留儲存的 `source`，重開譜時從本機 Blob 播放。 |
| `POST /api/audio-scores/{id}/cancel` | 只中止執行中的工作，回傳目前狀態。仍在執行就繼續查詢，已成功就照常存譜。 |
| `DELETE /api/audio-scores/{id}` | 只清理已結束的工作，上傳或執行中回 409。網站等譜和音訊都寫入書架才清理。下載或存檔失敗可重試，清理失敗不影響已存的譜。 |

在 [Container Apps 的 CORS 設定](https://learn.microsoft.com/en-us/azure/container-apps/cors) 只允許正式靜態網站的確切來源。允許 GET、POST、DELETE，處理 OPTIONS 預檢，允許 `Content-Type` 和 `X-Audio-Filename`。新站整份下載音軌，不另外為 HEAD 或 Range 配置跨域權限。保留[既有音訊端點](../server/api/audio-scores/%5Bid%5D/audio.ts)的同源行為。預覽站不連正式後端。CORS 只控制瀏覽器跨來源讀取，公開 API 仍需另行處理[展示存取限制](../todo.md)。

### 舊書架怎麼辦

[IndexedDB 依網站來源隔離](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)。同一台電腦開啟新網址也會看到新的書架。網址內的 ID 無法搬移已存的譜，伺服器上的暫存檔可能早已刪除。

保留舊網址，不自動跳轉或清空資料。新舊站共用轉譜服務，各自保存書架與工作編號。正在轉譜的使用者先在舊站完成並存檔。

1. 在原瀏覽器開舊站，按 **Scores** 旁的 **Export** 下載整個書架 `Scores.library.json`。只搬一首時，在曲名旁或樂譜頁選 **Export → Score**，下載 `*.score.json`。
2. 在新站按 **Import** 或把檔案拖到書架。網站依內容辨識格式，逐首驗證並解碼。確認後一次寫入所有副本，保留原有樂譜和同名曲目。取消、驗證失敗或寫入失敗時不留下部分副本。
3. 重新整理新站，核對曲目順序、已存修改、未存草稿、移調和 Original Piano。每個副本都有新 ID，需重新建立書籤。

**搬移限制**　[每首樂譜上限 40 MiB](development.md#score-files)，包含 Base64 編碼的 FLAC。書架檔目前沒有另設總量上限，仍受裝置記憶體與瀏覽器儲存空間限制。整批匯出遇到舊版 WAV、缺音軌、超限或驗證失敗時，會列出有問題的曲名並停止下載。可逐首匯出其餘樂譜。

舊版 WAV 樂譜仍可留在舊站播放、編輯和匯出 PDF。用原始錄音重新轉譜會建立新譜，舊譜的修改和草稿不會跟著搬過去。這次不移除舊站。

[獨立的 source Schema](schemas/score-source.schema.json) 描述樂譜來源，供轉譜實驗使用。網站匯入需要完整的單首或書架檔，單獨的 `source` 或轉譜流程產生的 `score.json` 都不能直接匯入。

### 發布與回復

1. 在既有 Azure 訂閱建立 Static Web Apps Free，記下固定來源，沿用 GitHub Actions。設定後端 CORS，將前端部署權杖存入 GitHub Actions secrets。不要另建一條自動發布同一站的工作流程。
2. 沿用 `test → publish → deploy`。在 [deploy.yml](../.github/workflows/deploy.yml) 頂端用 `CONTAINER_APP_ORIGIN` 指定正式後端網址。由 `publish` 一起建置並驗證靜態網站和後端 image，通過後推送 image 並保存靜態檔。由 `deploy` 檢查 Azure 身分、靜態站權杖與 `main` 的 SHA。憑證全部未設定或已有更新的 commit 就跳過兩站。憑證不全、建置時的後端來源缺漏或與 Azure 不符、靜態檔缺失都要在更新任一服務前停止。
3. 先更新相容舊站的 API，等指定 image 的版本就緒。前端發布放在同一個 job 末端，沿用部署鎖與 `if: steps.target.outputs.deploy == 'true'`。只上傳驗證過的靜態目錄，[跳過平台再次建置](https://learn.microsoft.com/en-us/azure/static-web-apps/build-configuration)。確認新站能載入、轉譜和搬移書架後才對外提供網址。
4. 後端失敗就停止發布前端。前端發布失敗時先核對實際提供的版本和 API 相容性。[Azure 疑難排解文件](https://learn.microsoft.com/azure/static-web-apps/troubleshooting)未保證所有失敗都會保留舊版。需要回復時，依[既有流程](development.md)在 `main` revert 後推送，一起重建兩站。回復部署無法搬移書架或復原中斷的轉譜。

### 驗收

- **首頁與書架**　在副本數為零且沒有待恢復工作時，開空書架、失效書籤、預覽 WAV、重開已存譜、改譜、播放、匯出 PDF、匯入匯出單首和整個書架。確認瀏覽器沒有向轉譜服務送請求，Azure 副本仍為零。分開記錄首頁可操作時間、服務就緒時間及轉譜處理時間。
- **恢復工作**　同一網站有工作 B，開啟已刪除的書籤 A，只能查 B。[固定樂譜測試](../tests/e2e/restoreJob.ts)以工作編號載入轉譜結果，[書架搬移測試](../tests/static/separation.spec.ts)以書籤重開本機譜。
- **搬移書架**　[單曲](../tests/e2e/score-file.spec.ts)與[整架](../tests/static/separation.spec.ts)搬移由 E2E 驗證。[元件測試](../tests/component/AudioScoreWorkspace.test.ts)檢查舊 WAV 的匯出限制。另用新舊兩個網址驗證。先確認新站能持久保存資料，再搬移舊譜。兩首各小於 40 MiB、合計超過 40 MiB 的書架應可搬移。混入一首舊 WAV 時要能指出曲名，舊站資料仍在，其餘曲目可逐首搬移。
- **自動測試**　先用 Vitest 寫失敗測試，涵蓋網址組合、等待時收起與取消、遲到的回應、重試、恢復、下載失敗不刪檔。更新 [AudioScoreWorkspace 測試](../tests/component/AudioScoreWorkspace.test.ts)、[上傳 E2E](../tests/e2e/audio-studio.spec.ts) 和[測試清單](test-inventory.html)。
- **跨來源測試**　依[E2E 設計](2026-12-16-e2e-design.md)，本機與 CI 共用 `npm run test:e2e`。從靜態站（3500）上傳到本機正式容器（3400），只替換四個 AI 推論工具。驗證工作查詢、排譜、FLAC 下載、存好後刪除工作及阻斷 API 後重開。
- **正式環境**　從零副本開始，用可供測試的一分鐘 WAV 驗證等待、上傳、取消和完整轉譜。確認預檢通過、前端可讀取成功與錯誤回應，再用未允許的來源確認跨域限制。核對新舊書架移轉及前端回復後的資料。同步更新 [開發與部署文件](development.md)。
