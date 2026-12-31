import { MM_PER_INCH, SPEARHEAD_BOARD, SYSTEM_ID } from "../constants.mjs";
import { DataPackManager } from "./datapack-manager.mjs";
import { TableManager } from "./table-manager.mjs";

const { DialogV2 } = foundry.applications.api;

/**
 * Official 5-Objective layout coordinates in inches on a 30" × 22.4" Spearhead Realm Battlefield.
 */
export const SPEARHEAD_OBJECTIVES_LAYOUT = [
  { num: 1, defaultName: "目標點 #1 (西北祭壇 A)", xIn: 7.5, yIn: 5.6 },
  { num: 2, defaultName: "目標點 #2 (東北祭壇 B)", xIn: 22.5, yIn: 5.6 },
  { num: 3, defaultName: "目標點 #3 (中樞祭壇 C)", xIn: 15.0, yIn: 11.2 },
  { num: 4, defaultName: "目標點 #4 (西南祭壇 D)", xIn: 7.5, yIn: 16.8 },
  { num: 5, defaultName: "目標點 #5 (東南祭壇 E)", xIn: 22.5, yIn: 16.8 }
];

/**
 * One-click 30" × 22.4" Gridless Scene Generator supporting multi-season Battlepacks, Dais Objective Labels & Multi-Table Binding.
 */
