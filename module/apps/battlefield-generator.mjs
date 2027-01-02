import { MM_PER_INCH, SPEARHEAD_BOARD, SYSTEM_ID } from "../constants.mjs";
import { requestGM } from "../utils/player-actions.mjs";
import { DataPackManager } from "./datapack-manager.mjs";
import { TableManager } from "./table-manager.mjs";
import { show3DDice } from "../utils/integrations.mjs";
import { requestTrustedAction } from "../utils/trusted-actions.mjs";

const { DialogV2 } = foundry.applications.api;

/**
 * Official 5-Objective printed layout coordinates (inches) on 30" × 22.4" Spearhead Realm Battlefields.
 * Each objective in Spearhead is a printed 6" diameter circle (3" radius) — NOT 40mm + 3".
 * Source: physical Fire & Jade board measurements & Wahapedia deployment maps.
 */
export const SPEARHEAD_OBJECTIVE_DIAMETER_INCHES = 6.0;

export function getObjectivesLayoutForRealm(realm = "aqshy") {
  const r = String(realm || "aqshy").toLowerCase();
  if (r === "ghyran" || r === "dolorum") {
    // Ghyran (Green side): Center + (7.5", 3.5") + (22.5", 18.9") + both short edges midline (~2cm = 0.8" in)
    return [
      { num: 1, defaultName: "目標點 #1 (火龍祭壇 Vulcatrix)", xIn: 7.5, yIn: 3.5 },
      { num: 2, defaultName: "目標點 #2 (骷髏祭壇 Behemat)", xIn: 0.8, yIn: 11.2 },
      { num: 3, defaultName: "目標點 #3 (中樞巨龍 Dracothion)", xIn: 15.0, yIn: 11.2 },
      { num: 4, defaultName: "目標點 #4 (鳳凰祭壇 Ignax)", xIn: 29.2, yIn: 11.2 },
      { num: 5, defaultName: "目標點 #5 (大蛇祭壇 Nagendra)", xIn: 22.5, yIn: 18.9 }
    ];
  }
  // Aqshy (Red side): Center + corners (3.5" from long edges; 3.5" / 4.75" from short edges)
  return [
    { num: 1, defaultName: "目標點 #1 (火龍祭壇 Vulcatrix)", xIn: 3.5, yIn: 3.5 },
    { num: 2, defaultName: "目標點 #2 (骷髏祭壇 Behemat)", xIn: 25.25, yIn: 3.5 },
    { num: 3, defaultName: "目標點 #3 (中樞巨龍 Dracothion)", xIn: 15.0, yIn: 11.2 },
    { num: 4, defaultName: "目標點 #4 (鳳凰祭壇 Ignax)", xIn: 4.75, yIn: 18.9 },
    { num: 5, defaultName: "目標點 #5 (大蛇祭壇 Nagendra)", xIn: 26.5, yIn: 18.9 }
  ];
}

export const SPEARHEAD_OBJECTIVES_LAYOUT = getObjectivesLayoutForRealm("aqshy");

/**
 * Swappable 30" × 22.4" Battlefield Board / Battlemat Presets (100% original copyright-clean WebP textures).
 */
export const BATTLEMAT_BOARDS = [
  {
    id: "ash",
    label: "🔥 烈焰熔岩荒原 (Ash & Ember)",
    src: `systems/${SYSTEM_ID}/assets/maps/board-ash-wastes.webp`,
    bgColor: "#1f1210"
  },
  {
    id: "jade",
    label: "🌿 碧玉苔原古道 (Jade Highlands)",
    src: `systems/${SYSTEM_ID}/assets/maps/board-jade-ruins.webp`,
    bgColor: "#142218"
  },
  {
    id: "sand",
    label: "🏜️ 黃沙古墓盆地 (Sand & Bone)",
    src: `systems/${SYSTEM_ID}/assets/maps/board-sand-dunes.webp`,
    bgColor: "#2d2316"
  },
  {
    id: "frost",
    label: "❄️ 寒霜碎石凍土 (Frozen Slate)",
    src: `systems/${SYSTEM_ID}/assets/maps/board-frost-stone.webp`,
    bgColor: "#18212b"
  },
  {
    id: "svg-auto",
    label: "📐 極簡戰術線框圖 (SVG 部署分區)",
    src: null,
    bgColor: "#1d1a16"
  }
];

/**
 * Resolve default scenic board preset ID for a given battlepack/realm.
 */
