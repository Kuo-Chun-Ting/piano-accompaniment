# 模型與材質清單

[設計總覽](README.md) · [實機驗收](acceptance.md#實機驗收)

每件物件按[檢查範圍](quality.md#檢查範圍)驗收，模型統計只用於核對檔案。

## 琴房

[Chamber.blend](../../tools/chamber/Chamber.blend) 以公尺建模。瀏覽器讀取 [furniture.glb](../../assets/chamber/furniture.glb)，共 507 個節點、453 個網格、59 種材質。模型包含 88 個能獨立轉動的琴鍵。驗收時以 Blender 5.3.1 重開原檔，核對網格、活動部件和琴鍵範圍 A0 至 C8。

| 物件 | Blender 原件 | 瀏覽器處理 |
|---|---|---|
| 三角鋼琴 | [琴身](../../tools/chamber/instrument.py)與[五金](../../tools/chamber/make.py)。外框、響板、弦列、制音器、鉸鏈、琴蓋、支桿、琴鍵、琴腳、腳輪與踏板 | 鍵位、光雨、收納、開合時序和琴漆反射 |
| 琴架與書槽 | 譜架、書封、紙頁、書帶、鉛筆與兩側托板 | 依曲目更新封面、五線譜、音頭、速度和翻頁位置 |
| 節拍器與閱讀燈 | 擺錘、配重、上鍊把手、燈柱、燈罩、燈鏈與旋鈕 | 刻度、拍點、配重位置、照度和反光 |
| 書牆與地面 | [公寓](../../tools/chamber/apartment.py)的層板、書脊、護牆、地板、地毯邊緣與流蘇 | 地毯圖樣、採光和近距離移動範圍 |
| 窗邊 | 窗框、窗扇、窗簾摺線與縫邊、陶盆、葉片、搖椅及披巾 | 開窗幅度、風量、布料位移、碰觸後的葉片和椅背回彈 |
| 窗外 | 屋頂、老虎窗和分層樹冠 | 天空明暗、降雨、日照角度和氣象資料 |

[材質腳本](../../tools/chamber/materials.py)產生織紋與木紋。Blender 處理物件形狀、材質和轉軸。Three.js 依目前拍位、手勢與天氣更新場景。原檔裡的譜紙留白，網站依實際樂譜繪製內容。

## 樂譜架與工作區

原檔位於 [tools/roll](../../tools/roll/)，網站資產位於 [assets/roll/model](../../assets/roll/model/)。

| 物件 | Blender 原檔 | 網站呈現 |
|---|---|---|
| 長布與捲軸 | `Cloth.blend`、`Rods.blend` | 立體捲軸、紙捲兩側金屬端蓋、布面頂點與動態資料。布捲展開後保留可選取的輸入欄、影片和選段工具 |
| 布料與紙張 | `Linen.blend`、`Paper.blend` | 纖維與凹凸貼圖。紙捲孔位依音符長度和音高排列 |
| 投影機與備援畫面 | `Projector.blend`、`Still.blend` | 固定視角的投影機和無 WebGL 時使用的布幕圖層 |
| 書櫃與譜冊 | `Shelf.blend` | 木板、書封與書帶圖層。書名、日期、搜尋結果和擺放位置由介面更新 |
| 紙捲讀取條與琴鍵 | `Reader.blend`、`Keys.blend` | 日照和燈光兩套固定視角圖層。每個鍵依琴譜或試彈切換按壓狀態 |
| 布邊與控制件 | `Trim.blend` | 包邊、摺線、扣眼、選段木夾、播放針、練習織帶、來源卡片與按鈕圖層。操作範圍以觸控尺寸計算 |

## 游標與書封

- [手勢模型](../../tools/chamber/hands/Cantabile-Signature.blend)包含指向、張手和握住。造型與按壓動作由同目錄的 `signature.py` 產生。網站使用[透明圖層](../../assets/chamber/hands/)。
- [書封底圖](../../assets/folio/prints.jpg)沿用琴房初版的三聯圖，由 `print.ts` 加上曲名。原始來源與公開使用授權尚未確認，對外發布前須核實或替換。

## 資料來源

- 城市邊界採用 [g0v 臺灣行政區資料](https://github.com/g0v/twgeojson)與 [Natural Earth 行政區資料](https://github.com/nvkelso/natural-earth-vector)。[邊界轉換腳本](../../tools/chamber/boundaries.py)只收錄部分行政區，無法辨認城市時顯示「目前位置」。
- 手動搜尋使用 [Open-Meteo 地名查詢](https://open-meteo.com/en/docs/geocoding-api)。[天氣查詢](https://open-meteo.com/en/docs)使用取至小數一位的座標。服務無回應且快取過期時，依時間模擬並標示來源。
- 試彈與演奏共用[鋼琴取樣](../../shared/audio/pianoSamples.ts)。琴房先準備 15 個音。試彈時優先使用原音高的取樣，尚未載入時就近移調，最多三個半音。播放整曲仍載入原有取樣庫。
