# 第二階段｜後端改成 Python

2026-12-15 提出的移植方案，尚未切換後端。現行 API 依 `95215e3` 核對。[第一階段｜前後端分離](2026-12-14-frontend-backend-separation-design.md) · [待辦事項](../todo.md)

前後端已分開部署。第二階段規劃把後端統一成專案維護者較熟悉的 Python。前端維持 Vue 3 和 TypeScript。**驗收標準是同一份辨識資料產生相同的樂譜、播放事件和編輯提示。** 不調整模型或排譜規則，使用者也不用重轉舊譜。

先保留現有 Node.js API 和工作管理，逐個移植排譜模組。每個模組都能單獨比對、切回 TypeScript。等 Python 能獨立完成整次轉譜，才用 FastAPI 接手 API 和工作管理，移除後端執行環境的 Node.js。

## 前後端交換哪些資料？

本機 WAV 和瀏覽器錄製的 YouTube 片段共用上傳端點。後端只接收 WAV，負責管理工作、產生原譜和鋼琴音軌。瀏覽器收到結果後建立書架項目，之後的編輯、草稿、移調和匯入匯出都在本機完成。Python 後端不用讀寫書架。

| 資料 | 現有格式與責任 |
| --- | --- |
| 工作狀態 | [AudioScoreJob](../shared/audio-transcription/job.ts) 是 API 的 JSON 外層。保留 `id`、`title`、`status`、`stage`、選填的 `errorCode` 和 `result`。成功時在 `result` 內回傳原譜。 |
| 樂譜來源 | [score-source.schema.json](schemas/score-source.schema.json) 描述 `result` 和本機 `source` 共用的資料結構。必填 `title`、`tempo`、`version`。其中 `version` 是包含小節和提示的樂譜內容。 |
| 音訊 | 上傳 WAV、下載 FLAC 都用二進位。獨立的樂譜資料結構允許省略 `referenceAudio`，轉譜成功則必須有音軌和時間對照。[伺服器](../server/services/audioScoreJobs.ts)讀取 `score.json` 後把 `referenceAudio.src` 從 `piano.flac` 換成下載路徑。 |
| 單首與書架檔 | [單首檔](../shared/score-library/scoreFile.ts)含 `schemaVersion`、`title`、`source`、`edits`、`draft`、`view`，在 `source.referenceAudio.src` 內嵌 FLAC。書架檔含 `schemaVersion` 和 `scores`。這兩種檔案的格式版本目前都是 1。 |

