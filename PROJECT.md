# UI 設計原則

設計 UI 時應保持專業、簡潔並聚焦使用者任務。預設移除低資訊密度、重複解釋、顯而易見的操作提示、裝飾性標籤，以及使用者未要求的選項。只有在使用者可能無法完成任務、操作具有風險，或系統狀態需要解釋時才顯示提示。不要用大量卡片、徽章、步驟文案或教學文字填滿畫面。

撰寫 UI 文案或其他使用者可見文字時，避免 AI 感或生成式文案：不要重述畫面已呈現的流程，不要為填滿空間加入說明，不要堆疊抽象形容詞或刻意使用工整口號。優先使用簡短、具體、符合操作情境的詞句，並維持名詞一致；沒有操作或判斷價值的文字直接省略。

系統畫面應保持簡潔，只呈現使用者完成當前任務所需的資訊。若某段文字、狀態或提示不會影響使用者判斷下一步，就不要顯示；避免用重複文案、裝飾性狀態、低資訊密度提示或 AI 感文案填滿畫面。

# 功能設計文件

只提交定案的設計文件，不提交 Agent 之間的討論紀錄。

# 寫測試方式

所有功能修改預設走 TDD：先依 change scope 寫失敗測試，再實作到通過。

1. Unit test：
   - 使用 Vitest。
   - 適用於純邏輯、資料轉換、狀態更新、error handling，或可以用 stub / mock 隔離外部依賴的程式。

2. Component test：
   - 使用 Vitest、Nuxt Test Utils 與 Vue Test Utils。
   - 適用於 Vue / Nuxt 元件的 render、props、emit、互動與狀態變化。

3. E2E test：
   - 使用 Playwright。
   - 只驗證需要真實瀏覽器或前後端串接的核心流程。Unit 或 Component 已涵蓋主要風險時，不再加 E2E。
   - 從 `tests/fixtures/site.ts` 匯入 `test`，另開獨立瀏覽器環境時使用 `newPage`。轉譜流程走本機後端，用 `api.inference` 暫停或放行推論。從既有樂譜開始的測試用 `restoreJob` 載入固定資料。

# 驗證方式

1. 每次修改程式後，執行 `npm test` 跑全部 Unit / Component test。
2. 樂譜生成的 Unit test 使用固定的辨識資料，驗證音符、拍點、時值和延音，不重跑 AI。
3. 僅在 AI 辨識流程變更（音訊前處理、分軌、模型、推論、參數或相關套件）或使用者要求重建時，從原始 WAV 重建《安靜》和《楓》，以本機權限執行 `npm run audio:score:verify`。
   - 僅辨識流程變更時，加上 `PLAYWRIGHT_HEADLESS=false`，由 Agent 在最新網站實際檢查兩首譜的排版、播放與跳轉。
   - 辨識流程變更時，另執行 `npx tsx scripts/build-score-examples.ts` 重建三首範例樂譜，再執行 `npm run test:e2e -- tests/e2e/score-examples.spec.ts` 驗證。
4. 本機和 CI 共用 `npm run test:e2e`。靜態前端使用 `3500`，正式後端容器使用 `3400`，不佔用 `3200`，不下載模型或執行 AI 推論。
   - 開發中執行 `npm run test:e2e -- <測試檔>`，只跑受影響的流程。
   - 每批程式變更交付前執行 `npm run test:e2e` 跑完整套件。只改文件時不必執行。
   - 日常錄音 E2E 使用固定素材錄製 3 秒。只有改動 YouTube 選段功能的錄音機制、播放同步或音訊處理時，才另外用真實 YouTube 影片錄滿 60 秒，確認下載的 WAV 長度為 60 秒且有聲音。單純調整介面或快捷鍵時，跳過這項額外驗收。
5. 每次修改程式後執行 `npm run build`。本次 E2E 已重新建置後端 image 時可省略。
6. 修改 `Dockerfile`、`.dockerignore`、`package.json`、`package-lock.json`、`scripts/audio-score/`，或新增頂層目錄時，另外執行 `docker compose up --build -d`；容器狀態為 `healthy` 才算完成。
