# AoS Spearhead FVTT v14 專案交接說明 (HANDOFF)

> 最後更新：2027-01-02（台灣時間）
> 目標平台：**Foundry VTT v14**（Verified `14.371`）

---

## 1. 倉庫總覽與目前版本

| 倉庫 | 本機路徑 | GitHub 位置 | 可見性 | 目前版本 | 最新 Commit | 說明 |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **`aos-spearhead`** | `/home/antigravity/aos-spearhead` | `https://github.com/sano8762-ship-it/aos-spearhead` | Public (MIT) | **`v2.1.0`** | 見標籤 `v2.1.0` | FVTT v14 先鋒戰棋系統本體（**不含任何 GW 版權美術或官方單位數據**） |
| **`aos-spearhead-pack`** | `/home/antigravity/aos-spearhead-pack` | `https://github.com/sano8762-ship-it/aos-spearhead-pack` | **Private（必須維持私有）** | **`v3.2.3`** | `b1f704e` | 依 49 份官方 PDF 重建的 53 支先鋒軍資料包（繁體中文、211 單位、341 武器、641 技能卡、211/211 圖片齊全） |

- **GitHub Releases（系統本體）**：`https://github.com/sano8762-ship-it/aos-spearhead/releases/tag/v2.0.17`
- **私人包更新方式**：使用者本機透過 `update-pack.bat`（`git pull`）更新。
- **官方 PDF 來源資料夾**：Google Drive `先鋒`（Folder ID：`1B_t-kPXvQZmdRHMWRTVhBVBzsEsUcQwc`，共 49 份官方 PDF）。
- **目前兩個倉庫工作樹皆為乾淨（clean）**，無未提交修改。

---

## 2. 不可違反的核心規範

1. **僅限先鋒模式（Spearhead-Only Mode）**：
   - 嚴禁混入大桌 AoS 規則（不可有 CP、All-out Attack/Defence、40mm+3" 目標點等）。
   - 目標點為 **印刷 6" 直徑圓盤（`152.4mm`）**，模型須位於圓盤上才能爭奪，無外擴 3" 光環。
2. **禁止捏造數據與規則**：
   - 所有單位數值、技能、底盤尺寸、譯名須以官方 Google Drive PDF、GW Battle Profiles / 盒裝內容與 `戰鎚世界`（`info-gamesrustw.com.tw`）台灣官方譯名為準。
3. **版權與隱私隔離**：
   - **`aos-spearhead-pack` 永遠保持 Private**，絕不可改為 Public 或把官方文本/圖片混進 `aos-spearhead`。
