# UI 設計原則

設計 UI 時應保持專業、簡潔並聚焦使用者任務。預設移除低資訊密度、重複解釋、顯而易見的操作提示、裝飾性標籤，以及使用者未要求的選項。只有在使用者可能無法完成任務、操作具有風險，或系統狀態需要解釋時才顯示提示。不要用大量卡片、徽章、步驟文案或教學文字填滿畫面。

撰寫 UI 文案或其他使用者可見文字時，避免 AI 感或生成式文案：不要重述畫面已呈現的流程，不要為填滿空間加入說明，不要堆疊抽象形容詞或刻意使用工整口號。優先使用簡短、具體、符合操作情境的詞句，並維持名詞一致；沒有操作或判斷價值的文字直接省略。

系統畫面應保持簡潔，只呈現使用者完成當前任務所需的資訊。若某段文字、狀態或提示不會影響使用者判斷下一步，就不要顯示；避免用重複文案、裝飾性狀態、低資訊密度提示或 AI 感文案填滿畫面。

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
   - 適用於跨元件、跨頁面、音訊上傳、API 串接與完整使用者流程。
   - 模擬轉譜回應，用固定的樂譜資料測試目前網站，不用舊的 `index.html` 驗證新版網站。

4. 修改 Unit / Component / E2E test 時，同步更新 `docs/test-inventory.html`。

# 驗證方式

1. 每次修改程式後，執行 `npm test` 跑全部 Unit / Component test。
2. 樂譜生成的 Unit test 使用固定的辨識資料，驗證音符、拍點、時值和延音，不重跑 AI。
3. 只有辨識流程變更（音訊前處理、分軌、模型、推論程式、辨識參數或相關套件）或使用者要求重建轉譜產物時，才用目前的程式從原始 WAV 重建 `.audio-score/安靜` 與 `.audio-score/楓`。重建後使用本機權限執行 `npm run audio:score:verify`，兩者都通過才算完成。
   - 辨識流程變更時，另執行 `npx tsx scripts/build-score-examples.ts` 重建三首範例樂譜，再執行 `npm run test:e2e -- tests/e2e/score-examples.spec.ts` 驗證。
4. 驗證獨立輸出的 HTML 外觀與音訊跳轉時，從專案根目錄執行 `npm run audio:score:serve`，再用 Browser 開啟 `http://127.0.0.1:3200/.audio-score/安靜/index.html` 與 `http://127.0.0.1:3200/.audio-score/楓/index.html`。必須實際檢查兩份畫面；不可使用 `file://`，也不可只依賴自動驗證結果。
5. E2E 分兩種，都不使用 `3200`：
   - 開發中執行 `npm run test:e2e -- <測試檔>`，只跑受影響的流程。未設定 `PLAYWRIGHT_BASE_URL` 時，由 Playwright 自動在 `3300` 啟動 dev server；不要改用 `npm run dev` 的 `3000`。
   - 一批程式變更交付前執行 `npm run test:e2e:image`，對正式 image 的容器（`3400`）跑 E2E，與 CI 相同。只改文件時不必執行。
6. 每次修改程式後執行 `npm run build`，通過才算完成。已執行 `npm run test:e2e:image` 時，image 內的建置可取代這一步。
7. 修改 `Dockerfile`、`.dockerignore`、`package.json`、`package-lock.json`、`scripts/audio-score/`，或新增頂層目錄時，另外執行 `docker compose up --build -d`；容器狀態為 `healthy` 才算完成。
