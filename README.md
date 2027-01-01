# 先鋒戰棋系統 (Spearhead Skirmish Wargame System)
**專為 Foundry VTT Version 14 打造的奇幻微縮模型戰棋規則系統 (`aos-spearhead`，當前版本 `v1.9.10`)**

> **版權與合規聲明 (Disclaimer)**  
> 本公開儲存庫僅提供通用的桌面微縮模型戰棋規則運算、幾何底盤測距、骰子結算與戰局階段 UI 框架（MIT 授權），**不包含任何第三方廠商的官方單位數值、背景故事、商標或卡牌規則原文**。玩家可自行建立單位卷軸，或透過本系統的 `DataPackManager` 載入個人自用的 `.json` 資料包與私有擴充模組。

> **模式範圍**：本系統**僅保留先鋒模式（Spearhead）**（4 輪、無指令點數 CP、距中線單邊 6"／總寬 12" 中立緩衝部署、轉折卡與雙用途戰術／指揮卡）。

---

## 一、安裝方式 (Foundry VTT v14)

### 方法 A：使用 Manifest URL 一鍵安裝（推薦）
於 Foundry VTT v14 後台 **Game Systems (遊戲系統) ➔ Install System**，在最下方 **Manifest URL** 貼上：
```text
https://raw.githubusercontent.com/sano8762-ship-it/aos-spearhead/main/system.json
```
點擊 **Install** 即可完成安裝，未來有新版亦可於後台一鍵 Check for Updates！

### 方法 B：手動解壓安裝
下載 Release 的原始碼壓縮檔（或 `v1.9.10.zip`），解壓縮至 Foundry VTT 的 `Data/systems/aos-spearhead/` 資料夾下即可。

---

## 二、核心功能一覽

1. **單位卷軸角色卡 (ApplicationV2 `ActorSheetV2`，`860×820`)**
   - 五大核心圓盤屬性：`移動 Move"`、`生命 Health`、`豁免 Save+`、`控制 Control`、`守護 Ward+`，搭配**即時變色生命條**（綠／橘／紅）。
   - **點擊單位圖片看大圖 (`v1.9.3`)**：點擊單位／目標點／地形頭像直接開啟高解析度大圖預覽（支援共享給玩家）；可編輯時右上角相機圖示可更換圖片。
   - 支援存活模型數與總生命池自動折算（扣血自動換算陣亡模型數與總控制分，`Shift + 治療` 可復活模型）。
   - 支援 `將領`、`增援單位`（每場限一次一鍵滿編回場）、`編隊技能`、`將領強化` 與 JSON 單張卷軸匯入/匯出。
   - **關鍵字中文化與反藍懸停說明 (`v1.7.0` / `v1.9.0`–`v1.9.2`)**：42 項常見關鍵字繁體中文化，並於單位卡、戰局面板、聊天卡與規則日誌將關鍵字反藍，滑鼠移上即顯示浮動說明（含 `Obscuring`、`Cover`、`Unstable` 地形規則與繁中術語別名）。

2. **全自動攻擊擲骰與聊天室互動豁免 / 守護結算**
   - 支援 `Crit (Mortal)`、`Crit (Auto-wound)`、`Crit (2 Hits)`、`Charge (+1 Damage)`、`Anti-X (+1 Rend)`、`Companion`、`Shoot in Combat` 等通用武器機制，以及命中/造傷淨修正 `±1` 上限。
   - 攻擊方擲完命中與造傷後，防守方可直接於聊天卡勾選防禦加成並一鍵擲豁免 (Save) ➔ 擲守護 (Ward) ➔ 自動扣血與結算傷亡。

