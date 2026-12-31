# 先鋒戰棋系統 (Spearhead Skirmish Wargame System)
**專為 Foundry VTT Version 14 打造的奇幻微縮模型戰棋規則系統 (`aos-spearhead`)**

> **版權與合規聲明 (Disclaimer)**  
> 本公開儲存庫僅提供通用的桌面微縮模型戰棋規則運算、幾何底盤測距、骰子結算與戰局階段 UI 框架（MIT 授權），**不包含任何第三方廠商的官方單位數值、背景故事、商標或卡牌規則原文**。玩家可自行建立單位卷軸，或透過本系統的 `DataPackManager` 載入個人自用的 `.json` 資料包與私有擴充模組。

---

## 一、安裝方式 (Foundry VTT v14)

### 方法 A：使用 Manifest URL 一鍵安裝（推薦）
於 Foundry VTT v14 後台 **Game Systems (遊戲系統) ➔ Install System**，在最下方 **Manifest URL** 貼上：
```text
https://raw.githubusercontent.com/sano8762-ship-it/aos-spearhead/main/system.json
```
點擊 **Install** 即可完成安裝，未來有新版亦可於後台一鍵 Check for Updates！

### 方法 B：手動解壓安裝
下載 Release 中的 `aos-spearhead.zip`，解壓縮至 Foundry VTT 的 `Data/systems/aos-spearhead/` 資料夾下即可。

---

## 二、核心功能一覽

1. **單位卷軸角色卡 (ApplicationV2 `ActorSheetV2`)**
   - 五大核心圓盤屬性：`移動 Move"`、`生命 Health`、`豁免 Save+`、`控制 Control`、`守護 Ward+`。
   - 支援存活模型數與總生命池自動折算（扣血自動換算陣亡模型數與總控制分，`Shift + 治療` 可復活模型）。
   - 支援 `將領 General`、`增援單位 Reinforcements`（每場限一次一鍵滿編回場）、`編隊技能`、`將領強化` 與 JSON 單張卷軸匯入/匯出。

2. **全自動攻擊擲骰與聊天室互動豁免 / 守護結算**
   - 支援 `Crit (Mortal)`、`Crit (Auto-wound)`、`Crit (2 Hits)`、`Charge (+1 Damage)`、`Anti-X (+1 Rend)`、`Companion`、`Shoot in Combat` 等通用武器機制，以及命中/造傷淨修正 `±1` 上限。
   - 攻擊方擲完命中與造傷後，防守方可直接於聊天卡勾選防禦加成並一鍵擲豁免 (Save) ➔ 擲守護 (Ward) ➔ 自動扣血與結算傷亡。

3. **微縮模型底盤英吋換算、拖曳移動力上限鎖定、極限虛影與 30"×22.4" 戰場生成器**
   - 內建 `25mm` ~ `160mm` 圓形與 `60×35mm` ~ `170×105mm` 橢圓底盤規格，自動以 `1" = 25.4mm` 換算精準 Token 尺寸。
   - **拖拉移動力上限鎖定與極限距離虛影 (`TokenMoveLimiter`)**：畫布拖拉單位單次不可超過該單位的 `Move` 移動力（執行奔跑 `+D6"`、衝鋒 `2D6"` 或近戰推進 `3"` 時自動切換對應距離上限），並在拖曳方向的極限距離處即時渲染半透明單位與底座虛影提示；按住 `Alt` 鍵拖拉或點擊左側工具列 `👣` 開關即可暫時自由擺放部署。
   - 自動在畫布繪製實體底盤邊框、**0.5" 凝聚力光環**、**3" 近戰範圍光環** 與 **40mm 目標點 + 3" 爭奪光環**。
   - 內建 **圓形與旋轉橢圓底盤邊緣對邊緣 (Base-to-Base) 英吋測距工具** 與 **30"×22.4" 無網格雙面戰場一鍵生成器**。

4. **戰局階段、計分與雙用途戰術手牌追蹤面板 (`BattleTrackerApp`)**
   - 支援 4 戰鬥輪次、先攻擲骰、劣勢方 (Underdog) 自動判定、7 大階段切換、場上 5 個目標點控制權與主要計分（最多 +3 VP）自動結算，以及轉折卡與雙方 12 張雙用途戰術/指揮手牌管理。

5. **分桌對戰系統與聊天室分頁 (`TableManager` & `TabbedChatManager`)**
   - **多桌同時開戰**：支援在同一 Foundry VTT 世界建立多張獨立對戰桌次與專屬 30"×22.4" 戰場場景，各桌擁有獨立的 `BattleTrackerApp` 輪次、分數與手牌狀態。
   - **擲骰與技能訊息嚴格隔離**：每張桌次地圖的擲骰、骰子音效、浮動通知、攻防卡片與技能公告完全獨立不互通，絕不干擾其他桌次。
   - **內建聊天室分頁列**：於右側聊天欄直接提供 `🎲 本桌戰報`、`💬 跨桌聊天`（全桌互通純文字大廳）、`📋 綜合` 與 GM 專用 `👁️ 全桌` 分頁（含未讀訊息紅點與 `/g`、`/t` 快速切換頻道指令）。

6. **資料包與私有擴充模組 API (`DataPackManager`)**
   - 點擊左側工具列「📦 資料包與軍團匯入管理器」可直接載入本機 `.json` 合集包（支援依對戰桌次自動加上 `[第 X 桌]` 資料夾前綴）。
   - 私有擴充模組可透過 Hook 自動註冊軍團與牌組：
     ```js
     Hooks.once("aosSpearheadReady", (api) => {
       api.registerDataPack(MY_PRIVATE_PACK);
     });
     ```