export class BattlefieldGenerator {
  static async promptCreateScene({ defaultTableId = null } = {}) {
    if (!game.user.isGM) {
      ui.notifications.warn("僅限 GM 可建立新戰場場景！");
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

    const optionsHtml = realmOptions
      .map((o) => `<option value="${foundry.utils.escapeHTML(o.value)}">${foundry.utils.escapeHTML(o.label)}</option>`)
      .join("");

    const activeTid = defaultTableId || TableManager.getUserTableId();
    const tables = TableManager.getTablesList();
    const tableOptionsHtml =
      tables
        .map(
          (t) =>
            `<option value="${foundry.utils.escapeHTML(t.id)}" ${t.id === activeTid ? "selected" : ""}>🪑 綁定至：${foundry.utils.escapeHTML(t.name)}</option>`
        )
        .join("") + `<option value="new">➕ 自動新增一張新對戰桌次並綁定</option>`;

    return DialogV2.wait({
      window: {
        title: "一鍵生成先鋒戰棋標準戰場 (30\" × 22.4\")",
        icon: "fa-solid fa-map"
      },
      position: { width: 520 },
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
            <label>選擇對戰包與戰場環境面 Battlefield Side（由防守方選擇）</label>
            <select name="packRealm">
              ${optionsHtml}
            </select>
          </div>
          <div class="form-group">
            <label>選擇部署地圖 Deployment Map（由防守方選擇）</label>
            <select name="deployment">
              <option value="horizontal">水平部署 Horizontal（上下領土對峙，中央 6" 緩衝帶）</option>
              <option value="diagonal">對角線部署 Diagonal（斜角領土對峙，斜向 6" 緩衝帶）</option>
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
          label: "建立並切換至戰場 Generate Scene",
          icon: "fa-solid fa-wand-magic-sparkles",
          default: true,
          callback: async (event, button) => {
            const f = button.form.elements;
            const [battlepackId, realm] = (f.packRealm.value || "standard::aqshy").split("::");
            await BattlefieldGenerator.generateScene({
              tableId: f.tableId.value || "table-1",
              sceneName: f.sceneName.value.trim() || "Spearhead Battlefield",
              battlepackId,
              realm,
              deployment: f.deployment.value,
              spawnTerrain: f.spawnTerrain.checked
            });
          }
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
    deployment = "horizontal",
    spawnTerrain = true
  } = {}) {
    const bp = DataPackManager.getActiveBattlepack(battlepackId);
    const realmDef =
      (bp.realms || []).find((r) => r.id === realm) ||
      bp.realms?.[0] || { id: realm, mapTheme: "aqshy" };
    const mapVisualRealm =
      realmDef.mapTheme === "ghyran" || realm === "ghyran" || realm === "dolorum"
        ? "ghyran"
        : "aqshy";

    const ppi = SPEARHEAD_BOARD.pixelsPerInch; // 100 px = 1"
    const widthPx = Math.round(SPEARHEAD_BOARD.widthInches * ppi); // 3000
    const heightPx = Math.round(SPEARHEAD_BOARD.heightInches * ppi); // 2240
    const mapPath = `systems/${SYSTEM_ID}/assets/maps/${mapVisualRealm}-${deployment}.svg`;

    let utilFolder = game.folders.find(
      (f) => f.type === "Actor" && f.name === "先鋒軍戰場物件 (Objectives & Terrain)"
    );
    if (!utilFolder) {
      utilFolder = await Folder.create({
        name: "先鋒軍戰場物件 (Objectives & Terrain)",
        type: "Actor",
        color: "#7c5a1a"
      });
    }

    const objDiameterIn = Number((SPEARHEAD_BOARD.objectiveBaseMm / MM_PER_INCH).toFixed(3));
    const objRadiusPx = (objDiameterIn * ppi) / 2;
    const objectiveTexture = `systems/${SYSTEM_ID}/assets/icons/objective-marker.webp`;
    const terrainLargeTexture = `systems/${SYSTEM_ID}/assets/terrain/terrain-large.webp`;
    const terrainSmallTexture = `systems/${SYSTEM_ID}/assets/terrain/terrain-small.webp`;
    const terrainCryptTexture = `systems/${SYSTEM_ID}/assets/terrain/terrain-crypt.webp`;

    const objectiveTokensData = [];
    for (const spec of SPEARHEAD_OBJECTIVES_LAYOUT) {
      const objName = bp.objectiveNames?.[spec.num] || spec.defaultName;
      let objActor = game.actors.find(
        (a) => a.type === "objective" && a.system.objectiveNumber === spec.num
      );
      if (!objActor) {
        objActor = await Actor.create({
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
            baseMm: 40,
            contestRangeInches: 3
          }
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
        locked: true
      });
    }

    if (spawnTerrain) {
      const terrainSpecs = [
        { name: "大型地形 (防守方 Large Terrain)", sizeCategory: "large", ownerSide: "defender", w: 6.5, h: 3.5, xIn: 4.5, yIn: 3.0, cover: true, obscuring: true, unstable: true, tex: terrainLargeTexture },
        { name: "小型地形 (防守方 Small Terrain)", sizeCategory: "small", ownerSide: "defender", w: 4.0, h: 2.2, xIn: 25.5, yIn: 3.0, cover: true, obscuring: false, unstable: true, tex: terrainSmallTexture },
        { name: "大型地形 (進攻方 Large Terrain)", sizeCategory: "large", ownerSide: "attacker", w: 6.5, h: 3.5, xIn: 25.5, yIn: 19.4, cover: true, obscuring: true, unstable: true, tex: terrainLargeTexture },
        { name: "小型地形 (進攻方 Small Terrain)", sizeCategory: "small", ownerSide: "attacker", w: 4.0, h: 2.2, xIn: 4.5, yIn: 19.4, cover: true, obscuring: false, unstable: true, tex: terrainSmallTexture }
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
        let tActor = game.actors.find((a) => a.type === "terrain" && a.name === ts.name);
        if (!tActor) {
          tActor = await Actor.create({
            name: ts.name,
            type: "terrain",
            folder: utilFolder.id,
            img: ts.tex,
            prototypeToken: {
              texture: { src: ts.tex }
            },
            system: {
              sizeCategory: ts.sizeCategory,
              ownerSide: ts.ownerSide,
              cover: ts.cover,
              obscuring: ts.obscuring,
              unstable: ts.unstable,
              widthInches: ts.w,
              heightInches: ts.h
            }
          });
        }
        objectiveTokensData.push({
          name: ts.name,
          actorId: tActor.id,
          actorLink: false,
          texture: { src: ts.tex },
          width: ts.w,
          height: ts.h,
          x: Math.round(ts.xIn * ppi - (ts.w * ppi) / 2),
          y: Math.round(ts.yIn * ppi - (ts.h * ppi) / 2),
          displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
          disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL
        });
      }
    }

    const observerLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
    const preTbl = tableId !== "new" ? TableManager.getTable(tableId) : null;
    const prefix = preTbl ? `[${preTbl.name.split(" (")[0]}] ` : "";
    const finalSceneName = sceneName.startsWith("[") ? sceneName : `${prefix}${sceneName}`;

    const scene = await Scene.create({
      name: finalSceneName,
      navigation: true,
      ownership: { default: observerLevel },
      width: widthPx,
      height: heightPx,
      padding: 0.05,
      backgroundColor: mapVisualRealm === "ghyran" ? "#14261c" : "#261512",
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

    await scene.createEmbeddedDocuments("Token", objectiveTokensData);

    // Bind Scene to Table and grant multi-table navigation visibility
    const boundTableId = await TableManager.bindSceneToTable(scene, tableId);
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

    await TableManager.setMyActiveTable(boundTableId, { viewScene: true, notify: false });
    await scene.view();
    ui.notifications.info(
      `已建立並綁定【${boundTbl?.name || boundTableId}】戰場地圖「${scene.name}」（全玩家可獨立進入，不拉扯其他桌次）！`
    );
    return scene;
  }
}
