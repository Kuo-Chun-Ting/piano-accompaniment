# E2E 測試分層規劃

2026-12-16 · 已實作 · 依 `038dc78` 盤點 [Playwright](../playwright.config.ts#L10) 收錄的 50 項測試。現行測項見[測試清單](test-inventory.html)。

**E2E 從 50 項縮到 9 項。** 網站保留轉譜與書架搬移、關分頁後接回轉譜、開啟範例、編輯歌詞、手機改音、翻頁閱讀、單曲匯入匯出和下載 PDF。第 9 項是獨立 HTML 的驗證，另有腳本直接使用。

| 去向 | 原案例數 | 編號 |
| --- | ---: | --- |
| 保留網站 E2E | 8 | 12、13、21、26、41、43、47、49 |
| 保留獨立 HTML 驗證 | 1 | 2 |
| 移至 Unit | 4 | 29、32、33、45 |
| 移至 Component | 18 | 7、11、14、16、17、22、24、25、27、28、30、35、38、39、40、42、44、50 |
| 併入已有流程 | 3 | 6、18、23 |
| 直接刪除 E2E | 16 | 1、3、4、5、8、9、10、15、19、20、31、34、36、37、46、48 |

## 怎麼取捨

先問使用者會損失什麼。低層測試能擋住約八成風險，就接受次要差異，移除對應的 E2E。八成是工程判斷，沒有實測百分比。瀏覽器測試數量也沒有配額。

- **保留**能驗出整條流程接不起來、資料遺失、檔案不能用，或主要操作無法完成的案例。例如把草稿寫進錯的小節，重新整理後使用者會拿到錯的樂譜。
- **移層**先補最重要的輸入與結果。純資料、計算和狀態用 Unit，元件接收事件後的行為用 Component。沿用相同情境，不必逐項新增 22 個測試。
- **併入**只在既有流程換一份輸入或多驗一個結果。不能把原本的整套操作藏進另一項。
- **刪除**表示已有足夠保護，或剩下的風險不值得常態驗證。滑鼠軌跡、移入色碼、面板位移幾個像素都可以放掉。#4 的取捨也與上一版不同，元件已保護提示時機和內容，接受窄螢幕裁切不會由 CI 自動發現。

## 逐項對照

下表保留重構前的案例編號與判斷依據，原始碼連結指向 `038dc78`。每個原案例只計一次。

### 外觀與獨立樂譜

| 編號 | 原測項 | 去向 | 要防的問題與可接受的缺口 |
| ---: | --- | --- | --- |
| 1 | [深色模式重載](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/appearance.spec.ts#L6) | 刪除 | [appearance:4](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/ui/appearance.test.ts#L4) 和 [AppearanceToggle:51](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AppearanceToggle.test.ts#L51) 已驗深淺偏好與還原。不再抽查載入瞬間的顏色，原測試也無法證明全程沒有閃白。 |
| 2 | [獨立 HTML 樂譜](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-score-viewer.spec.ts#L43) | 保留 | [獨立驗證腳本](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/scripts/audio-score-verify.ts#L89) 直接使用這項。驗實際產出的 HTML 能開啟、顯示譜面及操作播放控制。音訊用替身，不能證明有聲音。 |

### 選檔、上傳與轉譜

| 編號 | 原測項 | 去向 | 要防的問題與可接受的缺口 |
| ---: | --- | --- | --- |
| 3 | [選檔與試聽](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L4) | 刪除 | [AudioScoreWorkspace:117](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L117)、[AudioScoreWorkspace:131](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L131) 已驗選檔、拖放與清除，[AudioFilePreview:24](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioFilePreview.test.ts#L24) 驗試聽。#49 仍會送出真檔。不再驗叫出選檔器的每種方式與長檔名間距。 |
| 4 | [手機冷啟動提示](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L88) | 刪除 | [AudioScoreWorkspace:975](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L975) 已驗 1 秒後顯示全文、計時及上傳後消失。接受 320 px 裁切不會被自動抓到。改提示或上傳版面時再用窄螢幕確認。 |
| 5 | [進度切換](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L115) | 刪除 | [AudioScoreWorkspace:243](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L243) 已逐階段驗文字、完成格數和目前步驟。放棄預覽區完全不移動的座標檢查。 |
| 6 | [上傳後重開並跳轉](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L152) | 併入 #49 | #49 用中文檔名上傳，重開後確認原曲播放時間真的前進。#43 原本就有長音檔跳轉。不再為同一條成功流程另跑一次轉譜。 |
| 7 | [失敗、重試與取消](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L211) | Component | [audioScoreWorker:61](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/server/audioScoreWorker.test.ts#L61)、[audioScoreJobs:70](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/server/audioScoreJobs.test.ts#L70) 已驗失敗能再送與取消。[AudioScoreWorkspace:327](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L327) 補失敗後以原檔重試、取消送到新編號。放棄在容器內刻意製造失敗。 |
| 8 | [轉譜中拖動試聽進度](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L243) | 刪除 | [PlaybackControls:6](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/PlaybackControls.test.ts#L6) 已驗播放進度更新不會蓋掉使用者選的位置，[AudioScoreWorkspace:327](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L327) 驗轉譜中仍可試聽。刪掉按住滑鼠 1.2 秒及來回拖曳的流程。 |
| 9 | [跨裝置控制列](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L275) | 刪除 | [AudioScoreWorkspace:472](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L472) 已驗從書架開新增視窗。#26 實際在手機尺寸操作儲存。放棄在多個寬度逐一量按鈕中心、間距和捲動前後座標。 |
| 10 | [選檔頁用色](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L354) | 刪除 | [ProductIcon:8](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ProductIcon.test.ts#L8) 已驗共用圖示。滑鼠移入時的色碼、按鈕底色差異交給設計檢查，不補同樣的元件斷言。 |
| 11 | [上傳前已有人轉譜](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L385) | Component | [uploadWav:6](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/audio-transcription/uploadWav.test.ts#L6)、[audioScoreApi:69](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/server/audioScoreApi.test.ts#L69) 已驗長度邊界和忙碌拒收。[AudioScoreWorkspace:1177](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L1177) 補超時不連線、服務已忙時不送檔且可再試。省去另一筆占用容器的工作。 |
| 12 | [關分頁後接回轉譜](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/audio-studio.spec.ts#L419) | 保留 | 後端收到音檔後關掉分頁，再開同站取回原工作，最後只建立一筆。驗跨分頁儲存、查詢及接回結果。無法推論 iPhone 休眠或 Azure 縮容後的結果。 |

### 歌詞

| 編號 | 原測項 | 去向 | 要防的問題與可接受的缺口 |
| ---: | --- | --- | --- |
| 13 | [歌詞草稿重載](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/lyrics-editing.spec.ts#L11) | 保留 | 輸入歌詞後直接儲存，重開驗內容。再輸入未存文字並重載，驗草稿仍在。存檔失敗重試在 [ArrangementGrid:297](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ArrangementGrid.test.ts#L297) 補，不再攔截真實資料庫寫入或逐鍵測對話框。 |
| 14 | [長歌詞重排與復原](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/lyrics-editing.spec.ts#L81) | Component | [ScoreLyricEditor:191](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ScoreLyricEditor.test.ts#L191) 已驗提交時機，[scoreSystems:179](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/ui/scoreSystems.test.ts#L179) 已驗換行規則。補 [ArrangementGrid:259](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ArrangementGrid.test.ts#L259) 復原後回到原歌詞和分行資料，略過實際文字寬度。 |
| 15 | [跨譜行拖曳歌詞](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/lyrics-editing.spec.ts#L100) | 刪除 | [lyrics:7](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/arrangement/lyrics.test.ts#L7) 已驗跨小節連字，[ScoreLyricEditor:214](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ScoreLyricEditor.test.ts#L214)、[ScoreLyricEditor:251](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ScoreLyricEditor.test.ts#L251) 已驗選取與解除。放棄滑鼠跨兩行的實際路徑。 |
| 16 | [跨行移字後復原](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/lyrics-editing.spec.ts#L149) | Component | [lyrics:94](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/arrangement/lyrics.test.ts#L94) 已驗跨小節移字。沿用 [ScoreLyricEditor:102](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ScoreLyricEditor.test.ts#L102)，補復原後回到原字與選取範圍，不重播整段鍵盤操作。 |
| 17 | [舊移字動作搶焦點](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/lyrics-editing.spec.ts#L174) | Component | 在 [PianoScore](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/components/PianoScore.vue#L66) 補移字後的焦點要求用過即清除，重排不重送。不驗實際游標位置。 |
| 18 | [換欄時觸發重排](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/lyrics-editing.spec.ts#L196) | 併入 #13 | #13 用長歌詞換到下一行空拍，再輸入並存檔，重開確認字在正確拍點。這能抓到寫錯欄位，不再單獨量焦點或測速度欄快捷鍵。 |
| 19 | [編輯工具的位置](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/lyrics-editing.spec.ts#L215) | 刪除 | [ScoreLyricEditor:318](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ScoreLyricEditor.test.ts#L318) 已驗連字工具指向正確的拍點。#26 需實際按到儲存。取消九種視窗寬度的選單點擊和對齊檢查。 |

### 閱讀

| 編號 | 原測項 | 去向 | 要防的問題與可接受的缺口 |
| ---: | --- | --- | --- |
| 20 | [進出閱讀模式](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/reading-mode.spec.ts#L45) | 刪除 | [ArrangementGrid:469](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ArrangementGrid.test.ts#L469)、[ArrangementGrid:491](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ArrangementGrid.test.ts#L491) 已驗閱讀模式切換、暫停和退出。#21 自然進出閱讀模式，不再量視窗四邊。 |
| 21 | [翻頁與返回位置](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/reading-mode.spec.ts#L75) | 保留 | 用一首多頁譜進入閱讀，翻一頁，確認真的顯示下一行譜，離開後回到所讀位置。[scorePages:6](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/ui/scorePages.test.ts#L6) 負責分頁規則。只用一種視窗與一種翻頁方式。 |
| 22 | [滑動翻頁](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/reading-mode.spec.ts#L133) | Component | 在 [閱讀模式](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/composables/useReadingMode.ts#L40) 的元件測試用一次有效滑動和一次輕點驗翻頁決策。放棄滑鼠滾輪序列、速度矩陣、逐格跟手與回彈位置。 |
| 23 | [手機橫向閱讀](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/reading-mode.spec.ts#L184) | 併入 #21 | #21 直接用手機橫向尺寸和含歌詞的譜，翻到下一頁後確認譜行與歌詞未被裁掉。不逐頁遍歷、不另跑直向版本。 |

### 編輯樂譜與提示

| 編號 | 原測項 | 去向 | 要防的問題與可接受的缺口 |
| ---: | --- | --- | --- |
| 24 | [移調後編輯並存檔](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L33) | Component | [scoreEditing:76](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/arrangement/scoreEditing.test.ts#L76) 已驗移調換算，[ArrangementGrid:427](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ArrangementGrid.test.ts#L427) 補改音、手別或指法後草稿存回原調。真正儲存並重開只跑 #26。 |
| 25 | [編輯譜面後回書架](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L64) | Component | [scoreEditing:92](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/arrangement/scoreEditing.test.ts#L92) 和 [scoreEditing:117](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/arrangement/scoreEditing.test.ts#L117) 已驗和弦及合併儲存。補 [編輯面板](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/components/ScoreEditPanel.vue#L52) 拒絕錯誤和弦、改名後書架用新標題。放棄最右端和弦的像素邊界。 |
| 26 | [手機選和弦內單音](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L102) | 保留 | 手機尺寸下從和弦選一個音、升音、儲存、重開。確認只有選到的音改變。按得到按鈕且存對音即可，不量面板與音符的距離。 |
| 27 | [拖音符與踏板](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L121) | Component | [scoreEditing:107](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/arrangement/scoreEditing.test.ts#L107) 已驗踏板半拍對齊。補音高與踏板變更後復原、取消回到原譜。直接送編輯事件，不模擬滑鼠拖幾格。 |
| 28 | [空白標題擋儲存](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L158) | Component | 補 [ScoreEditPanel](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/components/ScoreEditPanel.vue#L52) 標題空白時，速度欄送出仍報錯，改對後才套用。[ArrangementGrid:707](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ArrangementGrid.test.ts#L707) 只驗匯出前檢查。 |
| 29 | [試音只載入需要的音檔](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L175) | Unit | 針對 [usePianoPlayback](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/composables/usePianoPlayback.ts#L239) 補 D、E、D 試音與播放共用快取，驗實際要求哪些音檔。用替身提供解碼結果。 |
| 30 | [多小節提示與練習速度](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L198) | Component | 在 [PianoScore](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/components/PianoScore.vue#L237) 驗每行只顯示一次提示，[ArrangementGrid:650](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ArrangementGrid.test.ts#L650) 補取消後譜面速度還原，練習速度不變。 |
| 31 | [桌機面板位置與分組](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L232) | 刪除 | [scorePanel:7](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/ui/scorePanel.test.ts#L7) 已驗可用空間和定位。刪掉按鈕數、底色、分組換行及距離音符 16 px 的檢查。 |
| 32 | [新增音符記住時值](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L262) | Unit | 直接呼叫 [useScoreEditor](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/composables/useScoreEditor.ts#L173)。手選兩拍，小節末只能放 ¼ 拍，下一音仍要用兩拍。 |
| 33 | [點跨小節綁音後半段](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L280) | Unit | 在 [useScoreEditor](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/composables/useScoreEditor.ts#L120) 驗點綁音後段會指定第二小節、改到整音、縮短後回到第一小節。[scoreEditing:36](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/arrangement/scoreEditing.test.ts#L36) 已驗跨線音符。不量面板位置。 |
| 34 | [桌機拖曳面板](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L315) | 刪除 | 不再驗滑鼠移動 4、5、6 px、拖曳路徑和捲動後座標。面板跟隨與釘選的狀態交給 #35。 |
| 35 | [釘選與離開編輯](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L352) | Component | 在 [ScoreEditPanel](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/components/ScoreEditPanel.vue#L93) 補釘選後換音仍固定、解除後再跟隨、退出編輯即重設。只驗狀態與選取對象。 |
| 36 | [平板拖曳與旋轉](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L386) | 刪除 | [scorePanel:41](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/ui/scorePanel.test.ts#L41) 已驗縮小視窗後只調整超界的方向，#35 驗釘選。接受觸控拖曳和頁面捲動互相干擾時不會自動報錯。 |
| 37 | [歌詞編輯時畫面不跳動](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L417) | 刪除 | 同一行播放時是否捲動幾個像素不單獨驗。#13 驗歌詞寫入與重開，保留改動不遺失的檢查。 |
| 38 | [移調後逐項處理提示](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L450) | Component | [scoreSuggestions:23](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/arrangement/scoreSuggestions.test.ts#L23) 已驗提示隨移調變化。沿用 [ArrangementGrid:681](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/ArrangementGrid.test.ts#L681)，補採用、略過、復原後儲存的處理結果。 |
| 39 | [手機點提示](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L482) | Component | [scoreSuggestions:57](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/arrangement/scoreSuggestions.test.ts#L57) 已驗合併。和 #38 共用元件情境，補保留與放棄後提示是否回來。不量觸控後捲到的位置。 |
| 40 | [高把握提示仍等使用者決定](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-editing.spec.ts#L506) | Component | [scoreReview:58](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/audio-transcription/scoreReview.test.ts#L58) 已驗原音與踏板未被自動修改。補預覽不套用、明確採用才變更、復原後存回正確內容。不檢查分隔線。 |

### 範例、書架與檔案

| 編號 | 原測項 | 去向 | 要防的問題與可接受的缺口 |
| ---: | --- | --- | --- |
| 41 | [三首內建範例](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-examples.spec.ts#L3) | 保留 | 沿用[既有範例驗證入口](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/AGENTS.md#L33)，三組實際發布檔都要能開譜、載入鋼琴音軌且不呼叫 API。完整試聽走一首，副本重開已有 [AudioScoreWorkspace:1292](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L1292)。 |
| 42 | [範例樂譜載入失敗](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-examples.spec.ts#L78) | Component | [AudioScoreWorkspace:1245](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L1245) 測試聽檔失敗。另補樂譜 JSON 首次 404、重試成功且不送轉譜。刪除後重開要能重新取得樂譜。 |
| 43 | [單曲匯出後換瀏覽器](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-file.spec.ts#L40) | 保留 | 編輯中下載單曲檔，另一個瀏覽器環境匯入，確認能續編草稿並播放、跳轉原曲，不連後端。欄位逐一比對交給 [scoreFile:39](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/score-library/scoreFile.test.ts#L39)。 |
| 44 | [舊 WAV 樂譜](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-file.spec.ts#L111) | Component | [scoreFile:114](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/score-library/scoreFile.test.ts#L114) 已驗舊 WAV 匯出限制。補舊譜能選原曲、匯出顯示原因且不下載。接受舊 WAV 實際解碼不再單獨驗。 |
| 45 | [多首書架合併與順序](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-file.spec.ts#L139) | Unit | [scoreFile:131](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/score-library/scoreFile.test.ts#L131) 已驗多首往返。補 [importScores](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/composables/useScoreLibrary.ts#L104) 在已有兩首時匯入兩首，核對四份資料、排序、草稿及不覆寫。整架檔案實際搬移由 #49 驗。 |
| 46 | [書架縮圖與操作](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-library.spec.ts#L5) | 刪除 | [AudioScoreWorkspace:763](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L763)、[AudioScoreWorkspace:785](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L785) 已驗改名與刪除，[scoreDocumentStore:51](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/score-library/scoreDocumentStore.test.ts#L51) 驗順序，#49 會重開書架。放棄逐張檢查縮圖解碼。 |
| 47 | [下載 PDF](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-pdf.spec.ts#L7) | 保留 | 實際下載 PDF，檢查檔頭、末段長歌詞在輸出內容中完整保留，網站仍可操作。[scorePdfLayout:38](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/ui/scorePdfLayout.test.ts#L38) 驗切頁。刪除每個連字號與間距的量測。 |
| 48 | [無歌詞時的譜面間距](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/e2e/score-spacing.spec.ts#L10) | 刪除 | 取消無歌詞譜面的踏板高度與上下留白比較。#47 驗檔案與內容，間距變大不會導致部署失敗。 |

### 前後端串接

| 編號 | 原測項 | 去向 | 要防的問題與可接受的缺口 |
| ---: | --- | --- | --- |
| 49 | [完整轉譜與書架搬移](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/static/separation.spec.ts#L5) | 保留 | 真實上傳、依同一編號查詢、取得 FLAC、清除工作。封鎖 API 後重開、匯出書架、跨來源匯入並播放。驗後端清除資料後使用者仍拿得到樂譜和音軌。 |
| 50 | [就緒後上傳才遇到 409](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/static/separation.spec.ts#L72) | Component | [audioScoreApi:69](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/unit/server/audioScoreApi.test.ts#L69) 已驗後端忙碌時拒收。補 [AudioScoreWorkspace:174](https://github.com/Kuo-Chun-Ting/piano-accompaniment/blob/038dc7810cb229c6effd322b78843a921ef37ec3/tests/component/AudioScoreWorkspace.test.ts#L174) 就緒後收到 409 時保留自己的檔案、隱藏他人檔名、只在手動重試時再送。和 #11 共用上傳準備。 |

## 驗收結果

本機與 CI 沿用[同一套 E2E](2026-12-16-e2e-design.md)。本機型別檢查、571 項 Vitest 和 9 項 Playwright 測試通過。#12 與 #49 使用本機正式後端，只替換四個推論工具。#2 與 #41 保留原測試路徑。

新增及擴充的測試分布在[上傳與書架](../tests/component/AudioScoreWorkspace.test.ts)、[譜面操作](../tests/component/ArrangementGrid.test.ts)、[分行提示](../tests/component/PianoScore.test.ts)、[音符編輯](../tests/unit/arrangement/scoreEditor.test.ts)、[試音](../tests/unit/audio/pianoPlaybackReference.test.ts)和[書架合併](../tests/unit/score-library/scoreLibrary.test.ts)。