export function getDefaultBoardIdForRealm(realmId = "aqshy", mapTheme = "") {
  const r = String(realmId || "").toLowerCase();
  const t = String(mapTheme || "").toLowerCase();
  if (r.includes("ossia") || r.includes("sand") || r.includes("bone") || r.includes("shyish")) {
    return "sand";
  }
  if (t === "ghyran" || r.includes("ghyran") || r.includes("jade") || r.includes("dolorum")) {
    return "jade";
  }
  if (r.includes("frost") || r.includes("ice")) return "frost";
  return "ash";
}

/**
 * One-click 30" × 22.4" Gridless Scene Generator supporting multi-season Battlepacks, Dais Objective Labels, Swappable Battlemat Boards & Multi-Table Binding.
 */
export class BattlefieldGenerator {
  static resolveBoardSrc(boardId, mapVisualRealm = "aqshy", deployment = "horizontal") {
    const preset = BATTLEMAT_BOARDS.find((b) => b.id === boardId);
    if (preset && preset.src) {
      return { src: preset.src, bgColor: preset.bgColor, label: preset.label };
    }
    return {
      src: `systems/${SYSTEM_ID}/assets/maps/${mapVisualRealm}-${deployment}.svg`,
      bgColor: mapVisualRealm === "ghyran" ? "#14261c" : "#261512",
      label: "極簡戰術線框圖"
    };
  }

  /**
   * Read the active Scene background image path (FVTT v14 embedded Level first, v13 top-level fallback).
   */
  static getSceneBackgroundSrc(scene) {
    if (!scene) return "";
    try {
      const levels = scene.levels;
      if (levels && levels.size > 0) {
        const activeLvl =
          (globalThis.canvas?.level?.id && levels.get?.(globalThis.canvas.level.id)) ||
          (scene.initialLevel && levels.get?.(scene.initialLevel)) ||
          Array.from(levels.values?.() ?? levels)[0];
        if (activeLvl?.background?.src) return activeLvl.background.src;
      }
    } catch {
      // Fallback to top-level field
    }
    return scene.background?.src || "";
  }

  /**
   * Write a battlemat background image & color to a Scene with full FVTT v14 Scene Levels + v13 compatibility.
   */
  static async applySceneBackground(scene, src, bgColor = "#1f1210") {
    if (!scene || !src) return false;
    try {
      await scene.update({
        "background.src": src,
        backgroundColor: bgColor
      });
    } catch (err) {
      console.warn("[aos-spearhead] top-level scene background update failed:", err);
    }

    // FVTT v14 moved scene backgrounds onto embedded Level documents (`scene.levels`).
    const levels = scene.levels;
    if (levels && levels.size > 0 && typeof scene.updateEmbeddedDocuments === "function") {
      try {
        const levelList = Array.from(levels.values?.() ?? levels);
        const updates = levelList
          .filter((lvl) => lvl?.id)
          .map((lvl) => ({
            _id: lvl.id,
            "background.src": src
          }));
        if (updates.length) {
          await scene.updateEmbeddedDocuments("Level", updates);
        }
      } catch (err) {
        console.warn("[aos-spearhead] FVTT v14 Level background update failed:", err);
      }
    }
    return true;
  }

  /**
   * Live-swap the currently viewed Scene's background battlemat board in one click (no tokens moved/deleted).
   */
  static async switchCurrentSceneBoard(boardId, { scene = null } = {}) {
    const targetScene = scene || globalThis.canvas?.scene;
    if (!targetScene) {
      globalThis.ui?.notifications?.warn?.("請先開啟一張戰場場景！");
      return false;
    }
    if (!globalThis.game?.user?.isGM) {
      return requestGM("switchSceneBoard", { boardId, sceneId: targetScene.id });
    }
    const preset = BATTLEMAT_BOARDS.find((b) => b.id === boardId);
    let deployment = "horizontal";
    try {
      const { BattleTrackerApp } = await import("./battle-tracker.mjs");
      deployment = BattleTrackerApp.getState()?.deployment || "horizontal";
    } catch {
      deployment = "horizontal";
    }
    const resolved =
      preset && preset.src
        ? { src: preset.src, bgColor: preset.bgColor, label: preset.label }
        : BattlefieldGenerator.resolveBoardSrc("svg-auto", "aqshy", deployment);

    await BattlefieldGenerator.applySceneBackground(targetScene, resolved.src, resolved.bgColor);
    globalThis.ui?.notifications?.info?.(`已切換本場戰場底板為【${resolved.label}】！`);
    globalThis.Hooks?.callAll?.("aosBattleStateChanged");
    return true;
  }