4. **發布流程注意事項**：
   - `aos-spearhead` 每次進版須同步更新 [system.json](file:///home/antigravity/aos-spearhead/system.json) 的 `version` 與 `download` URL（指向 `vX.Y.Z.zip`）。
   - 建議分開執行 `git` 與 `gh` 指令；建立 Release 時使用 `gh release create vX.Y.Z --notes-file - << 'EOF' ... EOF`。

---

## 3. `aos-spearhead` 架構導覽（`module/`）

| 模組路徑 | 職責說明 |
| :--- | :--- |
| `module/aos-spearhead.mjs` | 系統入口：註冊 Hooks、左側工具列按鈕、`ready` 自動修復舊場景/地形權限、GM Socket 轉發處理器 |
| `module/constants.mjs` | 系統常數（`SYSTEM_ID`、`SPEARHEAD_BOARD`、`TURN_PHASES` 等） |
| `module/apps/battle-tracker.mjs` | 戰局狀態管理（`battleStatesByTable`）、每輪擲骰與抽牌、**戰前/先攻拼點卡片**、**地形鎖定 (`lockTerrain`)**、重置戰局 |
| `module/apps/battlefield-generator.mjs` | 一鍵建立 30"×22.4" 無網格戰場、套用 FVTT v14 `Level` 背景、擺放目標點與 L 型/矩形地形、**支援受信玩家私人戰場** |
| `module/apps/datapack-manager.mjs` | 資料包管理與軍團匯入、**支援受信玩家私人軍團匯入** |
| `module/apps/round-hud.mjs` | 頂部常駐輪次/七大階段導覽列、切換部署方式、底板切換、**`鎖定地形` / `地形已鎖` 按鈕** |
| `module/apps/rules-journal.mjs` | 自動寫入核心規則書與軍團規則卡日誌（支援 `ownership` 私人權限） |
| `module/apps/table-manager.mjs` | 分桌大廳、桌次綁定場景（支援 `preserveOwnership`）、**整桌歸零（含自動解鎖地形）** |
| `module/canvas/move-limiter.mjs` | `AosToken` 子類別與 `TokenMoveLimiter`：單次移動力上限、極限距離虛影、**即時測距線**、**單位碰撞與多選剛體編隊同步停靠**、**地形旋轉碰撞阻擋**、**地形鎖定與禁止選取** |
| `module/canvas/terrain-geometry.mjs` | 依實際貼圖 Alpha 建立精確旋轉多邊形（大型 L 型牆 6 頂點、小牆/地穴矩形）、掩蔽/遮蔽/不穩判定、`findRayFirstTerrainCollision` |
| `module/canvas/auras.mjs` | 底盤外框、0.5" 凝聚圈、3" 近戰光環、目標點 6" 圓盤、**精確旋轉 L 型/矩形地形外框（PIXI v7/v8）** |
| `module/canvas/deployment-overlay.mjs` | 可部署區域與 6" 中立緩衝帶疊圖 |
| `module/canvas/deployment-validator.mjs` | 部署階段與增援（含 6 種特殊增援規則）合規檢核 |
| `module/canvas/measurement.mjs` | 毫米轉英吋換算、邊緣對邊緣測距、目標點控制判定 |
| `module/canvas/squad-drop.mjs` | 多模型單位拖曳上場時可選擇一次放置隻數 |
| `module/ai/planner.mjs` / `opponent-app.mjs` | 電腦對手第一步（`v2.1.0` 起）：GM 專用視窗（頂部列機器人按鈕 / `game.aosSpearhead.openOpponent()`），規則型規劃部署、移動、搶目標點，逐步確認、可退回；一個單位的所有模型一起部署（沿用整隊拖放隊形）、保持隊形移動（不轉向、不收窄）、一起退回；技能與手牌只提示；不撤退、不射擊、不衝鋒、不戰鬥、不處理增援 |
| `module/chat/chat-tabs.mjs` | 分桌聊天分頁（`本桌戰報` / `跨桌聊天` / `綜合` / GM `全桌`），已修正窄側邊欄裁切 |
| `module/data/actor-models.mjs` / `item-models.mjs` | DataModels（注意單位底盤使用 `system.base.preset/widthMm/heightMm`） |
| `module/documents/actor.mjs` / `item.mjs` | Actor/Item 文件方法（增援、武器結算、能力發動） |
| `module/dice/attack-flow.mjs` | 命中/造傷/穿甲豁免/守護自動結算流程 |
| `module/sheets/actor-sheet.mjs` / `item-sheet.mjs` | 單位卷軸卡與物品卡 UI |
| `module/utils/integrations.mjs` | 3D 骰子（Polyhedron / Dice So Nice）與 Progress Tracker 整合 |
| `module/utils/keyword-tooltips.mjs` | 關鍵字反藍與懸停說明 |
| `module/utils/status-markers.mjs` | 13 種原生 `ActiveEffect` 狀態標記與 8 種場上指示物單位卡（`BATTLEFIELD_TOKENS`） |

---

## 4. 近期版本變更摘要（`v2.0.0` → `v2.0.17`）

### `aos-spearhead`
- **`v2.1.0`**：受信玩家請求改走 `CONFIG.queries` 並重新驗證身分；公開戰場不再沿用私人物件；地形只有畫出來的形狀可點選；新增電腦對手第一步（部署、移動、搶目標點，整組模型一起行動）。
- **`v2.0.17`** (`2fe6bb8`)：地形鎖定後**禁止點選與框選**（`AosToken#_canControl` / `_canDrag`），鎖定當下自動取消選取；GM 按住 `Alt` 仍可應急選取。
- **`v2.0.16`** (`5adaf9e`)：正式啟用**單位與旋轉後 L 型/矩形地形的物理碰撞阻擋**（`findRayFirstTerrainCollision`，細步掃描＋8 次二分逼近，單位測試誤差 `< 0.1px`）；凹角空地不誤擋；`FLY`/`飛行` 與按住 `Alt` 可略過。
- **`v2.0.15`** (`a1b280b`)：新增 `terrain-geometry.mjs`、於 `auras.mjs` 繪製精確旋轉 L 型/矩形外框（PIXI v7/v8 相容），並於拖曳時顯示距牆 `3"` 內的**掩蔽／遮蔽／不穩即時提示標籤**。
- **`v2.0.14`** (`e575bd8`)：修正玩家端窄側邊欄導致聊天分頁列右側（`綜合` 分頁）被裁切問題（`flex: 1 1 0; min-width: 0;`）。
- **`v2.0.13`** (`88df8de`)：公開戰場地形預設 `OWNER` 權限與 `locked: false`，開放玩家於**部署階段**移動/旋轉地形；頂部 HUD 新增 **`鎖定地形`** 按鈕，鎖定後整場不可變更（含 `preUpdateToken` 阻擋位移/旋轉），直到「重置戰局」或「整桌歸零」才自動解鎖；順帶修正 `isDeploymentPhase` 誤讀 `tablesConfig` 的問題（改讀 `battleStatesByTable`）。
- **`v2.0.12`** (`4148642`)：開放**受信玩家（Trusted Player）**使用「生成戰場」與「資料包管理器」；透過 GM Socket 轉發代建，嚴格限制建立的 Scene、Utility Actors、單位 Actors 與軍團規則卡日誌為 `default: NONE`、`[requesterId]: OWNER`（**僅本人與 GM 可見**）。
- **`v2.0.11`** (`382b77b`)：拼點卡片與按鈕**直接寫出已入座玩家名稱**（`[玩家名] 點這裡擲 1D6`），並直接反灰鎖定對手按鈕。
- **`v2.0.10`** (`06782f5`)：第 1 輪戰前拼點改標示為 `玩家 1 / 玩家 2`（贏家決定攻守），並禁止同一名非 GM 玩家連擲兩邊。
- **`v2.0.9`** (`f052f63`)：新增 `TokenMoveLimiter.getActiveMovingIds()`，以 `canvas.tokens.controlled` 為主，徹底解決多選隊友被誤判為靜止障礙物的互撞問題。
- **`v2.0.8`** (`798d64f`)：多模型框選拖曳改為**剛體編隊同步停靠**（`computeGroupRayCollision`），最前排碰到障礙物時整組以相同比例 `minT` 一起停住，不互相擠疊。
- **`v2.0.7`** (`ef98ad1`)：`processDragWaypoint` 與 `handlePreviewRefresh` 加入即時碰撞夾止，模型本體拖曳時直接貼齊對方底盤邊緣停住。
- **`v2.0.6`** (`def972e`)：碰撞預覽射線改測實際拖曳路徑（不再遠遠提前亮紅框），並加入 `_batchMovingIds` 快取。
- **`v2.0.5`** (`d3dea12`)：極限距離虛影與標籤改為「超過移動力或碰撞阻擋時」才顯示。
- **`v2.0.4`** (`1c381ed`)：拖曳時即時顯示距離最近 4 隻模型的邊緣測距線與色碼標籤。
- **`v2.0.3`** (`77e6ec1`)：建立場景後立刻呼叫 `applySceneBackground` 寫入 FVTT v14 內嵌 `Level` 背景，修復空白灰底板；修復已貼邊模型無法滑開的 `0.00"` 鎖死問題。
- **`v2.0.2`** (`2f0ed68`)：`preUpdateToken` 改用 `findRayFirstCollision` 貼邊停止。
- **`v2.0.1`** (`de97722`)：移除負 `elevation`，統一 `elevation: 0` 並以 `sort` 嚴格排序：地圖底圖 < 目標點 (`-1000`) < 地面單位 (`0`) < 地形 (`500`) < 飛行單位 (`1000`)。

### `aos-spearhead-pack`（目前 `v3.2.3`，Private）
- **`v3.2.3`** (`b1f704e`)：修正最後 5 個騎兵/巨獸底盤尺寸、4 個複合武器能力轉結構化欄位。
- **`v3.2.2`** (`90754ed`)：從官方 PDF 補齊最後 30 張缺圖與修正 `Rotmire Creed`（達成 **211/211 圖片齊全、0 缺失、0 破圖**）。
- **`v3.2.1`** (`cb101ad`)：全面校正 133 個單位官方底盤尺寸。
- **`v3.2.0`** (`c47619e`)：重連 26 張頭像、翻譯全部 53 個軍團名與 560 個時機標籤、套用台灣官方譯名。
- **`v3.1.0`** (`d03d62d`)：全套繁體中文翻譯與 `Declare:` / `Effect:` 規則校對。

---

## 5. 關鍵技術避坑指南（FVTT v14）

1. **絕對不要使用負 `elevation`**：FVTT v14 會將負海拔 Token 埋在地板層下方；請一律維持 `elevation: 0`，並以 `sort` 控制圖層前後順序。
2. **新建場景背景必須寫入內嵌 `Level`**：`Scene.create(...)` 後必須呼叫 `BattlefieldGenerator.applySceneBackground(scene, mapPath, bgColor)`，否則底板會呈空白灰色。
3. **PIXI v7 / v8 雙相容繪圖**：FVTT v14 使用 PIXI v8（`poly / fill / stroke / roundRect`），舊的 `lineStyle / beginFill / drawPolygon` 不會繪製；請參考 `auras.mjs` 與 `move-limiter.mjs` 的雙相容寫法。
4. **資料結構提醒**：
   - 單位底盤尺寸欄位為 `system.base.preset` / `system.base.widthMm` / `system.base.heightMm`（不是 `baseMm`）。只有 `objective` Actor 使用 `system.baseMm: 152.4`。
   - 戰局狀態存在 `game.settings.get("aos-spearhead", "battleStatesByTable")`，key 為 `table-1`（連字號，不是底線 `table_1`）。
5. **多玩家權限與 Socket**：
   - 受信玩家（Trusted Player）代建私人戰場、匯入私人軍團走 `CONFIG.queries`（`module/utils/trusted-actions.mjs`）；非 GM 鎖定地形等仍透過 `game.socket` 轉交；兩者都由 **active GM** 執行；使用時需有 GM 在線上。

---

## 6. 常用檢查與發布指令

```bash
# 在 /home/antigravity/aos-spearhead 下檢查語法與 JSON
node --check module/canvas/terrain-geometry.mjs
node --check module/canvas/move-limiter.mjs
jq . system.json > /dev/null

# 提交、打 tag 並推送（記得先更新 system.json 的 version 與 download URL）
git add <files> system.json
git commit -m "feat/fix: ... (vX.Y.Z)"
git tag vX.Y.Z
git push origin main vX.Y.Z

# 建立 GitHub Release（與 git 指令分開執行）
gh release create vX.Y.Z --title "vX.Y.Z - ..." --notes-file - << 'EOF'
### 變更內容
- ...
EOF
```

---

## 7. 待觀察與後續可選優化

- 請使用者實測 **`v2.0.12` ～ `v2.0.17`** 的真實多人連線體驗：
  1. 受信玩家生成私人戰場與匯入私人軍團是否嚴格對其他一般玩家隱藏。
  2. 部署階段玩家移動/旋轉 L 型牆壁 → 按下 `鎖定地形` → 鎖定後玩家無法選取、框選或移動牆壁 → 整桌歸零／重置戰局後自動解鎖。
  3. 旋轉後的 L 型牆壁物理碰撞（地面單位貼牆停止、凹角空地不誤擋、飛行單位可飛越、`Alt` 可翻牆）。
  4. 窄視窗玩家端聊天室分頁列右側邊框是否完整無裁切。
- 若未來有新增需求（例如：從單位卷軸自動判斷掩蔽修正 `-1 Hit`、或增加地形「旋轉」快速按鈕），可從 `terrain-geometry.mjs` 的 `evaluateUnitTerrainStatus()` 直接延伸。
