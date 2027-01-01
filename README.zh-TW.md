<div align="center">

# 戰雙劇情閱讀器

把《戰雙帕彌什》的劇情搬到網頁上。能當小說讀，能看帶配音的演出，也能戴上耳機聽。

**[線上閱讀](https://pgr.050818.xyz/)** · **[在自己電腦上跑](#跑起來)** · **[參與開發](CONTRIBUTING.md)**

[简体中文](README.md) · 繁體中文 · [English](README.en.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

<img src="docs/readme/home.webp" alt="拖動底部的滑桿，從序章一路翻到最後" width="100%">

</div>

> 玩家自己做的非官方專案，和庫洛遊戲沒有關係。**儲存庫裡沒有遊戲素材包**，這一頁的示範畫面只用來說明功能，權利屬於原權利人。沒有素材時，網站會自動改用一章自己寫的範例劇情，照樣能跑起來改程式。

## 能做什麼

### 沉浸式：像在遊戲裡看劇情

立繪、鏡頭、配音一起演。點「自動播放」就能一直看下去，最快 3 倍。

<img src="docs/readme/theater.webp" alt="沉浸式自動播放，人物說話，場景跟著切換" width="100%">

### 視覺特效全部還原

光、火、碎片、轉場，都照遊戲裡的樣子在網頁上即時播放，不是錄好的影片。

<img src="docs/readme/effects.webp" alt="一整面劇情畫面往上捲，每一格都在播放遊戲裡的特效" width="100%">

### 小說：一口氣讀完一章

字級、紙色、夜間都能調，隨時切到沉浸式，接著剛才那一句。

<img src="docs/readme/novel.webp" alt="往下讀小說，換成夜間，再切到沉浸式" width="100%">

### 聽書：唸到哪，亮到哪

可以調語速，也可以定時停。

<img src="docs/readme/listen.webp" alt="聽小說時，正在唸的那一句變大變亮" width="100%">

### 搜尋：人物、章節、地點、台詞一起找

還沒讀到的內容會先蓋住，不怕被劇透。

<img src="docs/readme/find.webp" alt="搜尋露西亞，結果換成畫面顯示" width="100%">

### 人物：從一個人讀起

每個人出場的章節排成一條線，角色劇情也在這裡。

<img src="docs/readme/who.webp" alt="翻角色列表，開啟麗芙的頁面" width="100%">

### 關卡地圖：沿著原來的路線走

可以拖著看整張地圖，也可以換成列表，每一節都有簡介。

<img src="docs/readme/map.webp" alt="拖動第 7 章的關卡地圖，再開啟小節列表" width="100%">

### 支援所有語言

- **簡中、繁中、日文、韓文、英文**：介面和劇情都能換，劇情用遊戲官方譯文，還能兩種語言上下對照。
- **其他語言**：用瀏覽器內建的翻譯。內文是真正的文字，不是圖片，所以能直接翻。「語言」裡的「更多」寫著怎麼開啟。
- **配音**：中文、日文、英文原聲，可以和文字分開選。

<img src="docs/readme/lang.webp" alt="在閱讀選項裡把小說換成日文" width="100%">

### 手機上也一樣

可以加到主畫面，像應用程式一樣開啟。

<p align="center">
<img src="docs/readme/phome.webp" alt="手機上的目錄" width="32%">
<img src="docs/readme/pnovel.webp" alt="手機上讀小說" width="32%">
<img src="docs/readme/pstage.webp" alt="手機上看沉浸式" width="32%">
</p>

還有書籤、閱讀進度、世界年表、劇情回顧和單句重聽。

## 技術細節

- **劇情演出**：讀遊戲原來的動作記錄，按選項的分支往下走。台詞、鏡頭、立繪和聲音跟著同一個時鐘，能暫停、跳句、變速。
- **視覺特效**：匯出粒子和著色器的參數，用 WebGL 在瀏覽器裡算出來。閒置的貼圖會及時釋放，替手機省記憶體。
- **動態立繪**：用 Spine 播放，有眨眼和表情，嘴型跟著配音動。同畫面的人共用一塊畫布。
- **3D 目錄**：three.js，帶泛光、霧和天氣。裝置跟不上時自動降低清晰度，不減功能。
- **聲音**：人聲、音樂、背景聲音分開調。可以讓人聲依站位偏左右。
- **多語言**：原始碼裡直接寫中文，建置時自動換成查譯表。介面的 2600 多條文字，四種譯文都齊。
- **載入**：檔名帶內容雜湊，沒變的不重新下載。文字用 Brotli 壓縮，影片和聲音依需要分段下載。程式和看過的圖片會存在裝置上，再開啟更快。
- **介面**：React 19、TypeScript、Base UI。目錄和演出用不帶框架的腳本，避免每一幀都經過 React。
- **用戶端**：同一份網頁，Windows 用 Electron，Android 用系統內建的 WebView。
- **檢查**：每次提交自動查型別、介面規矩，以及有沒有混進素材和金鑰。另有一組瀏覽器測試，查手機排版、漏譯和劇情分支。

```text
遊戲素材 ─ 核對版本 ─┐
                    ├─ 組裝 ─ 網站 ─ 瀏覽器
本儲存庫的程式 ──────┘
```

沒有素材時，左上角那份換成內建的範例章，走的是同一套程式。

## 跑起來

要 Node.js 24 以上，不用素材。

```shell
git clone https://github.com/madoka-chann/pgr-story-reader
cd pgr-story-reader
npm ci
npm run dev
```

開啟 http://127.0.0.1:8788/ ，目錄會停在「示例章：雾港来信」。改了原始碼，服務會自動重啟，重新整理頁面就能看到。連接埠被占用時用 `npm run dev -- --port 8800`。

要提交程式的，再執行一次 `git config core.hooksPath .githooks`，提交時會自動檢查。

## 沒有素材時能做什麼

| 能用 | 用不了 |
| --- | --- |
| 目錄、沉浸式、小說、選項、聽書、搜尋、書籤、進度、設定、換介面語言 | 正式劇情、關卡地圖的原畫、3D 中央模型、戰鬥影片、特效、Spine 動畫 |

- 缺圖片時畫一張占位圖，缺聲音時跳過，文字照常能讀。
- 目錄裡會列出正式章節的名字，沒有素材的寫「本庫未收錄」，點了不會進。
- 想試自己的劇情，改 [sample/story.cjs](sample/story.cjs)，格式寫在檔案開頭。

## 接入自己的素材

素材放在 Git 以外的 `private/`，或者放在別處，把 `.env.example` 複製成 `.env`，寫上位置。素材包的格式、怎麼和 `assets.lock.json` 對上，見 [docs/资源与接入.md](docs/资源与接入.md)（簡體中文）。

- 沒寫位置、`private/` 裡也沒有：用範例章。
- 寫了位置卻找不到，或者和 `assets.lock.json` 對不上：報錯停下，不會悄悄換成範例章。
- 有素材時也想看範例章：`npm run dev:sample`。

請自己確認有權使用接入的素材。不要把素材提交進來，提交檢查會攔下圖片、影音和模型檔案。

## 檢查

```powershell
npm run check
```

這些不用素材，提交和開 PR 前跑，GitHub 上也會跑。其中 `npm run check:leaks` 查有沒有混進素材、金鑰、信箱和本機路徑；電腦上有正式素材時，還會比對有沒有照抄劇情台詞。

```powershell
npm run check:assets
```

這些要正式素材，沒有就會停下說明原因。其餘 `test:*` 是瀏覽器測試，要正式素材、Edge 和 Playwright（`npm install --no-save playwright`）。沒有素材的貢獻者不用跑，開 PR 時寫明沒跑就行。參與方法見 [CONTRIBUTING.md](CONTRIBUTING.md)（簡體中文）。

## 程式在哪

| 位置 | 內容 |
| --- | --- |
| `src/components/reader` | 小說和沉浸式的閱讀介面（React） |
| `engine/runtime` | 目錄、地圖、舞台演出。全站的顏色、圓角和動畫在 `site-design.css` |
| `engine/shell` | 網站外殼：劇情資料、書架、搜尋和最底層的舞台。`ui.js`、`ui.css` 由 `engine/shell/ui` 建置，用 `pnpm install`、`pnpm build` |
| `engine/i18n` | 介面譯文 |
| `sample` | 範例章 |
| `scripts` | 建置、本機服務、檢查 |
| `clients` | Windows 和 Android 用戶端，打包要正式素材 |

介面規矩在 [DESIGN.md](DESIGN.md)，產品約定在 [docs/product-rules.md](docs/product-rules.md)，更新素材和發布看[開發手冊](docs/开发手册.md)。這些都是簡體中文。

## 一起來做

想改一處、補一句譯文或者回報問題，先看[參與指南](CONTRIBUTING.md)（簡體中文）。

## 貢獻者

<a href="https://github.com/madoka-chann/pgr-story-reader/graphs/contributors"><img src="https://contrib.rocks/image?repo=madoka-chann/pgr-story-reader" alt="貢獻者頭像"></a>

## 授權

本專案自己寫的程式和範例內容用 [MIT](LICENSE)。授權不包括《戰雙帕彌什》的劇情、名稱、美術、音樂、配音、影片和商標，這些屬於各自的權利人，詳見 [NOTICE](NOTICE)。第三方元件見 [THIRD-PARTY.md](THIRD-PARTY.md)。
