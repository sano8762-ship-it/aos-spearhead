import { SYSTEM_ID } from "../constants.mjs";

const JOURNAL_VERSION = "1.3.0";

const JOURNAL_CSS_HEADER = `
<style>
  .aos-j-box { background:#f8f4ea; border:1px solid #c5b38f; border-left:5px solid #b8860b; border-radius:6px; padding:10px 14px; margin:10px 0; color:#1c1917; }
  .aos-j-box.red { border-left-color:#8b1e1e; background:#fdf3f2; }
  .aos-j-box.blue { border-left-color:#1d4e89; background:#f1f6fc; }
  .aos-j-box.green { border-left-color:#1e6b3b; background:#f1faf4; }
  .aos-j-box.purple { border-left-color:#5b2c6f; background:#f8f2fc; }
  .aos-j-table { width:100%; border-collapse:collapse; margin:10px 0; font-size:13px; }
  .aos-j-table th { background:#252019; color:#f5e8c7; padding:7px 9px; text-align:left; border:1px solid #493f31; }
  .aos-j-table td { padding:7px 9px; border:1px solid #cbbba0; vertical-align:top; background:#fffdf9; color:#1c1917; }
  .aos-j-table tr:nth-child(even) td { background:#f6f0e2; }
  .aos-j-tag { display:inline-block; padding:1px 7px; border-radius:999px; font-size:11px; font-weight:700; color:#fff; background:#3f3a32; margin-right:4px; }
  .aos-j-tag.gold { background:#9a6b06; }
  .aos-j-tag.red { background:#8b1e1e; }
  .aos-j-tag.blue { background:#1d4e89; }
  .aos-j-tag.green { background:#1e6b3b; }
  .aos-j-tag.purple { background:#5b2c6f; }
  .aos-j-tag.orange { background:#c75b12; }
</style>
`;

/**
 * Build the 6 copyright-clean Core Skirmish Rules & FVTT Operations Guide pages.
 */