  static async promptCreateScene({ defaultTableId = null } = {}) {
    if (!game.user?.isGM && !game.user?.isTrusted) {
      ui.notifications.warn("僅限 GM 或受信玩家（Trusted Player）可建立新戰場場景！");
      return;
    }

    const battlepacks = DataPackManager.getActiveBattlepacks();
    const realmOptions = [];
    for (const bp of Object.values(battlepacks)) {
      for (const r of bp.realms || []) {
        realmOptions.push({
          value: `${bp.id}::${r.id}`,
          label: `${bp.label} — ${r.label}`
        });
      }
    }

    const optionsHtml =
      `<option value="random" selected>🎲 擲骰隨機決定戰場環境面（建立時自動擲骰）</option>` +
      realmOptions
        .map((o) => `<option value="${foundry.utils.escapeHTML(o.value)}">${foundry.utils.escapeHTML(o.label)}</option>`)
        .join("");

    const boardOptionsHtml =
      `<option value="auto">自動依界域搭配高畫質底板（推薦）</option>` +
      BATTLEMAT_BOARDS.map(
        (b) => `<option value="${foundry.utils.escapeHTML(b.id)}">${foundry.utils.escapeHTML(b.label)}</option>`
      ).join("");

    const activeTid = defaultTableId || TableManager.getUserTableId();
    const tables = TableManager.getTablesList();
    const tableOptionsHtml =
      tables
        .map(
          (t) =>
            `<option value="${foundry.utils.escapeHTML(t.id)}" ${t.id === activeTid ? "selected" : ""}>🪑 綁定至：${foundry.utils.escapeHTML(t.name)}</option>`
        )
        .join("") + `<option value="new">➕ 自動新增一張新對戰桌次並綁定</option>`;

    const runCreateWithOptionalRoll = async (form, forceRoll = false) => {
      const f = form.elements;
      const targetTableId = f.tableId.value || "table-1";
      const sceneName = f.sceneName.value.trim() || "Spearhead Battlefield";
      const boardId = f.boardId.value || "auto";
      const spawnTerrain = f.spawnTerrain.checked;

      let chosenPackRealm = f.packRealm.value || "random";
      let chosenDeploy = f.deployment.value || "random";
      const rollLogs = [];

      if ((forceRoll || chosenPackRealm === "random") && realmOptions.length > 0) {
        const dieSides = Math.max(2, realmOptions.length);
        const rRealm = await new foundry.dice.Roll(`1d${dieSides}`).evaluate();
        await show3DDice(rRealm);
        const idx = Math.max(0, Math.min(realmOptions.length - 1, (rRealm.total || 1) - 1));
        chosenPackRealm = realmOptions[idx].value;
        rollLogs.push(`戰場環境面：擲出 <strong>${rRealm.total}</strong> / 1D${dieSides} → <strong>${foundry.utils.escapeHTML(realmOptions[idx].label)}</strong>`);
      }

      if (forceRoll || chosenDeploy === "random") {
        const rDep = await new foundry.dice.Roll("1d6").evaluate();
        await show3DDice(rDep);
        chosenDeploy = rDep.total % 2 === 1 ? "horizontal" : "diagonal";
        const depLabel = chosenDeploy === "horizontal" ? "對邊部署 Horizontal" : "斜邊部署 Diagonal";
        rollLogs.push(`部署方式：擲出 <strong>${rDep.total}</strong> / 1D6（單數對邊／雙數斜邊）→ <strong>${depLabel}</strong>`);
      }

      const [battlepackId, realm] = (chosenPackRealm || "standard::aqshy").split("::");
      const pickedLabel = realmOptions.find((o) => o.value === chosenPackRealm)?.label || `${battlepackId} — ${realm}`;

      if (rollLogs.length > 0) {
        await ChatMessage.create({
          speaker: ChatMessage.getSpeaker({ alias: "戰場擲骰系統" }),
          flags: {
            [SYSTEM_ID]: {
              tableId: targetTableId === "new" ? activeTid : targetTableId,
              msgType: "system"
            }
          },
          content: `
            <div class="aos-chat-card">
              <div class="aos-card-hdr" style="background:linear-gradient(90deg,#5b3a17,#2b1c0e);">
                <i class="fa-solid fa-dice"></i> 戰場擲骰決定結果
              </div>
              <div class="aos-card-body">
                ${rollLogs.map((l) => `<p style="margin:3px 0;">${l}</p>`).join("")}
                <p style="margin:6px 0 0;font-size:11px;color:#5b503f;">※ 開局完成兩方就位後，仍可在「先後攻擲骰」流程中調整或重選。</p>
              </div>
            </div>
          `
        });
        ui.notifications.info(`🎲 擲骰決定戰場：${pickedLabel}`);
      }

      if (!game.user.isGM) {
        // Not awaited: the dialog closes right away while the GM client builds the scene.
        requestTrustedAction("trustedCreateBattlefield", {
          options: {
            tableId: targetTableId,
            sceneName,
            battlepackId,
            realm,
            boardId,
            deployment: chosenDeploy === "diagonal" ? "diagonal" : "horizontal",
            spawnTerrain
          }
        }).then(async (res) => {
          if (!res) return;
          ui.notifications.info(`✅ 已建立你的私人戰場「${res.name}」（僅你與 GM 看得到）！`);
          await game.scenes.get(res.sceneId)?.view();
        });
        ui.notifications.info(
          `已送出私人戰場生成請求「${sceneName}」給 GM！建立完成後僅你與 GM 看得到。`
        );
        return;
      }

      await BattlefieldGenerator.generateScene({
        tableId: targetTableId,
        sceneName,
        battlepackId,
        realm,
        boardId,
        deployment: chosenDeploy === "diagonal" ? "diagonal" : "horizontal",
        spawnTerrain
      });
    };

    return DialogV2.wait({
      window: {
        title: "一鍵生成先鋒戰棋標準戰場 (30\" × 22.4\")",
        icon: "fa-solid fa-map"
      },
      position: { width: 540 },
      content: `
        <div class="aos-form-grid">
          <p class="aos-rule-hint">將自動建立無網格（Gridless, 100px = 1"）、開啟<strong>全玩家獨立進入權限（多桌玩家可同時待在不同地圖互不拉扯）</strong>的 <strong>30" × 22.4"</strong> 標準戰場，並標示各祭壇目標點與地形！</p>
          <div class="form-group">
            <label>所屬對戰桌次 Assigned Table（分桌擲骰與戰局獨立）</label>
            <select name="tableId">
              ${tableOptionsHtml}
            </select>
          </div>
          <div class="form-group">
            <label>戰場名稱 Scene Name</label>
            <input type="text" name="sceneName" value="先鋒標準戰場 (30x22.4)" />
          </div>
          <div class="form-group">
            <label>選擇對戰包與戰場環境面 Battlefield Side（預設擲骰隨機，亦可手動指定）</label>
            <select name="packRealm">
              ${optionsHtml}
            </select>
          </div>
          <div class="form-group">
            <label>選擇戰場底板風格 Battlemat Board（建好後仍可在頂部隨時切換！）</label>
            <select name="boardId">
              ${boardOptionsHtml}
            </select>
          </div>
          <div class="form-group">
            <label>預設部署方式 Deployment（可擲骰隨機或開局決定先後攻時切換對邊／斜邊）</label>
            <select name="deployment">
              <option value="random" selected>🎲 擲骰隨機決定部署方式（1D6：單數對邊／雙數斜邊）</option>
              <option value="horizontal">對邊部署 Horizontal（上下領土對峙，距中線單邊 6"／總寬 12" 緩衝帶）</option>
              <option value="diagonal">斜邊部署 Diagonal（斜角領土對峙，斜向單邊 6"／總寬 12" 緩衝帶）</option>
            </select>
          </div>
          <label style="display:flex;align-items:center;gap:6px;margin-top:6px;">
            <input type="checkbox" name="spawnTerrain" checked />
            同時生成雙方各 1 大 1 小先鋒軍地形 Token（共 4 塊地形供雙方依規則擺放）
          </label>
        </div>
      `,
      buttons: [
        {
          action: "create",
          label: "建立並切換至戰場",
          icon: "fa-solid fa-wand-magic-sparkles",
          default: true,
          callback: async (event, button) => runCreateWithOptionalRoll(button.form, false)
        },
        {
          action: "rollCreate",
          label: "🎲 全部擲骰隨機建立",
          icon: "fa-solid fa-dice",
          callback: async (event, button) => runCreateWithOptionalRoll(button.form, true)
        },
        {
          action: "cancel",
          label: "取消"
        }
      ]
    });
  }

