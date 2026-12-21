# 音訊轉譜與鋼琴練習產品

2026-12-22 核對公開產品頁、說明文件與商店資料。以下比較公開功能，未實測辨識準確率、付費流程或各地區可用性。

本專案讓使用者上傳 WAV，或在桌面版 Chrome [選取 YouTube 片段](2026-12-21-youtube-clip-recording.md)，分享分頁音訊後取得最長 60 秒的 WAV。轉譜後可在合成樂譜與分離出的鋼琴音軌間切換，重播選取的小節，再修改樂譜。

## 從合奏中辨識原曲鋼琴

| 產品 | 如何取得鋼琴譜 | 試用與校對 |
| --- | --- | --- |
| [Piano2Notes](https://klang.io/piano2notes/) | 可上傳、錄音或貼 YouTube、Instagram、TikTok 連結。轉譜模式可辨識合奏裡的鋼琴，另有改編模式。 | [播放器](https://klang.io/help/transcription-viewer/)可切換原始音訊和合成音訊。原始音訊是否只含分離出的鋼琴，說明頁未明示。 |
| [PianoConvert](https://latouchemusicale.com/en/apps/pianoconvert/) | 可上傳音訊或影片、貼 YouTube 連結或在瀏覽器錄音。轉譜模式要求原曲能清楚聽見鋼琴。 | [編輯器](https://latouchemusicale.crunch.help/en/piano-convert/how-to-edit-my-transcribed-sheet-music-with-the-la-touche-musicale-editor)限付費轉譜與有效訂閱使用。 |
| [Songscription](https://www.songscription.ai/piano-transcription) | 可上傳、貼連結或錄音。能先分離鋼琴，也可[同時辨識多個聲部](https://www.songscription.ai/)。 | 編輯器可手動改音或用文字要求修改。[免費版](https://www.songscription.ai/pricing)轉每首前 30 秒，Plus 與 Pro 上限為每首 15 分鐘。 |
| [Bots for Music](https://botsformusic.com/) | 支援錄音、檔案和 YouTube 連結。[Separate & Transcribe](https://botsformusic.com/tutorials/audio-demixing)會先分離鋼琴再轉譜。 | 免費預覽前 30 秒。一般 Pro 轉譜最長 6 分鐘，Model 5.0 最長 5 分鐘。 |
| [NutifAI](https://nutif.ai/tools/piano-transcription) | 可先從混音分離鋼琴，再辨識和弦與雙手演奏。 | 支援 PDF、MIDI、MusicXML 和 LilyPond。 |
| [Moises](https://moises.ai/tools/audio-to-sheet-music/) | 選鋼琴等目標樂器後上傳歌曲，系統分離該樂器並產生五線譜。 | 可跟著歌曲播放進度讀譜。 |

**比較時要分開看兩件事。** 免費預覽歌曲開頭，未必能讓使用者直接試副歌。能切換原音與合成音，也未必能單獨聽到原曲鋼琴。評估產品時，應用同一段合奏副歌實測選段與校對。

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