export function buildCoreRulebookPages() {
  const fmt = globalThis.CONST?.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1;
  return [
    {
      name: "1. FVTT 系統操作與快捷教學",
      type: "text",
      sort: 100000,
      title: { show: true, level: 1 },
      text: {
        format: fmt,
        content: `${JOURNAL_CSS_HEADER}
        <div class="aos-j-box">
          <strong>歡迎使用 Foundry VTT v14 先鋒微縮模型戰棋系統！</strong><br/>
          本系統專為 <strong>30" × 22.4" 無網格（Gridless）</strong>快節奏微縮戰棋設計，所有官方毫米（mm）圓形與橢圓底座皆已自動按 <code>1" = 25.4mm</code> 精準換算為畫布尺寸，並內建<strong>拖曳移動力上限鎖定＋極限距離虛影提示</strong>與<strong>多桌同時開戰（分桌隔離＋跨桌文字聊天分頁）</strong>機制。
        </div>

        <h2>一、開局準備三步驟（左側 Token 工具列）</h2>
        <ol>
          <li><strong>📦 資料包與軍團匯入管理器</strong>：點擊開啟可載入您的自用擴充模組或本機 <code>.json</code> 合集包，勾選雙方先鋒軍編制即可一鍵匯入單位、武器與技能（多桌同開時亦可選擇掛上 <code>[第 X 桌]</code> 資料夾前綴區分）。</li>
          <li><strong>🗺️ 一鍵建立 30"×22.4" 標準戰場</strong>：可擲骰隨機或由防守方選擇戰場環境面與部署地圖（水平／對角線），可直接指定綁定至對應對戰桌次（或自動新建一桌並綁定），系統會自動鋪設無網格場景、依界域面（Aqshy / Ghyran）擺放 5 座<strong>直徑 6"（半徑 3"）印刷目標點圓盤</strong>與 4 塊大型（6.1"×1.6"）／小型（3.1"×1.25"）地形。</li>
          <li><strong>♜ 先鋒軍戰局追蹤面板 &amp; 🪑 分桌對戰大廳</strong>：每張桌次皆擁有獨立的 4 戰鬥輪次、VP 比分、7 大階段與雙用途手牌追蹤狀態，互不干擾。</li>
        </ol>

        <h2>二、常用實戰操作與快捷鍵</h2>
        <table class="aos-j-table">
          <thead>
            <tr><th>操作需求</th><th>FVTT 快捷操作方式</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>拖拉移動力上限鎖定 ＆ 極限距離虛影</strong></td>
              <td>在畫布上拖拉單位 Token 時，系統會自動限制<strong>單次移動不可超過該單位的「移動力 Move」</strong>，並在拖曳方向的<strong>極限距離處即時顯示半透明單位與底座虛影（👻 極限虛影提示）</strong>！<br/>• 若剛在角色卡點擊<strong>「奔跑 (+D6")」</strong>、<strong>「衝鋒 (2D6")」</strong>（虛影還會自動附帶綠色 <code>0.5"</code> 接敵圈！）或<strong>「近戰推進 (3")」</strong>，單次拖曳上限與極限虛影會自動切換為該次擲骰總距離！<br/>• <strong>戰前自由部署／調整擺盤：</strong>按住鍵盤 <strong><code>Alt</code></strong> 鍵拖拉（或點一下左側工具列 <strong>👣 切換拖曳移動力上限鎖定</strong>）即可暫時自由擺放不受距離限制；點擊「呼叫增援」時也會自動賦予 1 次自由部署進場！</td>
            </tr>
            <tr>
              <td><strong>鎖定攻擊目標（自動測距）</strong></td>
              <td>先左鍵點選自己的攻擊單位 Token，將滑鼠移到敵方 Token 上按鍵盤 <strong><code>T</code></strong> 鍵標記目標，再點角色卡上的武器「射擊／揮砍」，系統會自動計算<strong>底盤邊緣對邊緣（Edge-to-Edge）</strong>距離、自動偵測是否觸發 <code>Anti-X (+1 穿甲)</code> 並帶入防守方豁免與守護值！</td>
            </tr>
            <tr>
              <td><strong>精準測量兩底盤邊緣距離</strong></td>
              <td>點選 1 個單位並對目標按 <code>T</code>（或按住 <code>Shift</code> 框選 2 個 Token），點擊左側工具列 <strong>📏 底盤邊緣測距</strong>，聊天室會立即顯示精確至 0.01" 的邊緣距離（支援旋轉橢圓騎兵底座！）並檢查 <code>0.5"</code>、<code>3"</code> 與所有武器射程。</td>
            </tr>
            <tr>
              <td><strong>切換全場 3" 近戰光環</strong></td>
              <td>點擊左側工具列 <strong>☢️ 切換全場 3" 近戰光環</strong>，即可一目了然檢查哪些單位處於 3" 近戰範圍內，或移動／撤退／增援是否合法。</td>
            </tr>
            <tr>
              <td><strong>三段式攻防擲骰與自動扣血</strong></td>
              <td>1. 攻擊方點武器擲出<strong>命中 &amp; 造傷骰</strong>（系統自動處理爆擊雙重命中、自動造傷、爆擊致命傷與 ±1 修正上限）<br/>2. 防守方直接在聊天室卡片勾選是否使用「豁免 +1 增益」或「無視穿甲」，點擊<strong>「擲豁免並計算傷害池」</strong><br/>3. 若有守護（Ward）可點<strong>「擲守護豁免並套用」</strong>，系統自動扣除總生命並折算陣亡模型數！（已內建防重複點擊保護，避免誤扣兩次血）。</td>
            </tr>
            <tr>
              <td><strong>戰前選配編隊技能 &amp; 將領強化</strong></td>
              <td>打開<strong>將領（General）</strong>角色卡 ➔ 切換至「先鋒軍配置與狀態」分頁 ➔ 點擊<strong>「⚙️ 戰前選配：編隊技能 (2選1) &amp; 將領強化 (4選1)」</strong>，即可從該軍團專屬清單中勾選並自動掛載完整技能卡！</td>
            </tr>
            <tr>
              <td><strong>多人連線對戰「戰術暗牌保護」</strong></td>
              <td>在戰局追蹤面板點擊右上角 <strong>⚙️ 設定</strong>（或在<strong>分桌對戰大廳</strong>點擊「入座進攻／入座防守」自動綁定），對戰時彼此只能看到自己的 3 張手牌內容與對手的剩餘手牌張數！</td>
            </tr>
          </tbody>
        </table>

        <h2>三、分桌對戰系統與聊天室分頁（多桌同時開戰）</h2>
        <div class="aos-j-box green">
          <strong>多桌獨立戰報 ＋ 跨桌大廳聊天：</strong>同一世界可同時開啟第 1 桌、第 2 桌、第 3 桌多場對戰！各桌次地圖的<strong>擲骰結果、音效、浮動通知、武器攻防卡片、技能與階段計分完全隔離不互通</strong>；但所有桌次的玩家仍可透過聊天分頁跨桌純文字閒聊。
        </div>
        <table class="aos-j-table">
          <thead>
            <tr><th>功能／分頁</th><th>運作規則與快捷指令</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>🪑 分桌對戰大廳</strong></td>
              <td>點擊左側工具列 <strong>🪑 分桌大廳</strong>（或聊天欄頂端「分桌大廳」按鈕），GM 可新增多張對戰桌次並綁定各自的 30"×22.4" 戰場場景；玩家點擊<strong>「入座進攻／入座防守／觀戰」</strong>即可自動切換至該桌專屬地圖、戰報頻道與戰局追蹤器（不會把其他桌玩家拉走）。</td>
            </tr>
            <tr>
              <td><strong>🎲 本桌戰報 分頁</strong></td>
              <td>僅顯示<strong>您目前所在桌次地圖</strong>的擲骰、武器攻擊、豁免／守護、技能宣告與本桌對話，徹底屏蔽其他桌次的骰子洗版與擲骰音效。</td>
            </tr>
            <tr>
              <td><strong>💬 跨桌聊天 分頁</strong></td>
              <td>全伺服器所有桌次玩家互通的<strong>純文字聊天大廳</strong>（不夾雜任何骰子與技能卡片）。若其他分頁有新訊息會自動亮起未讀紅點提醒。</td>
            </tr>
            <tr>
              <td><strong>📋 綜合 分頁（與 GM 👁️ 全桌）</strong></td>
              <td>「📋 綜合」可同時閱讀<strong>本桌戰報 ＋ 跨桌文字聊天</strong>（仍自動隱藏別桌的擲骰與技能）；GM 另擁有「👁️ 全桌」分頁可一次監看全場所有桌次戰況。</td>
            </tr>
            <tr>
              <td><strong>文字發話切換與指令</strong></td>
              <td>可點擊分頁下方的<strong>「文字發話」切換鈕</strong>決定打字送往本桌或跨桌；亦可隨時輸入前綴 <code>/g 訊息</code>（或 <code>/all 訊息</code>、<code>/跨桌 訊息</code>）強制發送跨桌文字，或輸入 <code>/t 訊息</code>（<code>/本桌 訊息</code>）發送桌內文字。<strong>任何擲骰與技能卡無論處於哪個分頁，永遠強制鎖定於本桌不外流！</strong></td>
            </tr>
          </tbody>
        </table>`
      }
    },
    {
      name: "2. 戰前準備與部署流程 (Pre-Battle)",
      type: "text",
      sort: 200000,
      title: { show: true, level: 1 },
      text: {
        format: fmt,
        content: `${JOURNAL_CSS_HEADER}
        <h2>戰前準備五步驟 (Pre-Battle Sequence)</h2>
        <ol>
          <li><strong>拼點決定攻守方 (Roll Off)</strong>：雙方各擲 1D6，贏家決定誰擔任<strong>進攻方 (Attacker)</strong>、誰擔任<strong>防守方 (Defender)</strong>。</li>
          <li><strong>選取編隊技能與將領強化</strong>：<strong>進攻方先選</strong>自己軍團的 1 項「編隊技能（2 選 1）」與 1 項「將領強化（4 選 1）」並公開宣告；接著由<strong>防守方選取</strong>。（可直接在將領角色卡點「⚙️ 戰前選配」按鈕完成掛載與聊天室公告）。</li>
          <li><strong>選擇戰場環境面 (Realm Battlefield)</strong>：由<strong>防守方</strong>決定本場使用戰場板的哪一面（並使用對應的 6 張環境轉折卡牌庫）。</li>
          <li><strong>選擇部署地圖與領土 (Deployment Map)</strong>：由<strong>防守方</strong>選擇「水平部署」或「對角線部署」，並決定哪一側領土歸自己、哪一側歸進攻方。</li>
          <li><strong>擺放地形 (Terrain Setup)</strong>：由<strong>防守方先擺放</strong>自己的 1 大 1 小地形，接著由<strong>進攻方擺放</strong>自己的 1 大 1 小地形。
            <div class="aos-j-box blue">
              <strong>地形擺放三大鐵則：</strong>
              <ul>
                <li>必須<strong>完全位於友方領土 (Wholly within friendly territory)</strong> 內。</li>
                <li>距離場上所有其他地形必須<strong>超過 6"</strong>。</li>
                <li>距離<strong>兩個戰場長邊 (Long edges)</strong> 以及<strong>敵方領土 (Enemy territory)</strong> 皆必須<strong>超過 3"</strong>，且<strong>不可壓在任何目標點圓盤上</strong>（完全或部分皆不可）。</li>
              </ul>
            </div>
          </li>
        </ol>

        <h2>軍隊部署規則 (Deployment)</h2>
        <div class="aos-j-box">
          <ul>
            <li>先鋒模式<strong>不採用交替部署</strong>！而是由<strong>進攻方先將軍隊中所有單位一次部署完畢</strong>（預備隊／鑽地伏擊單位依其戰鬥特質放置於場外預備區），接著再由<strong>防守方部署所有單位</strong>。</li>
            <li>每個部署在場上的單位皆必須<strong>完全位於友方領土內</strong>，且距離敵方領土<strong>超過 6"</strong>。</li>
          </ul>
        </div>

        <h2>準備牌組</h2>
        <ul>
          <li>將本場所選戰場環境對應的 <strong>6 張轉折卡 (Twist Deck)</strong> 洗勻面朝下置於場邊。</li>
          <li>雙方各自拿取一副相同的 <strong>12 張雙用途戰術／指揮卡 (Battle Tactic Deck)</strong> 洗勻面朝下置於自己面前。</li>
        </ul>`
      }
    },
    {
      name: "3. 戰鬥輪次、先攻權、雙回合與劣勢方",
      type: "text",
      sort: 300000,
      title: { show: true, level: 1 },
      text: {
        format: fmt,
        content: `${JOURNAL_CSS_HEADER}
        <p>每場對戰固定進行 <strong>4 個戰鬥輪次 (Battle Rounds)</strong>。第 4 輪結束時總勝利點數（VP）較高者獲勝（同分則為平手）。</p>

        <h2>每輪開始結算順序 (Start of Battle Round Sequence)</h2>
        <ol>
          <li><strong>決定本輪先手方</strong>：
            <ul>
              <li><strong>第 1 戰鬥輪次</strong>：不擲先攻骰，直接由<strong>進攻方 (Attacker) 決定誰先手</strong>。（註：第 1 輪開始時，若有單位部署在目標點上，先更新一次初始目標點控制權）。</li>
              <li><strong>第 2 ～ 4 戰鬥輪次</strong>：雙方進行<strong>先攻擲骰 (Priority Roll，各擲 1D6)</strong>；若點數平手，由<strong>上一輪的先手方</strong>贏得先攻擲骰！贏家決定本輪誰先進行回合。</li>
            </ul>
          </li>
          <li><strong>判定劣勢方 (Determine the Underdog)</strong>：
            <ul>
              <li>比較雙方目前的總 VP，<strong>VP 較低的一方成為本輪的「劣勢方 (Underdog)」</strong>，可獲得轉折卡上的劣勢方專屬加成或指定權。</li>
              <li>若雙方目前 VP 相同（例如第 1 輪開局 0:0），則本輪<strong>沒有劣勢方</strong>（轉折卡若需指定目標，依卡面指示擲骰拼點或由當前先手方開始輪流指定）。</li>
            </ul>
          </li>
          <li><strong>抽取本輪轉折卡 (Draw Twist Card)</strong>：翻開 1 張轉折卡並立即生效，持續至本戰鬥輪次結束。</li>
          <li><strong>棄置與補滿戰術手牌 (Draw Battle Tactic Cards)</strong>：
            <ul>
              <li>第 1 輪開始時，雙方各抽 <strong>3 張</strong>戰術卡作為起始手牌。</li>
              <li>第 2 ～ 4 輪開始時，雙方可先將手牌中任意數量的戰術卡<strong>面朝上公開棄置</strong>，然後抽牌直到手牌補滿 <strong>3 張</strong>。</li>
            </ul>
          </li>
          <li><strong>發動「戰鬥輪次開始」技能</strong>：結算任何標示為 <code>Start of Battle Round</code> 的單位或陣營技能。</li>
        </ol>

        <div class="aos-j-box red">
          <strong>⚠️ 極重要規則：奪取先手／雙回合抽牌限制 (Seizing the Initiative)</strong><br/>
          在第 2 ～ 4 輪中，若<strong>上一輪後手（第 2 回合）的玩家</strong>贏得本輪先攻擲骰，並選擇讓自己<strong>本輪先手</strong>（即連續行動兩個回合 Double Turn），這稱為<strong>「奪取先手 (Seizing the Initiative)」</strong>。<br/>
          👉 <strong>代價：奪取先手的玩家在本戰鬥輪次「不得抽取任何戰術卡」（也不可棄牌重抽）！</strong><br/>
          👉 <strong>唯一例外：</strong>若該玩家是本輪的<strong>劣勢方 (Underdog)</strong> 且雙方的勝利點數差距達 <strong>5 VP（含）以上</strong>，則奪取先手時仍可正常棄牌並抽滿 3 張戰術卡！（本系統戰局追蹤器已內建自動偵測與防呆提醒）。
        </div>`
      }
    },
    {
      name: "4. 七大回合階段與核心技能詳解",
      type: "text",
      sort: 400000,
      title: { show: true, level: 1 },
      text: {
        format: fmt,
        content: `${JOURNAL_CSS_HEADER}
        <p>每個玩家的回合依序分為以下 <strong>7 個階段</strong>（對應戰爭卷軸與面板上的 7 種技能色條）：</p>

        <table class="aos-j-table">
          <thead>
            <tr><th style="width:150px;">階段與代表色</th><th>可執行動作與關鍵規則</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><span class="aos-j-tag">1. 回合開始</span><br/>Start of Turn</td>
              <td>結算所有標示為「回合開始（黑色）」的主動技能與持續效果。系統會在此時自動快照場上目標點的「回合初控制方」，供回合結束判定搶點戰術。</td>
            </tr>
            <tr>
              <td><span class="aos-j-tag gold">2. 英雄階段</span><br/>Hero Phase</td>
              <td>
                <ul>
                  <li>結算「英雄階段（金黃）」技能與英雄階段卡牌指揮（如 <em>Scroll of Arcane Bolt</em>、<em>Inspiring Presence</em>）。</li>
                  <li><strong>先鋒模式法師與祭司簡化規則</strong>：先鋒模式不使用進階魔法規則，因此<strong>沒有解咒擲骰 (No Unbinding)</strong>，擲出雙 1 也<strong>不會法術反噬 (No Miscasts)</strong>！法術與祈禱直接按技能卡上的目標值（如 2D6 擲 7+）擲骰結算即可。</li>
                </ul>
              </td>
            </tr>
            <tr>
              <td><span class="aos-j-tag">3. 移動階段</span><br/>Movement Phase</td>
              <td>
                <ul>
                  <li><strong>一般移動 (Normal Move)</strong>：不在近戰中的單位移動最多 <code>Move"</code>，移動路徑與終點皆<strong>不可進入敵軍 3" 近戰範圍</strong>。</li>
                  <li><strong>奔跑 (Run)</strong>：不在近戰中的單位擲 <code>1D6</code> 並移動最多 <code>Move + D6"</code>（不可進敵軍 3"）；奔跑後本回合<strong>不可射擊、也不可衝鋒</strong>。</li>
                  <li><strong>撤退 (Retreat)</strong>：處於近戰中的單位<strong>先承受 D3 點致命傷</strong>，然後可移動最多 <code>Move"</code>（途中可穿越敵軍近戰範圍，但結束時必須<strong>離開所有敵軍 3" 外</strong>）；撤退後本回合<strong>不可射擊、也不可衝鋒</strong>。</li>
                  <li><strong>呼叫增援 (Call for Reinforcements)</strong>：<span class="aos-j-tag green">每回合限一次</span> 挑選 1 支<strong>已全滅</strong>且具 <code>REINFORCEMENTS</code> 關鍵字的友方單位，將滿編替代單位部署於<strong>完全在友方領土內、完全在戰場邊緣 6" 內、且不在近戰中（敵軍 3" 外）</strong>。每支增援單位整場遊戲只能被增援<strong>一次</strong>，且剛進場的該階段不可再移動（但後續階段可正常射擊與衝鋒！）。</li>
                </ul>
              </td>
            </tr>
            <tr>
              <td><span class="aos-j-tag blue">4. 射擊階段</span><br/>Shooting Phase</td>
              <td>
                <ul>
                  <li>本回合未奔跑且未撤退的單位可使用所有遠程武器射擊<strong>射程內且可見 (Visible)</strong> 的敵軍（只有看得到目標且在射程內的模型才可參與攻擊）。</li>
                  <li>處於近戰（敵軍 3" 內）的單位<strong>不可射擊</strong>，除非該武器具有 <strong><code>近戰射擊 Shoot in Combat</code></strong> 特效（且此時只能射擊與自己處於近戰中的敵軍！）。</li>
                  <li><strong>受護英雄 (Guarded Hero)</strong>：非 <code>MONSTER</code>／非 <code>WAR MACHINE</code> 的英雄若位於友方非英雄單位 3" 內，針對該英雄的射擊攻擊<strong>命中擲骰 -1</strong>；若該友方單位為 <code>INFANTRY</code>（步兵），則 <strong>12" 以外</strong>的敵軍完全無法選該英雄為射擊目標。</li>
                </ul>
              </td>
            </tr>
            <tr>
              <td><span class="aos-j-tag orange">5. 衝鋒階段</span><br/>Charge Phase</td>
              <td>
                <ul>
                  <li>不在近戰中、且本回合未奔跑／未撤退的單位可宣告衝鋒並擲 <strong><code>2D6"</code></strong>。</li>
                  <li>衝鋒移動途中可穿越敵軍 3" 近戰範圍，但<strong>必須在至少 1 支可見敵方單位的 <code>0.5"</code>（半英吋）內結束移動</strong>才算衝鋒成功！若點數不足以抵達任何可見敵軍 0.5" 內，則衝鋒失敗、留在原地且不算已衝鋒。</li>
                </ul>
              </td>
            </tr>
            <tr>
              <td><span class="aos-j-tag red">6. 近戰階段</span><br/>Combat Phase</td>
              <td>
                <ul>
                  <li>所有「處於近戰中（3" 內有可見敵軍）」或「本回合已成功衝鋒」的單位皆必須／可以參與近戰。</li>
                  <li><strong>三段優先序與交替啟動</strong>：依序結算 <strong>① 先攻 (Strike-First)</strong> ➔ <strong>② 一般順序 (Normal)</strong> ➔ <strong>③ 後攻 (Strike-Last)</strong>。在每一個優先級中，皆由<strong>當前回合玩家先挑 1 支單位</strong>結算，接著由<strong>對手挑 1 支單位</strong>結算，雙方交替直到所有符合資格的單位都揮砍完畢！（若一單位同時獲得先攻與後攻，兩者互相抵銷變回一般順序）。</li>
                  <li><strong>3" 接戰推進 (Pile-in Move)</strong>：輪到該單位近戰時，先指定 1 支與其近戰的敵軍為推進目標，每名模型可移動最多 <strong><code>3"</code></strong>，但結束推進時<strong>每個模型與該目標的距離不得比推進前更遠</strong>，且該單位必須維持與推進前所有已接戰敵軍的近戰關係！推進後使用裝備的所有近戰武器攻擊。</li>
                </ul>
              </td>
            </tr>
            <tr>
              <td><span class="aos-j-tag purple">7. 回合結束</span><br/>End of Turn</td>
              <td>
                <ol>
                  <li>先結算所有「回合結束（暗紫）」技能。</li>
                  <li><strong>判定目標點與地形控制權</strong>：在先鋒模式中，目標點為直接印在戰場板上的<strong>直徑 6"（半徑 3"）圓盤</strong>，模型底盤只要接觸到圓盤即視為爭奪該目標點；加總雙方爭奪模型的控制分（Control Score），較高者奪得控制權。<strong>黏著控制 (Sticky Objectives)</strong>：控制目標點後即使單位離開，控制權仍持續保留，直到對手在某回合結束時以更高控制分奪走（或被特定轉折卡取消）！</li>
                  <li><strong>計算本回合勝利點數 (VP)</strong>：
                    <ul>
                      <li>控制<strong>至少 1 個</strong>目標點：<strong>+1 VP</strong></li>
                      <li>控制<strong>至少 2 個</strong>目標點：<strong>+1 VP</strong></li>
                      <li>控制的目標點數量<strong>多於對手</strong>：<strong>+1 VP</strong></li>
                      <li>結算手牌中本回合達成條件的<strong>戰術卡 (Battle Tactics)</strong>：每張 <strong>+1 VP</strong>（最多可同時達成手上全部 3 張！）</li>
                      <li>結算當輪轉折卡（Twist）提供的額外 VP 加成。</li>
                    </ul>
                  </li>
                </ol>
              </td>
            </tr>
          </tbody>
        </table>`
      }
    },
    {
      name: "5. 攻防修正上限、武器特效與地形速查",
      type: "text",
      sort: 500000,
      title: { show: true, level: 1 },
      text: {
        format: fmt,
        content: `${JOURNAL_CSS_HEADER}
        <h2>一、攻防擲骰核心鐵則</h2>
        <div class="aos-j-box">
          <ul>
            <li><strong>未修正 1 永遠失敗</strong>：命中骰、造傷骰、豁免骰與守護骰擲出自然 <code>1</code> 必定失敗。</li>
            <li><strong>命中與造傷修正上限 (±1 Cap)</strong>：無論疊加多少增益與減益，命中擲骰與造傷擲骰的<strong>最終淨修正值永遠介於 <code>-1</code> 到 <code>+1</code> 之間</strong>（例如：<code>+1 命中</code> 與 <code>掩體 -1 命中</code> 抵銷為 <code>0</code>；兩個 <code>-1 命中</code> 最多仍只扣 <code>-1</code>）。</li>
            <li><strong>豁免正修正上限 (+1 Cap)</strong>：穿甲（Rend）可以無限扣減豁免骰，但對豁免骰的<strong>正面加成（如技能／特質豁免 +1 增益）總和最多只能將有效豁免提升 +1</strong>（且穿甲 2 配豁免 +1 等於淨扣 1）。</li>
            <li><strong>傷害池與傷亡分配 (Damage Pool &amp; Allocation)</strong>：所有未豁免傷害與致命傷會先匯入「傷害池」，若目標有<strong>守護 (Ward X+)</strong>，對池中<strong>每一點傷害擲 1D6</strong> 抵銷；剩餘傷害由防守方分配給單位中的模型——<strong>一旦某個模型開始承受傷害，後續傷害必須持續分配給同一個已受傷模型，直到該模型陣亡為止</strong>！</li>
          </ul>
        </div>

        <h2>二、七大武器特效對照表 (Weapon Abilities)</h2>
        <table class="aos-j-table">
          <thead>
            <tr><th>武器特效（中英對照）</th><th>自動化與規則效果（爆擊 = 未修正命中骰擲出 6）</th></tr>
          </thead>
          <tbody>
            <tr><td><strong>暴擊(雙重命中) Crit (2 Hits)</strong></td><td>未修正命中擲出 <code>6</code> 時，1 發攻擊直接變成 <strong>2 次成功命中</strong>（需分別擲 2 顆造傷骰）。</td></tr>
            <tr><td><strong>暴擊(自動造傷) Crit (Auto-wound)</strong></td><td>未修正命中擲出 <code>6</code> 時，<strong>自動成功命中且自動成功造傷</strong>（跳過造傷骰，直接交由對手擲豁免骰）。</td></tr>
            <tr><td><strong>暴擊(致命傷) Crit (Mortal)</strong></td><td>未修正命中擲出 <code>6</code> 時，直接對目標造成等同於該武器<strong>傷害屬性（Damage）數量的致命傷</strong>，該發攻擊序列就此結束（<strong>無視一般豁免與穿甲</strong>，但仍可擲守護 Ward）！</td></tr>
            <tr><td><strong>衝鋒(+1傷害) Charge (+1 Damage)</strong></td><td>若攻擊單位在本回合<strong>已成功衝鋒</strong>，該武器的傷害屬性 <strong>+1</strong>。</td></tr>
            <tr><td><strong>反制-X (+1穿甲) Anti-X (+1 Rend)</strong></td><td>攻擊具備指定關鍵字 <code>X</code> 的目標（或 <code>Anti-charge</code> 針對本回合已衝鋒的目標）時，該武器穿甲屬性 <strong>+1</strong>。</td></tr>
            <tr><td><strong>夥伴武器 Companion</strong></td><td>坐騎或隨從的攻擊：除非技能特別指明影響夥伴武器，否則<strong>不受任何友方正面增益影響</strong>（如命中 +1 增益、額外攻擊次數等皆無效；但負面減益如掩體 -1 Hit 仍會套用）。</td></tr>
            <tr><td><strong>近戰射擊 Shoot in Combat</strong></td><td>即使本單位處於敵軍 3" 近戰範圍內，仍可在射擊階段使用此遠程武器射擊（但只能以與自己處於近戰的敵軍為目標）。</td></tr>
          </tbody>
        </table>

        <h2>三、單位凝聚力 (Coherency) 與地形三大通用規則</h2>
        <div class="aos-j-box green">
          <ul>
            <li><strong>單位凝聚力 (0.5" Coherency)</strong>：
              <ul>
                <li>單位目前有 <strong>2 ～ 6 個模型</strong>時：每個模型必須與至少 <strong>1 個</strong>同單位其他模型保持水平 <strong><code>0.5"</code></strong> 內。</li>
                <li>單位目前有 <strong>7 個以上模型</strong>時：每個模型必須與至少 <strong>2 個</strong>同單位其他模型保持水平 <strong><code>0.5"</code></strong> 內（形成三角形或雙排陣列，避免單排拉長蛇線）！</li>
                <li>任何移動結束時都必須維持凝聚力；若因移除傷亡導致凝聚力斷裂，回合結束／結算完後須連續移除模型直到重新符合凝聚力。</li>
              </ul>
            </li>
            <li><strong>大型地形（Fire &amp; Jade／Sand &amp; Bone 具 Cover、Obscuring、Unstable；City of Ash 僅具 Cover、Unstable）與小型地形（具 Cover、Unstable）</strong>：
              <ul>
                <li><strong>何謂位於地形後方 (Behind Terrain)</strong>：若從攻擊模型底盤最近點畫直線至目標單位某模型底盤最近點，無法在不越過該地形的情況下連成直線，目標即視為位於該地形後方。</li>
                <li><strong>掩體 (Cover)</strong>：完全位於地形上或位於地形後方的單位被攻擊時，攻擊方<strong>命中擲骰 -1</strong>（若目標<strong>本回合已衝鋒</strong>或具備 <strong><code>FLY</code></strong> 關鍵字則無掩體加成）。</li>
                <li><strong>遮蔽 (Obscuring，December 2026 勘誤)</strong>：無 <code>FLY</code> 的單位若位於此地形後方或完全位於此地形上，<strong>無法被不在其近戰範圍（<code>3"</code>）內的敵軍選為射擊攻擊目標</strong>。</li>
                <li><strong>不穩 (Unstable)</strong>：模型移動時可跨越，但<strong>不可部署於高於 1" 的地形部位上，也不可在其上結束任何移動</strong>。</li>
              </ul>
            </li>
          </ul>
        </div>`
      }
    },
    {
      name: "6. 雙用途戰術與指揮卡牌機制",
      type: "text",
      sort: 600000,
      title: { show: true, level: 1 },
      text: {
        format: fmt,
        content: `${JOURNAL_CSS_HEADER}
        <h2>先鋒模式獨有的「無 CP 雙用途卡牌系統」</h2>
        <div class="aos-j-box purple">
          在先鋒模式中<strong>沒有指揮點數（Command Points, CP）</strong>！取而代之的是每位玩家各自擁有的一副 <strong>12 張雙用途卡牌</strong>，手牌上限固定為 <strong>3 張</strong>。
        </div>

        <h3>每張手牌皆分為上下兩半（二選一使用）：</h3>
        <ol>
          <li><strong>上半部 — 戰術計分 (Battle Tactic)</strong>：
            <ul>
              <li>在<strong>你的回合結束階段 (End of Your Turn)</strong>，若手牌中的戰術條件已達成，點擊戰局追蹤面板該卡上的<strong>「🏆 達成戰術 (+1 VP)」</strong>即可公開展示、獲得 <strong>1 點勝利點數 (VP)</strong>，並將該卡移入已計分區。</li>
              <li>同一個回合結束時<strong>沒有張數限制</strong>——如果你一回合同時達成手上 3 張戰術卡，就能一次拿滿 +3 VP！</li>
            </ul>
          </li>
          <li><strong>下半部 — 一次性指揮技能 (Command)</strong>：
            <ul>
              <li>你也可以放棄該卡的 1 VP 計分機會，在下半部標示的<strong>指定階段或反應時機（包含對手的回合！）</strong>，點擊<strong>「⚡ 發動指揮技能」</strong>立即獲得強大戰術效果，結算後將該卡移入棄牌堆。</li>
              <li><strong>重要差異</strong>：在先鋒模式中，只要你手上有多張不同的卡牌指揮，<strong>同一個單位在同一個階段可以接收多個不同的卡牌指揮技能</strong>！</li>
            </ul>
          </li>
        </ol>
        <p><em>提示：若已載入您的私人擴充資料包（<code>aos-spearhead-pack</code>），請開啟本「日誌」分頁中的擴充對戰包全卡牌圖鑑日誌，即可查閱全部官方轉折卡與戰術指揮卡的完整雙語規則！</em></p>`
      }
    }
  ];
}

