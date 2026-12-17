[English](README.md) | [繁體中文](README.zh-TW.md)

<img src="docs/images/redpen-logo.png" width="96" alt="redpen 紅筆 logo">

# redpen

**直接在截圖上改 UI，讓 coding agent 一看就懂你要什麼。**

打字說「把按鈕往上移一點，逾期的改紅色」，agent 只能猜：哪個按鈕？移到哪？哪個「逾期」？
用 redpen，在 VS Code 貼上截圖就能直接畫出修改：複製區塊、移到新位置、遮住原本的地方、用箭頭指出來，再寫一句說明。最後兩下就能交給 agent。

免費、離線、本機執行，不需帳號、API key 或任何設定。

## 為什麼用 redpen

### 1. 直接在圖片上說明，你跟 AI 都一眼看懂

把畫面上的區塊複製起來拖到該去的位置，遮掉原本的地方，再加上箭頭和註解。想要的樣子直接畫在圖上，不用再想怎麼用文字形容。

![複製區塊、移動、遮住原位置、畫箭頭，再加上註解](docs/images/redpen-move.gif)

### 2. 一次改好多處，並把位置資訊交給 AI

所有修改一次標完，每個標記都會變成一則有編號、附畫面座標的需求。你跟 agent 不用再對齊「header」或「狀態標籤」指的到底是哪裡。

![標註卡片、框出整欄，並直接在畫面上寫新文字](docs/images/redpen-multi.gif)

### 3. 一鍵匯出、一鍵複製 prompt，比對交給 AI

按 **Export** 會把單一 SVG 存到你的專案資料夾。檔案裡有原圖、修改後的樣子，以及每則附座標的編號需求，agent 可以自己比對三者。按 **Copy handoff prompt** 會複製一段已附上檔案路徑的交接指示，貼到 Claude Code、Codex、Cursor 或任何能讀檔的 agent 即可。

![匯出 SVG 到專案資料夾、複製交接 prompt，再貼給 agent](docs/images/redpen-handoff.gif)

agent 收到的內容：帶編號標記的修改後畫面，以及每則需求和它的位置。

![匯出的 SVG：帶編號標記的修改畫面與附座標的需求清單](docs/images/redpen-export.png)

## 用文字 vs. 用 redpen：實際比較

我們請同一個 coding agent（Claude Code 搭配 Claude Sonnet）修改同一個頁面兩次。下方兩個結果都是實際產出，各跑一次，未經修改。

- **純文字：** *"In src/index.html: put the new project button up top, make overdue stand out in red, change the status labels to dots, and show when it was last updated near the title."*（把新增專案按鈕放到上面、逾期用紅色凸顯、狀態標籤改成圓點、在標題旁顯示最後更新時間）
- **redpen：** 上面那張標註圖，搭配 redpen 預設的交接 prompt。

![原圖、redpen 標註、純文字需求的結果、redpen SVG 的結果](docs/images/redpen-compare.png)

只有文字時，agent 只能猜：按鈕放到搜尋框後面、狀態標籤只剩沒有文字的圓點、把沒人要求的整列表格標成紅底，還自己寫了「2 hours ago」。用標註圖時，按鈕放在畫的位置、圓點旁保留文字，文案也完全照寫。不過它也照抄了文字標記的 22 px 字級，畫文字時記得留意大小。

## 快速開始

1. 從 [VS Code Marketplace 安裝 redpen](https://marketplace.visualstudio.com/items?itemName=yunn030123.redpen-ui-markup)。
2. 按 **Shift+Command+P**（macOS）或 **Ctrl+Shift+P**（Windows/Linux），輸入 `redpen`，選擇 **redpen: Open Canvas**。也可以在檔案總管對圖片按右鍵開啟。
3. 貼上或拖入截圖，開始標出修改；每個標記都能寫上文字需求。
4. 按 **Export** 儲存 SVG（存檔視窗預設在專案資料夾）。
5. 按通知裡的 **Copy handoff prompt**，貼給 agent。若 agent 無法讀取本機檔案，請一併附上 SVG。

## 工具

| 工具 | 快捷鍵 | 用途 |
|---|---|---|
| **Select / Pan** | V / H | 移動、縮放、多選物件，或平移畫布。 |
| **Annotate** | N | 框出區域，寫下這裡要改什麼。 |
| **Cover** | M | 遮住要拿掉的東西，填色會自動取周圍顏色。 |
| **Copy region** | C | 複製截圖的一部分，拖到新位置。 |
| **Arrow** | A | 指出東西要移去哪裡，或註解指的是什麼。 |
| **Text** | T | 直接在畫面上寫新文案。 |
| **Icon** | I | 放入 82 個離線 Lucide 圖示之一，或自己手繪。 |
| **Outline** | R | 框出強調某個區域或整欄。 |
| **Components & motions** | | 加上元件類型，或 18 種動效規格之一，附互動預覽與 agent 可讀的說明。 |
| **New image** | | 新增可移動、帶有自己需求的圖片，可縮放、旋轉、鏡像。 |

| 快捷鍵 | 操作 |
|---|---|
| **Space+拖曳 / ⌘ 或 Ctrl+滾輪 / 0** | 平移／縮放／符合視窗 |
| **⌘ 或 Ctrl+Z / ⌘ 或 Ctrl+Shift+Z** | 復原／重做 |
| **Enter / Shift+Enter** | 完成輸入／換行；中文組字確認不會提前結束輸入。 |
| **Delete / Backspace** | 刪除選取物件。 |

## 其他功能

- **一張畫布放多張截圖。** 繼續貼上或拖入截圖會自動向右排列，註解可以跨圖。在 Select 模式雙擊底圖可替換或刪除，註解會保留。
- **需求裡附參考圖。** 直接把圖片貼進需求，或按需求的圖片按鈕。每則最多 8 張，以 `[img1]`、`[img2]` 等標記對應。
- **隨時接著改。** 畫布自動存在本機，跨工作區共用；匯入之前匯出的 SVG 也能繼續編輯。
- **工具列照你的習慣排。** 拖曳按鈕（或用 Alt+方向鍵）調整順序，也可收合繪圖工具，redpen 會記住設定。
- **對 Git 友善。** 匯出到 Git 專案時，redpen 會詢問是否把 SVG 加入 `.gitignore`。
- **自訂交接 prompt。** 在 Settings 修改 prompt，`{svgPath}` 會換成匯出檔案的路徑。

## VS Code 指令

按 **⇧⌘P / Ctrl+Shift+P** 開啟指令面板，搜尋 `redpen`。

| 指令 | 用途 |
|---|---|
| **redpen: Open Canvas** | 開啟新畫布；也可在檔案總管對圖片按右鍵使用。 |
| **redpen: Open Recent Canvas** | 列出所有本機稿件，依最後儲存時間排序；按清單旁的預覽按鈕查看底圖。 |
| **redpen: Delete Saved Canvases** | 關閉畫布分頁後，勾選並確認永久刪除稿件；已匯出的 SVG 不受影響。 |
| **redpen: Show Getting Started** | 在 VS Code 開啟本說明。 |

## 最新更新 — 0.2.15

- Recent Canvas 統一列出全域與舊工作區的稿件，依最後儲存時間排序；新畫布改用全域儲存，不受是否開啟資料夾影響。
- 可從清單預覽第一張底圖，不改變稿件儲存時間；舊稿保留原路徑與自動儲存支援，圖片清理依各儲存目錄分開處理。

## License

[MIT](LICENSE) · [第三方授權](THIRD_PARTY_NOTICES.md)
