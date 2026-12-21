# 音訊轉譜與鋼琴練習產品

2026-12-22 更新。PianoConvert 部分功能已在登入後的免費版確認，其餘依公開產品頁、說明文件與商店資料整理。未比較辨識準確率或實測付費流程。

本專案讓使用者上傳 WAV，或在桌面版 Chrome [選取 YouTube 片段](2026-12-21-youtube-clip-recording.md)，分享分頁音訊後取得最長 60 秒的 WAV。轉譜後可在合成樂譜與分離出的鋼琴音軌間切換，重播選取的小節，再修改樂譜。

## 主要競品｜PianoConvert

[PianoConvert（La Touche Musicale）](https://latouchemusicale.com/en/apps/pianoconvert/)是本專案的主要競品。它能從合奏中分離鋼琴聲部並轉成樂譜，讓使用者在線上改譜、反覆試聽。對照[我們的產品目標](../README.md#goal)，最值得比較的是使用者能否從喜歡的歌曲直接選出一段副歌，校對後接著練習。

### 登入後看到的流程

| 畫面 | 使用者可以做什麼 | 和本專案的差異 |
| --- | --- | --- |
| [主控台](https://hub.latouchemusicale.com/pianoconvert/dashboard) | 新增轉譜、回到最近一首曲子，查看完成數和剩餘次數。 | 我們直接開樂譜架，新增和開舊譜都在同一頁。 |
| [轉譜](https://hub.latouchemusicale.com/pianoconvert/convert) | 免費試用限曲子前 30 秒，當時「完整」按鈕停用並標示「需要訂閱」。可選歌曲連結、音訊／影片檔或瀏覽器錄音。頁面列出 YouTube、SoundCloud、TikTok、Bandcamp，以及 MP3、WAV、MIDI、MP4、MOV 等格式。 | 我們可上傳 WAV，或在支援的桌面 Chrome 錄取 YouTube 任意 1–60 秒。能直接選副歌，但需分享分頁音訊並等選段播完。 |
| 貼上歌曲連結 | 貼上 YouTube 網址後，自動顯示曲名、頻道、片長和播放鍵。選「鋼琴」後才可繼續。 | 我們按「載入」後直接選段。分享前可在嵌入播放器查看曲名和頻道，在時間軸下方查看片長。 |
| [我的樂譜](https://hub.latouchemusicale.com/pianoconvert/my-conversions) | 卡片標示「30 秒片段」、全曲長度和已轉譜比例，提供「全部轉譜」。另有專案分類、搜尋、篩選、排序、格狀與清單檢視。 | 我們的樂譜架以譜面縮圖和曲名辨識作品。若同一首歌有多個片段，原曲起訖比轉譜比例更能幫人找回副歌。 |

這次只走到選定鋼琴，另查看既有片段的樂譜卡。未送出新工作，未操作編輯器或練習功能。其他來源和格式只核對畫面列出的選項。

### 官方文件中的轉譜、編輯與練習功能

匯入歌曲後可選[三種模式](https://help.latouchemusicale.com/en/convertir/transcription-ou-arrangement)。其中**鋼琴分離（Extraction）**最接近本專案，能從合奏中取出原有的鋼琴聲部並轉譜。獨奏轉譜（Transcription）依鋼琴獨奏錄音記譜。改編（Arrangement）則把歌曲重新編成鋼琴曲，即使原曲沒有鋼琴也能使用。

| 操作 | 功能與限制 |
| --- | --- |
| 編輯與校對 | [所有帳號都能不限次數編輯](https://help.latouchemusicale.com/en/partition-et-lecture/modifier-avec-l-editeur)，無須訂閱。可修改音符、新增或刪除小節。有原始錄音時，可在[編輯器](https://help.latouchemusicale.com/en/partition-et-lecture/fonctions-de-l-editeur)交替聆聽原始錄音與修正後的樂譜。官方未說明能否在此直接切換至分離出的鋼琴音軌。 |
| 試聽與下載 | 分離模式可在下載前單獨試聽鋼琴音軌，或試聽移除鋼琴後的伴奏。依[下載說明](https://help.latouchemusicale.com/en/partition-et-lecture/telecharger-vos-fichiers)，PDF 可免費下載。下載 MP3、WAV、MIDI 或 MusicXML 須有有效訂閱，或已用點數支付該次轉譜。 |
| 循環練習 | 在[鋼琴捲簾](https://help.latouchemusicale.com/en/partition-et-lecture/piano-roll)設定起點 A 與終點 B，播放器會循環播放該段。每次修正音符後，都能重聽同一小節。 |

### 優先參考的做法

1. **改完音符就重聽同一小節。** 我們目前可重播一次。PianoConvert 的 A/B 循環可供[選取小節自動循環播放](../todo.md#L31)參考。
2. **找回上次練習的段落。** 先評估在樂譜卡顯示原曲起訖，例如「01:12–01:42」，並保留最近練習位置。曲目增加後再評估搜尋與專案分類。

**比較情境。** 用同一首合奏曲的第二段副歌，記錄從貼連結到聽見目標段落需要幾步、能否只轉這段、改錯音後能否原地反覆試聽，以及下次開啟能否找回該段。免費版只提供開頭時，單獨記錄這項限制。

## 其他能從合奏中辨識原曲鋼琴的產品

| 產品 | 如何取得鋼琴譜 | 試用與校對 |
| --- | --- | --- |
| [Piano2Notes](https://klang.io/piano2notes/) | 可上傳、錄音或貼 YouTube、Instagram、TikTok 連結。轉譜模式可辨識合奏裡的鋼琴，另有改編模式。 | 可切換原始錄音與合成音訊。產品頁未說明原始錄音是否只含分離出的鋼琴。 |
| [Songscription](https://www.songscription.ai/piano-transcription) | 可上傳、貼連結或錄音。能先分離鋼琴，也可[同時辨識多個聲部](https://www.songscription.ai/)。 | 編輯器可手動改音或用文字要求修改。[免費版](https://www.songscription.ai/pricing)轉每首前 30 秒，Plus 與 Pro 上限為每首 15 分鐘。 |
| [Bots for Music](https://botsformusic.com/) | 支援錄音、檔案和 YouTube 連結。[Separate & Transcribe](https://botsformusic.com/roadmap)會先分離鋼琴再轉譜。 | 免費預覽前 30 秒。一般 Pro 轉譜最長 6 分鐘，Model 5.0 最長 5 分鐘。 |
| [NutifAI](https://nutif.ai/tools/piano-transcription) | 可先從混音分離鋼琴，再辨識和弦與雙手演奏。 | 支援 PDF、MIDI、MusicXML 和 LilyPond。 |
| [Moises](https://moises.ai/tools/audio-to-sheet-music/) | 選鋼琴等目標樂器後上傳歌曲，系統分離該樂器並產生五線譜。 | 可跟著歌曲播放進度讀譜。 |

## 樂譜、編輯與練習

| 產品 | 適合比較的功能 |
| --- | --- |
| [Ivory](https://ivory-app.com/) | 貼連結、同步五線譜和鋼琴捲簾、點小節跳轉、放慢與循環練習。[Piano 模式](https://ivory-app.com/piano-transcription/)針對獨奏。 |
| [Melody Scanner](https://melodyscanner.com/) | 網頁編輯器與多種記譜方式。[iOS 版](https://apps.apple.com/us/app/melody-scanner/id6472921068)可從影片、錄音或檔案轉譜，免費版限制 40 小節，無法分離多件樂器。 |
| [AnthemScore](https://lunaverus.com/) | 有桌面版與線上試用，桌面版可一次購買，編輯與播放功能依版本而異。 |
| [LoveMyScore](https://www.lovemyscore.pro/convert/piano-transcription) | 網頁錄音或上傳音訊，播放辨識結果並匯出 MIDI、MusicXML。 |
| [Tembrica](https://tembrica.com/en/audio-to-notes) | 提供樂譜、鋼琴捲簾、逐音分析和 MIDI。可移除鼓聲，未確認可單獨擷取鋼琴。 |
| [ScoreCloud](https://scorecloud.com/) | 可從 MP3、YouTube 或現場演奏產生旋律與和弦譜。 |
| [Keys](https://apps.apple.com/us/app/keys-play-any-song-on-piano/id6769897403) | 可循環片段、變速、移調、顯示踏板與匯出 PDF。 |

## 將歌曲重新編成鋼琴曲

即使原曲沒有鋼琴，也能產生新的鋼琴聲部。這類結果不宜用來評估原曲鋼琴的辨識準確率。

- [PianoConvert](https://latouchemusicale.com/en/apps/pianoconvert/) 和 [Piano2Notes](https://klang.io/piano2notes/) 都提供獨立的改編模式。
- [Songscription](https://www.songscription.ai/piano-cover-creator) 可依難度產生鋼琴獨奏版。[Musigana](https://www.musigana.com/) 也提供鋼琴改編。
- [Pop2Piano](https://arxiv.org/abs/2211.00895) 是從流行歌曲音訊產生鋼琴演奏的研究模型。

## 可單獨比較的處理步驟

- **音訊轉 MIDI**　[Spotify Basic Pitch](https://basicpitch.spotify.com/)、[NeuralNote](https://github.com/DamRsn/NeuralNote)、[RipX DAW](https://hitnmix.com/ripx-daw/) 和 [Melodyne](https://helpcenter.celemony.com/M5/doc/melodyneAssistant5/en/M5tour_ExportMIDI_otherDAWs?env=dawsWithoutAra) 可用來比較音符擷取。[Samplab 已於 2026-09-17 停止服務](https://www.macrumors.com/2026/10/19/apple-samplab-acquisition/)。
- **分離鋼琴音軌**　[LALAL.AI](https://www.lalal.ai/guides/how-to-remove-piano/)、[Mubert](https://mubert.com/render/tools/isolate-piano)、[MVSEP](https://www.mvsep.com/en/algorithms)、[Fish Audio](https://fish.audio/stem-splitter/piano/) 和 [Notevibes](https://notevibes.com/piano-extractor) 可用來比較鋼琴音軌中的漏音和其他樂器殘留。
