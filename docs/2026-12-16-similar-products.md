# 類似產品

**和本專案最接近的是能從完整歌曲抽出鋼琴、轉成可編輯樂譜的網站：Songscription、PianoConvert、BotsForMusic、NutifAI、Tembrica。** 其他產品只轉獨奏鋼琴錄音、改編成鋼琴版、只輸出 MIDI，或只分離音軌。

本專案的特色是保留分離出的原曲鋼琴音軌，和樂譜切換播放、重播選取小節，用來對照轉譜結果。第 1 類產品的頁面沒有提到這種對照方式。Ivory 有樂譜同步顯示與循環播放，但只處理獨奏鋼琴。

2026-12-16 整理。資料來自產品頁面、商店頁面、說明文件與評測文章，未實際試用；準確度、價格和功能以官網為準。只來自搜尋摘要、未讀到原始頁面的項目另行註明。

## 1. 從完整歌曲抽出鋼琴，轉成可編輯樂譜

| 產品 | 形式 | 與本專案的差異 |
| --- | --- | --- |
| [Songscription](https://www.songscription.ai/) | 網站 | 單一樂器模式會只擷取該樂器，其餘盡量忽略。另支援多種樂器、多樂器同時轉譜、鋼琴改編、樂譜拍照與 PDF 辨識、以文字指令改譜的 AI 助手。輸入可用 MP3、WAV、M4A、YouTube／Instagram／TikTok 連結或麥克風。輸出 PDF、MIDI、MusicXML、Guitar Pro。免費轉 30 秒，Plus／Pro 每首最長 15 分鐘。 |
| [PianoConvert（La Touche Musicale）](https://latouchemusicale.com/en/) | 網站 | 匯入時選[多樂器](https://latouchemusicale.crunch.help/en/piano-convert/piano-or-multi-instrument-track-choose-the-right-option-during-import)會先分離鋼琴再轉譜。可貼 YouTube 連結。輸出 MIDI、MusicXML。[編輯器](https://latouchemusicale.crunch.help/en/piano-convert/how-to-edit-my-transcribed-sheet-music-with-the-la-touche-musicale-editor)只開放付費使用。 |
| [BotsForMusic](https://botsformusic.com/) | 網站 | 付費版可從完整歌曲分離鋼琴再轉譜，免費版每首最長 6 分鐘。僅見於搜尋摘要。 |
| [NutifAI](https://nutif.ai/tools/piano-transcription) | 網站 | 需要時先分離音軌，輸出 PDF、MIDI、MusicXML、LilyPond。僅見於搜尋摘要。 |
| [Tembrica](https://tembrica.com/en/audio-to-notes) | 網站 | 用 HTDemucs 分離音軌，輸出鋼琴捲簾、MIDI 和樂譜。偏一般轉譜，不限鋼琴。 |

## 2. 只轉獨奏鋼琴錄音

需要先有乾淨的鋼琴錄音，混合音樂會影響結果。

| 產品 | 形式 | 特點 |
| --- | --- | --- |
| [Piano2Notes（Klangio）](https://klang.io/piano2notes/) | 網站、[iOS](https://apps.apple.com/us/app/piano2notes/id1589420929)、[Android](https://play.google.com/store/apps/details?id=com.piano2notes) | 可上傳、貼 YouTube 連結或直接錄音，有編輯器，輸出 PDF、MIDI、MusicXML。iOS 商店頁說明無法分離多種樂器。另有 Arrangement 模式改編整首歌。 |
| [Ivory](https://ivory-app.com/) | 網站 | 樂譜與鋼琴捲簾同步顯示，可循環、放慢、分左右手、偵測和弦。[評測](https://bedroomproducersblog.com/2026/03/25/ivory-piano-app/)指出需獨奏鋼琴，無法分離其他樂器。 |
| [Melody Scanner（Klangio）](https://apps.apple.com/us/app/-/id6472921068) | iOS | 抓旋律與和弦，產生樂譜或互動鋼琴捲簾。免費版限 40 小節，上傳自己的檔案需付費。 |
| Piano Transcriptionist | iOS | 鋼琴錄音轉 MIDI，再產生樂譜。 |
| [AnthemScore](https://lunaverus.com/) | 桌面軟體，一次買斷 | Professional 版可編輯、播放，匯出 PDF、MIDI、MusicXML（[版本比較](https://lunaverus.com/compareEditions)）。 |
| [LoveMyScore](https://www.lovemyscore.pro/convert/audio-to-piano-sheet-music) | 網站 | 頁面說明聲部密集的鋼琴較難轉。輸出 MIDI、MusicXML。 |
| ScoreCloud | 軟體 | 偏重記譜（[比較文章](https://www.itechguides.com/compare/scorecloud-vs-piano2notes/)）。 |

## 3. 把歌曲改編成鋼琴版

產生新的鋼琴編曲，不是抓出原曲的鋼琴部分。

- [Songscription 鋼琴改編](https://www.songscription.ai/piano-cover-creator)：可選難度，也有鋼琴加人聲、主旋律加和弦譜。
- Piano2Notes 的 Arrangement 模式。
- [Musigana](https://www.musigana.com/blog/best-ai-song-to-piano-converters)：顯示落下的音符和 3D 手部示範。
- [Pop2Piano](https://arxiv.org/abs/2211.00895)：開源研究模型，直接從流行歌產生鋼琴演奏 MIDI。
- [Keys](https://apps.apple.com/app/id6769897403)：iOS App，只查到名稱。

## 4. 音訊轉 MIDI

供編曲軟體使用，不以樂譜為主（[比較文章](https://www.audiocipher.com/post/audio-to-midi)）。

- [Spotify Basic Pitch](https://basicpitch.spotify.com/)：免費開源，在瀏覽器處理，不上傳音訊。
- NeuralNote：把 Basic Pitch 包成編曲軟體外掛。
- RipX DAW：本機軟體，一次買斷。
- Melodyne：分析結果可先修正再匯出 MIDI。
- Samplab：有文章指出 2026-09-17 停止服務，未經官網確認。

## 5. 只分離鋼琴音軌

輸出音訊，不產生音符。

- [Moises](https://apps.apple.com/app/id1515796612)：另有和弦偵測、變速與移調，沒有樂譜輸出。
- [LALAL.AI](https://www.lalal.ai/guides/how-to-remove-piano)
- [Mubert](https://mubert.com/render/tools/isolate-piano)
- [MVSEP](https://mvsep.com/tools)
- [fish.audio](https://fish.audio/audio-separation/piano)
- [Notevibes](https://notevibes.com/piano-extractor)