/**
 * Helper to format a single Force's Battle Traits, Regiment Abilities (pick 1 of 2),
 * Enhancements (pick 1 of 4), and Warscroll Unit Roster into rich HTML for FVTT JournalEntryPage.
 */
export function buildForceJournalHtml(force) {
  const traits = Array.isArray(force.battleTraits) && force.battleTraits.length
    ? force.battleTraits
        .map(
          (t) => `<div class="aos-j-box">
            <span class="aos-j-tag gold">${foundry.utils.escapeHTML(t.timing || "戰鬥特質 Battle Trait")}</span>
            <strong>${foundry.utils.escapeHTML(t.name)}</strong>
            <div style="margin-top:4px;">${t.effect || foundry.utils.escapeHTML(t.summary || "")}</div>
          </div>`
        )
        .join("")
    : `<div class="aos-j-box">${foundry.utils.escapeHTML(force.battleTraitSummary || "請參閱單位卷軸技能。")}</div>`;

  const regiments = Array.isArray(force.regimentOptions) && force.regimentOptions.length
    ? `<table class="aos-j-table">
        <thead><tr><th style="width:32%;">編隊技能選項（開戰前 2 選 1）</th><th style="width:20%;">發動時機</th><th>完整規則效果</th></tr></thead>
        <tbody>
          ${force.regimentOptions
            .map(
              (r, i) => `<tr>
                <td><strong>選項 ${i + 1}：${foundry.utils.escapeHTML(r.name)}</strong></td>
                <td><span class="aos-j-tag">${foundry.utils.escapeHTML(r.timingLabel || r.timing || "被動")}</span></td>
                <td>${r.effect}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>`
    : "";

  const enhancements = Array.isArray(force.enhancementOptions) && force.enhancementOptions.length
    ? `<table class="aos-j-table">
        <thead><tr><th style="width:32%;">將領強化選項（開戰前 4 選 1）</th><th style="width:20%;">發動時機</th><th>賦予將領之完整效果</th></tr></thead>
        <tbody>
          ${force.enhancementOptions
            .map(
              (e, i) => `<tr>
                <td><strong>強化 ${i + 1}：${foundry.utils.escapeHTML(e.name)}</strong></td>
                <td><span class="aos-j-tag purple">${foundry.utils.escapeHTML(e.timingLabel || e.timing || "被動")}</span></td>
                <td>${e.effect}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>`
    : "";

  const unitRows = (force.units || [])
    .map((u) => {
      const s = u.system || {};
      const roleBadges = [];
      if (s.isGeneral) roleBadges.push(`<span class="aos-j-tag gold">將領 General</span>`);
      if (s.isReinforcements) roleBadges.push(`<span class="aos-j-tag green">增援 Reinforcements</span>`);
      const saveStr = (s.save ?? 4) >= 7 ? "-" : `${s.save}+`;
      const wardStr = s.ward && s.ward >= 2 ? `${s.ward}+` : "-";
      const weapons = (u.items || [])
        .filter((it) => it.type === "weapon")
        .map((w) => {
          const ws = w.system || {};
          return `<div>• <strong>${foundry.utils.escapeHTML(w.name)}</strong> (${ws.weaponType === "ranged" ? `${ws.range}" 射擊` : `${ws.range || 3}" 近戰`}): ${ws.attacks}A / ${ws.hit}+ / ${ws.wound}+ / 穿甲 ${ws.rend || "-"} / 傷害 ${ws.damage}</div>`;
        })
        .join("");
      const abils = (u.items || [])
        .filter((it) => it.type === "ability")
        .map((a) => `<div>★ <strong>${foundry.utils.escapeHTML(a.name)}</strong>：${a.system?.effect || ""}</div>`)
        .join("");
      return `<tr>
        <td><strong>${foundry.utils.escapeHTML(u.name)}</strong><br/>${roleBadges.join(" ")}<br/><small>底座：${foundry.utils.escapeHTML(s.base?.preset || "32mm")}</small></td>
        <td style="white-space:nowrap;">人數 <b>${s.models?.max ?? 1}</b><br/>移動 <b>${s.move}"</b>｜生命 <b>${s.woundsPerModel}</b><br/>豁免 <b>${saveStr}</b>｜控制 <b>${s.control}</b>${wardStr !== "-" ? `<br/>守護 <b>${wardStr}</b>` : ""}</td>
        <td>${weapons}${abils ? `<hr style="margin:4px 0;border:none;border-top:1px dashed #cbbba0;"/>${abils}` : ""}</td>
      </tr>`;
    })
    .join("");

  return `${JOURNAL_CSS_HEADER}
    <p><strong>所屬大陣營：</strong>${foundry.utils.escapeHTML(force.alliance)} ｜ <strong>陣營：</strong>${foundry.utils.escapeHTML(force.faction)}</p>
    <h2>一、陣營戰鬥特質 (Battle Traits)</h2>
    ${traits}
    ${regiments ? `<h2>二、編隊技能 (Regiment Abilities — 開戰前 2 選 1)</h2>${regiments}` : ""}
    ${enhancements ? `<h2>三、將領強化 (Enhancements — 開戰前 4 選 1)</h2>${enhancements}` : ""}
    <h2>四、先鋒軍固定單位編成與卷軸速查 (${(force.units || []).length} 單位)</h2>
    <table class="aos-j-table">
      <thead><tr><th style="width:26%;">單位與角色定位</th><th style="width:20%;">核心面板</th><th>武器與專屬技能</th></tr></thead>
      <tbody>${unitRows}</tbody>
    </table>
  `;
}

/**
 * Manages creation, updating, and opening of FVTT v14 JournalEntry Rulebooks & Faction Compendiums.
 */
export class RulesJournalManager {
  static async getOrCreateJournalFolder(name, color = "#6d4c1d") {
    let folder = game.folders?.find((f) => f.type === "JournalEntry" && f.name === name);
    if (!folder) {
      folder = await Folder.create({
        name,
        type: "JournalEntry",
        color
      });
    }
    return folder;
  }

  static async upsertJournal({ journalKey, name, folderId, pages, ownership = null }) {
    if (!game.user?.isGM || !globalThis.JournalEntry) return null;
    const observerLevel = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
    const targetOwnership = ownership || { default: observerLevel };
    let existing = game.journal?.find((j) => j.flags?.[SYSTEM_ID]?.journalKey === journalKey);

    if (existing) {
      const oldIds = existing.pages.map((p) => p.id);
      if (oldIds.length > 0) {
        await existing.deleteEmbeddedDocuments("JournalEntryPage", oldIds);
      }
      await existing.update({
        name,
        folder: folderId,
        ownership: targetOwnership,
        [`flags.${SYSTEM_ID}.version`]: JOURNAL_VERSION
      });
      await existing.createEmbeddedDocuments("JournalEntryPage", pages);
      return existing;
    }

    return JournalEntry.create({
      name,
      folder: folderId,
      ownership: targetOwnership,
      flags: {
        [SYSTEM_ID]: {
          journalKey,
          version: JOURNAL_VERSION
        }
      },
      pages
    });
  }

  /**
   * Ensure the copyright-clean Core Skirmish Rules & FVTT Operations Guide Journal exists in the World.
   */
  static async ensureCoreRulebook({ forceUpdate = false, openAfter = false } = {}) {
    if (!globalThis.game?.journal) return null;
    let existing = game.journal.find((j) => j.flags?.[SYSTEM_ID]?.journalKey === "core-rulebook");

    if (existing && !forceUpdate && existing.flags?.[SYSTEM_ID]?.version === JOURNAL_VERSION) {
      if (openAfter) existing.sheet?.render(true);
      return existing;
    }

    if (!game.user?.isGM) {
      if (existing && openAfter) existing.sheet?.render(true);
      return existing ?? null;
    }

    const folder = await RulesJournalManager.getOrCreateJournalFolder(
      "📖 先鋒戰棋規則與手冊 (Rules & Guides)",
      "#7c5a1a"
    );
    const pages = buildCoreRulebookPages();
    existing = await RulesJournalManager.upsertJournal({
      journalKey: "core-rulebook",
      name: "📖 先鋒戰棋核心規則與 FVTT 操作手冊",
      folderId: folder.id,
      pages
    });

    if (openAfter && existing) {
      existing.sheet?.render(true);
    }
    return existing;
  }

  /**
   * Write/update Expansion Battlepack Card Compendium Journals
   * and Alliance Faction Rulebooks into FVTT Journal Entries when a private Data Pack is loaded!
   */
  static async syncDataPackJournals(pack, { notify = false } = {}) {
    if (!game.user?.isGM || !pack || typeof pack !== "object" || !globalThis.JournalEntry) return;
    const fmt = globalThis.CONST?.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1;

    const folder = await RulesJournalManager.getOrCreateJournalFolder(
      "📚 先鋒軍牌組與全陣營規則大全",
      "#4c1d95"
    );

    // 1. Battlepack Card Compendium Journals (Twist Decks + 12 Battle Tactic/Command Cards)
    const battlepacks = pack.battlepacks || {};
    const twistDecks = pack.twistDecks || {};

    for (const [bpKey, bp] of Object.entries(battlepacks)) {
      const pages = [];
      let sort = 100000;

      if (bp.rulesSummaryHtml) {
        pages.push({
          name: `對戰計畫與特殊規則 — ${bp.label}`,
          type: "text",
          sort,
          title: { show: true, level: 1 },
          text: { format: fmt, content: `${JOURNAL_CSS_HEADER}${bp.rulesSummaryHtml}` }
        });
        sort += 100000;
      }

      for (const realmDef of bp.realms || []) {
        const cards = twistDecks[realmDef.id] || [];
        if (!cards.length) continue;
        const rows = cards
          .map(
            (c, idx) => `<tr>
              <td style="width:28%;"><strong>#${idx + 1} ${foundry.utils.escapeHTML(c.name)}</strong></td>
              <td>${foundry.utils.escapeHTML(c.summary)}</td>
            </tr>`
          )
          .join("");
        pages.push({
          name: `轉折卡 (6 張) — ${realmDef.label}`,
          type: "text",
          sort,
          title: { show: true, level: 1 },
          text: {
            format: fmt,
            content: `${JOURNAL_CSS_HEADER}
              <p>每戰鬥輪次開始、判定劣勢方 (Underdog) 後翻開 1 張並立即生效：</p>
              <table class="aos-j-table">
                <thead><tr><th>轉折卡名稱 Twist Card</th><th>完整規則與劣勢方加成</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>`
          }
        });
        sort += 100000;
      }

      if (Array.isArray(bp.tacticDeck) && bp.tacticDeck.length) {
        const rows = bp.tacticDeck
          .map(
            (c) => `<tr>
              <td style="width:8%;text-align:center;"><strong>#${c.number}</strong></td>
              <td style="width:44%;">
                <span class="aos-j-tag purple">戰術計分 +1 VP</span> <strong>${foundry.utils.escapeHTML(c.tacticTitle)}</strong>
                <div style="margin-top:4px;">${foundry.utils.escapeHTML(c.tacticText)}</div>
              </td>
              <td style="width:48%;">
                <span class="aos-j-tag orange">指揮 · ${foundry.utils.escapeHTML(c.commandTiming)}</span> <strong>${foundry.utils.escapeHTML(c.commandTitle)}</strong>
                <div style="margin-top:4px;">${foundry.utils.escapeHTML(c.commandText)}</div>
              </td>
            </tr>`
          )
          .join("");
        pages.push({
          name: `雙用途戰術與指揮卡 (12 張) — ${bp.label}`,
          type: "text",
          sort,
          title: { show: true, level: 1 },
          text: {
            format: fmt,
            content: `${JOURNAL_CSS_HEADER}
              <p>雙方玩家各持有一副相同的 12 張牌庫（手牌上限 3 張，上半部達成計 +1 VP 與下半部棄牌發動指揮二選一）：</p>
              <table class="aos-j-table">
                <thead><tr><th>編號</th><th>上半部：先鋒軍戰術 (Battle Tactic)</th><th>下半部：一次性指揮技能 (Command)</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>`
          }
        });
      }

      if (pages.length) {
        await RulesJournalManager.upsertJournal({
          journalKey: `battlepack-${bpKey}`,
          name: `🃏 卡牌與對戰計畫圖鑑：${bp.label}`,
          folderId: folder.id,
          pages
        });
      }
    }

    // 2. Alliance Faction Rulebook Journals (all registered forces grouped by Alliance)
    if (pack.forces && typeof pack.forces === "object") {
      const groups = [
        { key: "order", title: "⚡ 秩序陣營先鋒軍規則大全 (Order Forces)", match: (a) => a === "order" },
        { key: "chaos", title: "🔥 混沌陣營先鋒軍規則大全 (Chaos Forces)", match: (a) => a === "chaos" },
        {
          key: "death-destruction",
          title: "💀💥 死亡與毀滅先鋒軍規則大全 (Death & Destruction)",
          match: (a) => a === "death" || a === "destruction"
        }
      ];

      const forceList = Object.entries(pack.forces).map(([key, f]) => ({ key, ...f }));
      for (const grp of groups) {
        const matched = forceList.filter((f) => grp.match((f.alliance || "").toLowerCase()));
        if (!matched.length) continue;
        const pages = matched.map((f, idx) => ({
          name: f.folderName || f.faction || f.key,
          type: "text",
          sort: (idx + 1) * 100000,
          title: { show: true, level: 1 },
          text: {
            format: fmt,
            content: buildForceJournalHtml(f)
          }
        }));
        await RulesJournalManager.upsertJournal({
          journalKey: `factions-${grp.key}`,
          name: grp.title,
          folderId: folder.id,
          pages
        });
      }
    }

    if (notify) {
      ui.notifications?.info("已將核心規則書、雙賽季全套卡牌圖鑑與 31 支先鋒軍規則寫入 FVTT「📖 日誌 (Journal)」！");
    }
  }

  /**
   * Create/update a dedicated quick-reference Journal Entry for a single imported Spearhead Force.
   */
  static async createForceQuickJournal(force, { ownerUserId = null, privateToOwner = false } = {}) {
    if (!game.user?.isGM || !force || !globalThis.JournalEntry) return null;
    const fmt = globalThis.CONST?.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1;
    const isPrivate = Boolean(privateToOwner && ownerUserId);
    const ownerName = isPrivate ? globalThis.game?.users?.get?.(ownerUserId)?.name || "玩家" : "";
    const noneLevel = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.NONE ?? 0;
    const ownerLevel = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
    const folderName = isPrivate
      ? `📜 [${ownerName}] 私人參戰軍團規則卡`
      : "📜 本局參戰軍團規則卡 (Active Forces)";
    const folder = await RulesJournalManager.getOrCreateJournalFolder(
      folderName,
      force.color || "#1e3a8a"
    );
    return RulesJournalManager.upsertJournal({
      journalKey: isPrivate ? `active-force-${ownerUserId}-${force.key}` : `active-force-${force.key}`,
      name: isPrivate ? `📜 [${ownerName}] ${force.folderName}` : `📜 ${force.folderName}`,
      folderId: folder.id,
      ownership: isPrivate ? { default: noneLevel, [ownerUserId]: ownerLevel } : null,
      pages: [
        {
          name: `${force.folderName} — 戰鬥特質／編隊技能／將領強化`,
          type: "text",
          sort: 100000,
          title: { show: true, level: 1 },
          text: {
            format: fmt,
            content: buildForceJournalHtml(force)
          }
        }
      ]
    });
  }
}