  static async generateScene({
    tableId = "table-1",
    sceneName = "先鋒軍戰場 Spearhead",
    battlepackId = null,
    realm = "aqshy",
    boardId = "auto",
    deployment = "horizontal",
    spawnTerrain = true,
    ownerUserId = null,
    privateToOwner = false
  } = {}) {
    const isPrivate = Boolean(privateToOwner && ownerUserId);
    const ownerName = isPrivate ? globalThis.game?.users?.get?.(ownerUserId)?.name || "玩家" : "";
    const noneLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS?.NONE ?? 0;
    const ownerLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
    const observerLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
    const sceneOwnership = isPrivate
      ? { default: noneLevel, [ownerUserId]: ownerLevel }
      : { default: observerLevel };

    const bp = DataPackManager.getActiveBattlepack(battlepackId);
    const realmDef =
      (bp.realms || []).find((r) => r.id === realm) ||
      bp.realms?.[0] || { id: realm, mapTheme: "aqshy" };
    const mapVisualRealm =
      realmDef.mapTheme === "ghyran" || realm === "ghyran" || realm === "dolorum"
        ? "ghyran"
        : "aqshy";

    const effectiveBoardId =
      !boardId || boardId === "auto"
        ? getDefaultBoardIdForRealm(realm, realmDef.mapTheme)
        : boardId;
    const boardSpec = BattlefieldGenerator.resolveBoardSrc(
      effectiveBoardId,
      mapVisualRealm,
      deployment
    );

    const ppi = SPEARHEAD_BOARD.pixelsPerInch; // 100 px = 1"
    const widthPx = Math.round(SPEARHEAD_BOARD.widthInches * ppi); // 3000
    const heightPx = Math.round(SPEARHEAD_BOARD.heightInches * ppi); // 2240
    const mapPath = boardSpec.src;

    const utilFolderName = isPrivate
      ? `[${ownerName}] 先鋒軍戰場物件 (Objectives & Terrain)`
      : "先鋒軍戰場物件 (Objectives & Terrain)";
    let utilFolder = game.folders.find(
      (f) => f.type === "Actor" && f.name === utilFolderName
    );
    if (!utilFolder) {
      utilFolder = await Folder.create({
        name: utilFolderName,
        type: "Actor",
        color: "#7c5a1a"
      });
    }

    const objDiameterIn = SPEARHEAD_OBJECTIVE_DIAMETER_INCHES; // Exact 6.0" printed Spearhead objective circle (3" radius)
    const objRadiusPx = (objDiameterIn * ppi) / 2;
    const objectiveTexture = `systems/${SYSTEM_ID}/assets/icons/objective-marker.webp`;
    const terrainLargeTexture = `systems/${SYSTEM_ID}/assets/terrain/terrain-large.webp`;
    const terrainSmallTexture = `systems/${SYSTEM_ID}/assets/terrain/terrain-small.webp`;
    const terrainCryptTexture = `systems/${SYSTEM_ID}/assets/terrain/terrain-crypt.webp`;
    const activeObjectivesLayout = getObjectivesLayoutForRealm(mapVisualRealm);
    const hasObscuringTerrain = battlepackId !== "city_of_ash" && bp.id !== "city_of_ash";

    const objectiveTokensData = [];
    for (const spec of activeObjectivesLayout) {
      const objName = bp.objectiveNames?.[spec.num] || spec.defaultName;
      let objActor = game.actors.find(
        (a) =>
          a.type === "objective" &&
          a.system.objectiveNumber === spec.num &&
          a.folder?.id === utilFolder.id
      );
      if (!objActor) {
        const objData = {
          name: objName,
          type: "objective",
          folder: utilFolder.id,
          img: objectiveTexture,
          prototypeToken: {
            texture: { src: objectiveTexture }
          },
          system: {
            objectiveNumber: spec.num,
            realm: mapVisualRealm,
            controlledBy: "none",
            baseMm: 152.4,
            contestRangeInches: 0
          }
        };
        if (isPrivate) objData.ownership = sceneOwnership;
        objActor = await Actor.create(objData);
      } else {
        await objActor.update({
          name: objName,
          img: objectiveTexture,
          "prototypeToken.texture.src": objectiveTexture,
          "system.realm": mapVisualRealm,
          "system.baseMm": 152.4,
          "system.contestRangeInches": 0
        });
      }
      objectiveTokensData.push({
        name: objName,
        actorId: objActor.id,
        actorLink: false,
        texture: { src: objectiveTexture },
        width: objDiameterIn,
        height: objDiameterIn,
        x: Math.round(spec.xIn * ppi - objRadiusPx),
        y: Math.round(spec.yIn * ppi - objRadiusPx),
        displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS,
        disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
        sort: -1000,
        elevation: 0,
        locked: true
      });
    }

    if (spawnTerrain) {
      const terrainSpecs =
        deployment === "horizontal"
          ? mapVisualRealm === "ghyran"
            ? [
                { name: "大型 L 型地形 (防守方 Large Terrain)", sizeCategory: "large", ownerSide: "defender", w: 6.1, h: 1.6, xIn: 7.2, yIn: 14.0, rot: 90, cover: true, obscuring: hasObscuringTerrain, unstable: true, tex: terrainLargeTexture },
                { name: "小型地形 (防守方 Small Terrain)", sizeCategory: "small", ownerSide: "defender", w: 3.1, h: 1.25, xIn: 3.2, yIn: 5.2, rot: 90, cover: true, obscuring: false, unstable: true, tex: terrainSmallTexture },
                { name: "大型 L 型地形 (進攻方 Large Terrain)", sizeCategory: "large", ownerSide: "attacker", w: 6.1, h: 1.6, xIn: 22.8, yIn: 8.4, rot: 270, cover: true, obscuring: hasObscuringTerrain, unstable: true, tex: terrainLargeTexture },
                { name: "小型地形 (進攻方 Small Terrain)", sizeCategory: "small", ownerSide: "attacker", w: 3.1, h: 1.25, xIn: 26.8, yIn: 17.2, rot: 270, cover: true, obscuring: false, unstable: true, tex: terrainSmallTexture }
              ]
            : [
                { name: "大型 L 型地形 (防守方 Large Terrain)", sizeCategory: "large", ownerSide: "defender", w: 6.1, h: 1.6, xIn: 5.8, yIn: 11.2, rot: 90, cover: true, obscuring: hasObscuringTerrain, unstable: true, tex: terrainLargeTexture },
                { name: "小型地形 (防守方 Small Terrain)", sizeCategory: "small", ownerSide: "defender", w: 3.1, h: 1.25, xIn: 8.1, yIn: 4.8, rot: 90, cover: true, obscuring: false, unstable: true, tex: terrainSmallTexture },
                { name: "大型 L 型地形 (進攻方 Large Terrain)", sizeCategory: "large", ownerSide: "attacker", w: 6.1, h: 1.6, xIn: 24.2, yIn: 11.2, rot: 270, cover: true, obscuring: hasObscuringTerrain, unstable: true, tex: terrainLargeTexture },
                { name: "小型地形 (進攻方 Small Terrain)", sizeCategory: "small", ownerSide: "attacker", w: 3.1, h: 1.25, xIn: 21.9, yIn: 17.6, rot: 270, cover: true, obscuring: false, unstable: true, tex: terrainSmallTexture }
              ]
          : [
              { name: "大型 L 型地形 (防守方 Large Terrain)", sizeCategory: "large", ownerSide: "defender", w: 6.1, h: 1.6, xIn: 11.2, yIn: 6.0, rot: 0, cover: true, obscuring: hasObscuringTerrain, unstable: true, tex: terrainLargeTexture },
              { name: "小型地形 (防守方 Small Terrain)", sizeCategory: "small", ownerSide: "defender", w: 3.1, h: 1.25, xIn: 19.6, yIn: 6.2, rot: 0, cover: true, obscuring: false, unstable: true, tex: terrainSmallTexture },
              { name: "大型 L 型地形 (進攻方 Large Terrain)", sizeCategory: "large", ownerSide: "attacker", w: 6.1, h: 1.6, xIn: 18.8, yIn: 16.4, rot: 180, cover: true, obscuring: hasObscuringTerrain, unstable: true, tex: terrainLargeTexture },
              { name: "小型地形 (進攻方 Small Terrain)", sizeCategory: "small", ownerSide: "attacker", w: 3.1, h: 1.25, xIn: 10.4, yIn: 16.2, rot: 180, cover: true, obscuring: false, unstable: true, tex: terrainSmallTexture }
            ];

      if (realm === "ossia") {
        terrainSpecs.push({
          name: "神秘大型地形：鮮血地穴 (Crypt of Blood · Unholy)",
          sizeCategory: "large",
          ownerSide: "neutral",
          w: 4.5,
          h: 3.0,
          xIn: 15.0,
          yIn: 11.2,
          cover: true,
          obscuring: false,
          unstable: true,
          tex: terrainCryptTexture
        });
      }

      for (const ts of terrainSpecs) {
        let tActor = game.actors.find(
          (a) =>
            a.type === "terrain" &&
            a.name === ts.name &&
            a.folder?.id === utilFolder.id
        );
        if (!tActor) {
          const tData = {
            name: ts.name,
            type: "terrain",
            folder: utilFolder.id,
            img: ts.tex,
            prototypeToken: {
              texture: { src: ts.tex }
            },
            ownership: isPrivate ? sceneOwnership : { default: ownerLevel },
            system: {
              sizeCategory: ts.sizeCategory,
              ownerSide: ts.ownerSide,
              cover: ts.cover,
              obscuring: ts.obscuring,
              unstable: ts.unstable,
              widthInches: ts.w,
              heightInches: ts.h
            }
          };
          tActor = await Actor.create(tData);
        } else {
          const tUpd = {
            img: ts.tex,
            "prototypeToken.texture.src": ts.tex,
            "system.sizeCategory": ts.sizeCategory,
            "system.cover": ts.cover,
            "system.obscuring": ts.obscuring,
            "system.unstable": ts.unstable,
            "system.widthInches": ts.w,
            "system.heightInches": ts.h
          };
          if (!isPrivate) tUpd["ownership.default"] = ownerLevel;
          await tActor.update(tUpd);
        }
        objectiveTokensData.push({
          name: ts.name,
          actorId: tActor.id,
          actorLink: false,
          texture: { src: ts.tex },
          width: ts.w,
          height: ts.h,
          rotation: ts.rot ?? 0,
          x: Math.round(ts.xIn * ppi - (ts.w * ppi) / 2),
          y: Math.round(ts.yIn * ppi - (ts.h * ppi) / 2),
          displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
          disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
          sort: 500,
          elevation: 0,
          locked: false
        });
      }
    }

    const preTbl = tableId !== "new" ? TableManager.getTable(tableId) : null;
    const prefix = preTbl ? `[${preTbl.name.split(" (")[0]}] ` : "";
    const finalSceneName = sceneName.startsWith("[") ? sceneName : `${prefix}${sceneName}`;

    const scene = await Scene.create({
      name: finalSceneName,
      navigation: true,
      ownership: sceneOwnership,
      width: widthPx,
      height: heightPx,
      padding: 0,
      backgroundColor: boardSpec.bgColor,
      background: {
        src: mapPath
      },
      grid: {
        type: CONST.GRID_TYPES.GRIDLESS,
        size: ppi,
        distance: 1,
        units: "\""
      },
      tokenVision: false,
      fog: {
        exploration: false
      }
    });

    // Ensure FVTT v14 embedded Level document receives the background texture immediately
    await BattlefieldGenerator.applySceneBackground(scene, mapPath, boardSpec.bgColor);

    await scene.createEmbeddedDocuments("Token", objectiveTokensData);

    // Bind Scene to Table while preserving private ownership when created by a Trusted Player
    const boundTableId = await TableManager.bindSceneToTable(scene, tableId, {
      preserveOwnership: isPrivate
    });
    const boundTbl = TableManager.getTable(boundTableId);
    if (tableId === "new" && boundTbl) {
      await scene.update({
        name: `[${boundTbl.name.split(" (")[0]}] ${sceneName}`
      });
    }

    // Sync that specific Table's BattleTracker state!
    const { BattleTrackerApp } = await import("./battle-tracker.mjs");
    await BattleTrackerApp.updateState((s) => {
      s.battlepackId = bp.id;
      s.realm = realm;
      s.deployment = deployment;
    }, boundTableId);

    if (!isPrivate) {
      await TableManager.setMyActiveTable(boundTableId, { viewScene: true, notify: false });
      await scene.view();
      ui.notifications.info(
        `已建立並綁定【${boundTbl?.name || boundTableId}】戰場地圖「${scene.name}」（全玩家可獨立進入，不拉扯其他桌次）！`
      );
    } else {
      ui.notifications.info(
        `🔒 已替受信玩家【${ownerName}】建立私人戰場「${scene.name}」（僅該玩家與 GM 可見）！`
      );
    }
    return scene;
  }
}