3. **底盤英吋換算、移動力限制、多模型一次拖放與 30"×22.4" 戰場**
   - 內建圓形與橢圓底盤規格，`1" = 25.4mm` 換算精準 Token 尺寸，支援 **0.5" 凝聚力**、**3" 近戰** 與 **40mm 目標點 + 3" 爭奪光環**。
   - **拖拉移動力上限與極限距離虛影 (`TokenMoveLimiter`)**：單次拖拉不可超過單位移動力（超距處顯示半透明虛影），並錨定於起點可隨時自由拉回；按住 `Alt` 或切換工具列開關可自由擺放。
   - **多模型一次拖放排陣 (`SquadDropManager`, `v1.8.0`)**：拖放多模型單位時可選擇數量（1 隻／半編／存活／滿編）與 3 種陣型（雙排、一字線、聚簇），自動編號並選取。
   - **4 款原創 `30"×22.4"` WebP 戰場底板與地形貼圖 (`v1.3.2` / `v1.5.0` / `v1.6.1`)**：支援 HUD 即時切換，並同步更新 FVTT v14 `scene.levels` 避免地板空白。
   - **部署區覆蓋層 (`DeploymentOverlay`, `v1.6.1`–`v1.6.2`)**：支援 `對邊` / `斜邊` 部署顯示與 `6" 中立緩衝帶（不可部署）` 標示，可從 HUD `部署區` 按鈕開關。

4. **常駐輪次 HUD、戰前比先後攻與戰局追蹤面板 (`BattleTrackerApp`)**
   - 頂部常駐 4 輪／7 大階段導覽列與每輪開始一鍵擲骰抽牌 (`v1.4.0`)。
   - 支援 **戰前 1D6 vs 1D6 比先後攻**、後攻方選擇界域／底板／部署方向（含非 GM 同步 `switchSceneBoard`, `v1.7.0`）。
   - 面板放大至 `880×840` (`v1.6.2`)，修復轉折卡與戰術卡文字裁切。

5. **分桌對戰系統與聊天室分頁 (`TableManager` & `TabbedChatManager`)**
   - 多桌獨立場景、狀態與擲骰／技能訊息隔離，跨桌純文字聊天互通。
   - 支援 **桌次名稱自訂** 與 GM **整桌歸零** (`v1.6.0`)。
   - `v1.8.1` 以 capture-phase 事件委派與 `pointer-events` 修正聊天分頁列按鈕與下拉選單點擊問題。

6. **資料包與私有擴充模組 API (`DataPackManager`)**
   - 點擊左側工具列「📦 資料包與軍團匯入管理器」可直接載入本機 `.json` 合集包（缺外部圖檔時安全降級不破圖）。
   - 私有擴充模組可透過 Hook 自動註冊：
     ```js
     Hooks.once("aosSpearheadReady", (api) => {
       api.registerDataPack(MY_PRIVATE_PACK);
     });
     ```

---

## 三、文件與履歷
- 版本更新紀錄：[CHANGELOG.md](CHANGELOG.md)
- 跨模型／開發者交接文件：[HANDOFF.md](HANDOFF.md)

---

## 四、可選第三方模組連動 (Optional Modules)
本系統可完全獨立運作，若您在 Foundry VTT v14 中額外安裝並啟用以下模組（透過 `module/utils/integrations.mjs` 自動偵測）：
- **Polyhedron - 3D Dice (`polyhedron-3d-dice`)**：
  - 所有攻擊、造傷、豁免、守護、致命傷與開輪擲骰皆已內建 `rolls` 陣列，啟用後會自動播放 3D 物理擲骰動畫（若同時裝有 Dice So Nice，請依 Polyhedron 提示停用 Dice So Nice）。
  - 互動式 **先攻拼點提示卡 (`v1.9.6`+)** 已直接串接 `Polyhedron.showRoll(roll)`，雙方玩家點擊 **`擲 1D6`** 時會同步在全體畫面擲出 3D 骰子且不產生多餘聊天訊息。
  - 亦可在各單位角色卡標題列 `⋮ → Dice Theme` 為不同軍團／英雄設定專屬 3D 骰子外觀。
- **Progress Tracker (`progress-tracker`)**：
  - 該模組未公開建立進度條的 JS API，建議於對戰場景點擊 **Edit Progress Trackers** 手動建立（如「輪次進度 1–4」、「陣營特殊資源計數」或「雙方 VP 競速條」），再點選右側 **Eye（眼睛）** 圖示綁定至該桌次場景即可供雙方切換顯示。