目前只有樂譜來源有獨立的 [JSON Schema 2020-12](https://json-schema.org/draft/2020-12)。沿用 [Zod 定義](../shared/schemas/scoreData.ts)和[產生腳本](../scripts/score-source-schema.ts)，由 Python 和 TypeScript 讀同一份規格。切換 API 前用 OpenAPI 記錄工作狀態、路由、HTTP 狀態碼、錯誤和二進位回應，讓兩版 API 跑同一組案例。新增欄位先維持舊版可讀。變更必填欄位或語意前，先驗證舊站和既有匯入檔。

### 現行驗證與移植後的分工

目前由 [Node.js 的 `readResult`](../server/services/audioScoreJobs.ts) 呼叫 `parseScoreData`，確認音軌資訊和非空的 FLAC 檔案，再把音軌路徑改成該工作的 API 網址。瀏覽器的 `createFromJob` 目前直接使用回傳結果。下列分工是移植前必須補上的驗證。

[單小節範例](schemas/score-source.example.json)的最後一個高音從兩拍縮成一拍後，欄位仍符合 Schema，但該聲部只剩三拍。沿用同一份 TypeScript 規則檢查這類問題，避免日後要同步修改兩套規則。

- **Python 後端** 用 JSON Schema 檢查樂譜結構。回報成功前，另確認有 `referenceAudio` 和非空的 `piano.flac`，並填入這筆工作的音軌下載路徑。檔案缺漏時回報工作失敗。
- **瀏覽器** 在 [createFromJob](../composables/useScoreLibrary.ts) 下載音軌前，先用 [parseScoreData](../shared/schemas/scoreData.ts) 驗證 `job.result`，檢查聲部連續且滿四拍、高低音譜表各一且譜號相符、踏板結束晚於起點。驗證失敗就提示轉譜結果無效，不下載音軌、不寫入書架，也不送出清理請求。通過後用驗證過的資料下載音軌並存檔。
- **CI** 用同一個 `parseScoreData` 驗證 Python 產出的樂譜，並用下方四個無效範例確認能攔下錯誤。先讓前端與 CI 通過這些測試，再移除現有 Node.js 伺服器上的驗證。

## 目標架構

```mermaid
flowchart TB
    Site["Azure Static Web Apps · Nuxt 3 靜態網站"] --> Browser["瀏覽器 · Vue 3 / TypeScript"]
    Browser <-->|本機讀寫| Shelf[("書架 · IndexedDB")]
    Browser <-->|WAV、工作 JSON、FLAC| API
    subgraph ACA["Azure Container Apps · 同一個 Docker 容器"]
        API["REST API · Python / FastAPI / Uvicorn"]
        Jobs["工作管理 · Python"]
        Worker["轉譜子程序 · Python 3.12"]
        Audio["音訊處理 · FFmpeg"]
        AI["辨識 · Python / PyTorch / faster-whisper"]
        Score["排譜與編輯提示 · Python"]
        Result[("暫存檔 · score.json 和 piano.flac")]
        API --> Jobs --> Worker
        Worker --> Audio
        Worker --> AI
        AI -->|音符、拍點、歌詞與音高能量| Score
        Score --> Result
        Audio --> Result
        Result --> API
    end
```

## 一次轉譜的順序

```mermaid
sequenceDiagram
    participant B as 瀏覽器
    participant A as FastAPI
    participant J as Python 工作管理
    participant W as Python 轉譜子程序
    B->>A: GET /api/ready
    A-->>B: 服務已啟動
    B->>A: POST /api/audio-scores 上傳 WAV
    A->>J: 取得工作名額並存檔
    J->>W: 啟動轉譜
    A-->>B: 202 與工作 ID
    par 背景執行
        W->>W: 分軌、辨識音符、拍點與歌詞
        W->>J: 回報處理階段
        W->>W: 輸出鋼琴音軌、樂譜和提示
        W->>J: 轉譜完成
        J->>J: 檢查 JSON Schema 和音軌
    and 查詢進度
        loop 每秒查詢直到終態
            B->>A: GET 工作 ID
            A->>J: 讀取狀態
            J-->>A: 進度或結果
            A-->>B: 成功時 JSON 內含 result
        end
    end
    break 工作失敗或取消
        B->>B: 顯示工作結果，停止處理
    end
    B->>B: 用 parseScoreData 驗證原譜
    break 原譜無效
        B->>B: 顯示錯誤，不下載、不存檔、不清理
    end
    B->>A: GET 音軌
    A-->>B: FLAC
    alt 下載成功且原譜與音軌已寫入 IndexedDB
        B->>A: DELETE 清理伺服器副本
    else 下載或寫入失敗
        B->>B: 保留工作 ID 供重試
    end
```

## 先移植排譜

[現有流程](../shared/audio-transcription/pipeline.ts)已由 Node.js 呼叫 Python 辨識音訊，[MIDI 轉音符](../scripts/audio-score/export-midi-notes.py)也是 Python。排譜用的是專案自己的 TypeScript 規則，沒有需要逐一替換的第三方排譜套件。

移植期間保留[轉譜主程式](../scripts/audio-score.ts)和工作管理介面。沿用現有呼叫 Python 的方式，逐個替換排譜模組，保留每個模組的輸入與輸出。比對失敗時切回該模組的 TypeScript 實作，找出差異後再繼續。全部通過後，把串接這些步驟的轉譜主程式也移到 Python。

| 工作 | 現況與 Python 方案 | 驗證程度 |
| --- | --- | --- |
| 分軌、音符、節拍、歌詞、音軌 | 沿用[既有流程](../shared/audio-transcription/pipeline.ts)的 BS-RoFormer、TransKun、All-In-One、faster-whisper、mido、librosa、NumPy 和 FFmpeg。 | 已在現有流程使用。Python 接手整套流程後仍須驗證參數與輸出。 |
| 起音清理、踏板推斷 | 移植[起音判斷](../shared/audio-transcription/onsetCleaning.ts)與[延音推斷](../shared/audio-transcription/sustainInference.ts)，保留重複擊鍵和音高能量判斷。 | 待比對移植前後的輸出。 |
| 拍點、弱起、小節與連結音 | 對照[拍點換算](../shared/audio-transcription/scoreTimeline.ts)和[排譜](../shared/audio-transcription/midiToScore.ts)。music21 有[量化](https://music21.org/music21docs/moduleReference/moduleStreamBase.html#music21.stream.base.Stream.quantize)、[分小節和連結音](https://music21.org/music21docs/moduleReference/moduleStreamMakeNotation.html)。 | 三個單音案例有一個時值不同，見下表。 |
| 左右手分配、歌詞對拍 | 移植[左右手衝突處理](../shared/audio-transcription/handAssignment.ts)和排譜中的歌詞規則。保留持續音、單手跨度、連字與弱起位置。 | 待比對移植前後的輸出。 |
| 調號、和聲與編輯提示 | music21 的[調性分析](https://music21.org/music21docs/usersGuide/usersGuide_15_key.html)和[和弦分析](https://music21.org/music21docs/moduleReference/moduleHarmony.html)可供比較。先依[調號判定](../shared/audio-transcription/keySignature.ts)、[和聲判斷](../shared/audio-transcription/harmonyReview.ts)和[提示生成](../shared/audio-transcription/scoreReview.ts)移植，保留重複音、音高和踏板提示，由使用者決定是否採用。 | 未比較整首歌曲的提示位置、候選音與誤報。 |

前端繼續用 TypeScript。移除後端 Node.js 前要保留編輯器仍使用的 [adjustPedal](../shared/audio-transcription/pedalReview.ts)、[移調工具](../shared/arrangement/transpose.ts)與樂譜驗證。後端改寫不影響瀏覽器的 VexFlow 畫譜與播放。另驗證[命令列轉譜](development.md#command-line-transcription)，前端建置仍可用 Node.js。

### 已實測的範圍（2026-12-15）

1. **跨語言讀寫**　Python 3.12 用 jsonschema 4.26.0 驗證本機《安靜》《楓》的既有 `score.json`，將音軌路徑改成模擬 API 路徑再輸出。TypeScript 用 `parseScoreData` 讀回，對齊路徑後資料和播放事件完全相同，分別為 162、165 個事件。未重新辨識、排譜或試聽。
2. **樂譜規則**　把範例分別改成聲部少一拍、起拍不連續、踏板結束早於起點、譜號與譜表不符。四份資料都通過 Python 和 JavaScript 的 JSON Schema 驗證，現有 `parseScoreData` 全部拒絕。因此由瀏覽器和 CI 共用這份驗證。
3. **單音排譜**　以 60 BPM、4/4 拍、G4、曲首為第 0 秒，比對 `convertTranscriptionToScore` 和 music21 10.5.2 的 `quantize((4,))`、`makeMeasures()`、`makeTies()`。兩邊都對齊四分之一拍，只比較時值和跨小節連結。

| 按鍵至放鍵 | 目前 TypeScript | music21 |
| --- | --- | --- |
| 0～0.48 秒 | 0.5 拍 | 0.5 拍 |
| 0.10～0.70 秒 | 0.75 拍 | 0.5 拍 |
| 3～5 秒 | 跨小節各一拍，用連結線接起來 | 相同 |

第二例中，現有程式分別將起點和終點對齊到 0 和 0.75 拍。這次 music21 對齊原本 0.60 拍的時值，得到 0.5 拍。這個差異足以排除直接替換，還不能判定哪種記譜更好。

### 每個模組怎麼驗收

1. 固定《安靜》《楓》各自 `work/` 下的 `notes.json`、`pitch-energy.json`、`structure/normalized.json`、`lyrics.json`，從清理起音前開始跑兩版排譜。另取[現有單元測試](../tests/unit/audio-transcription)的弱起、跨小節、左右手分配、歌詞、踏板等小案例，供 CI 重現。直接讀取既有 `score.json` 能驗證顯示和播放，無法驗證排譜過程。
2. 對齊檔名和音訊路徑後，比對完整樂譜資料，用[現有記譜與播放驗證](../shared/audio-transcription/scoreVerification.ts)檢查兩份輸出，再逐小節比對音高、起拍、時值、休止、連結、左右手、調號、歌詞、踏板、提示 ID 與候選音。比較原曲跳轉時間、播放事件、前端畫面、編輯後存檔和匯出再匯入。差異要能定位到曲名和小節，未釐清前保留 TypeScript 路徑。

本機的 `.audio-score/` 不進 Git，CI 使用小案例。同一環境記錄排譜耗時與記憶體峰值。日後要改良排譜，再用人工核對的錄音或參考譜比較錯音、漏音、節奏、左右手可演奏性和提示誤報。

## 最後切換 API 和工作管理

Python 3.12 用 FastAPI、Uvicorn 提供 API，用 [Pydantic 回應模型](https://fastapi.tiangolo.com/tutorial/response-model/)描述工作狀態。保留前端讀取的欄位名稱、缺省欄位和錯誤訊息格式。

- **就緒與忙碌**　[`GET /api/ready`](../server/api/ready.get.ts) 回 200、`Cache-Control: no-store` 和兩個布林值 `ready`、`busy`。服務已啟動但名額已滿時，兩者都是 `true`。前端此時不傳檔，後端仍須攔下同時送達的第二份上傳。
- **上傳與進度**　[上傳端點](../server/api/audio-scores/index.post.ts)接收 `audio/wav` 和經網址編碼的 `X-Audio-Filename`。串流讀取時檢查 25,000,000 位元組上限。依[檔頭與解碼後檢查](../shared/audio-transcription/uploadWav.ts)限制 60 秒。接受工作回 202 和工作資料，保留 `uploading`、`running`、`succeeded`、`failed`、`cancelled` 和現有階段代碼。
- **錯誤相容性**　[前端](../shared/audio-transcription/jobErrors.ts)依 HTTP 狀態碼及回應本文的 `data.code` 選擇提示。若 WAV 檔頭顯示錄音超過 60 秒，回傳 400 和 `data.code = WAV_TOO_LONG`。接受工作後才從解碼結果判定超長時，回報工作 `status = failed` 和 `errorCode = WAV_TOO_LONG`。兩種路徑都要測，另比對格式錯誤、404、409、413、415 及工作逾時。
- **工作執行**　同一個容器只開一個 API 服務程序，沿用記憶體內的一個工作名額。接收上傳前先占用名額，第二個請求回 409。用 [Python 子程序](https://docs.python.org/3.12/library/asyncio-subprocess.html)執行已移植的 Python 轉譜命令，沿用[現有 Worker](../server/services/audioScoreWorker.ts)的 `→ 階段` 標準輸出回報進度。先不加入外部佇列或資料庫。
- **取消與清理**　取消請求只中止執行中的工作。已成功的工作保留結果。DELETE 清理進行中的工作回 409，清理完成回 202 和 `{"ok":true}`。啟動時設定 `start_new_session=True`。取消或執行超過 30 分鐘時用 `os.killpg` 終止整組子程序，等退出再釋放名額。取消中的工作仍可查到終態。成功後由瀏覽器存好再刪，未清理的工作沿用一小時保留規則。容器重啟或縮到零仍可能遺失工作。
- **音訊下載**　新舊站都整份下載 FLAC，再從本機 Blob 播放。目前 Node.js 端點另支援 HEAD 與 Range。移植方案只保留完整 GET，切換前需確認舊站與其他用戶端都不依賴這兩種請求。[音訊端點測試](../tests/unit/server/audioScoreApi.test.ts)改驗證完整檔案。
- **舊站入口**　切換前確認舊站的書架仍能搬移。舊站仍需使用時，將同一份前端用同源 API 設定建成靜態檔，隨 Python 服務提供，保留原網址、連接埠 3200 和首頁健康檢查。驗證舊網址能讀取原 IndexedDB、下載音軌和匯出書架。移除後端 Node.js 不代表關閉舊站。

### 移除後端 Node.js 前的驗收

1. **API 相容**　用相同的 WAV、模擬 Worker 和固定結果，比對兩套服務的就緒、上傳、進度、取消、逾時與清理。工作 ID 可以不同，查詢、音軌路徑與刪除必須指向同一筆工作。讓同一版前端分別連兩版 API 完成轉譜、存檔和重開。
2. **開發與測試指令**　先用 Python 命令驗證轉譜產物，再同步更新[共用專案指令](../PROJECT.md)、[開發文件](development.md)、[測試清單](test-inventory.html)與 [CI](../.github/workflows/deploy.yml) 的重建和驗證指令。前端建置與 TypeScript 驗證仍可使用 Node.js。
3. **正式容器**　更新 [Dockerfile](../Dockerfile) 的啟動命令、健康檢查和 [E2E 測試入口](../scripts/test-e2e.sh)，後端執行時不依賴 Node.js。保留 FFmpeg、唯讀模型掛載與版本檢查，模型就緒才啟動 API。核對 [Azure 上的 Whisper 本機快取](development.md#read-only-azure-files-models)與離線辨識流程。確認套件能與現有模型共用 image，再從原始 WAV 重跑《安靜》《楓》，驗證轉譜產物、正式 image E2E 和 Azure 冷啟動。全部通過才切換，失敗時回復上一個驗證通過的後端 image。
