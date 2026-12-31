import { MM_PER_INCH, SPEARHEAD_BOARD, SYSTEM_ID } from "../constants.mjs";

const { DialogV2 } = foundry.applications.api;

/**
 * Official 5-Objective layout coordinates in inches on a 30" × 22.4" Spearhead Realm Battlefield.
 */
export const SPEARHEAD_OBJECTIVES_LAYOUT = [
  { num: 1, name: "目標點 #1 (西北 Flank)", xIn: 7.5, yIn: 5.6 },
  { num: 2, name: "目標點 #2 (東北 Flank)", xIn: 22.5, yIn: 5.6 },
  { num: 3, name: "目標點 #3 (中樞 Centre)", xIn: 15.0, yIn: 11.2 },
  { num: 4, name: "目標點 #4 (西南 Flank)", xIn: 7.5, yIn: 16.8 },
  { num: 5, name: "目標點 #5 (東南 Flank)", xIn: 22.5, yIn: 16.8 }
];

/**
 * One-click 30" × 22.4" Gridless Scene Generator (Volcanic & Verdant, Horizontal & Diagonal).
 */
export class BattlefieldGenerator {
  static async promptCreateScene() {
    if (!game.user.isGM) {
      ui.notifications.warn("僅限 GM 可建立新戰場場景！");
      return;
    }

    return DialogV2.wait({
      window: {
        title: "一鍵生成先鋒戰棋標準戰場 (30\" × 22.4\")",
        icon: "fa-solid fa-map"
      },
      position: { width: 480 },
      content: `
        <div class="aos-form-grid">
          <p class="aos-rule-hint">將自動建立無網格（Gridless, 100px = 1"）、關閉迷霧視線的 <strong>30" × 22.4"</strong> 標準先鋒戰場，並自動擺放 5 個附帶 3" 爭奪光環的 40mm 目標點與可拖曳的大型/小型地形！</p>
          <div class="form-group">
            <label>戰場名稱 Scene Name</label>
            <input type="text" name="sceneName" value="先鋒標準戰場 (30x22.4)" />
          </div>
          <div class="form-group">
            <label>選擇戰場環境面 Battlefield Side（由防守方選擇）</label>
            <select name="realm">
              <option value="aqshy">熔岩戰場 A (Volcanic — 熔岩玄武岩主題)</option>
              <option value="ghyran">翡翠戰場 B (Verdant — 翡翠森林遺跡主題)</option>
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
            同時生成雙方各 1 大 1 小先鋒軍地形 Token（共 4 塊地形供雙方擺放）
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
            await BattlefieldGenerator.generateScene({
              sceneName: f.sceneName.value.trim() || "Spearhead Battlefield",
              realm: f.realm.value,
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
    sceneName = "先鋒軍戰場 Spearhead",
    realm = "aqshy",
    deployment = "horizontal",
    spawnTerrain = true
  } = {}) {
    const ppi = SPEARHEAD_BOARD.pixelsPerInch; // 100 px = 1"
    const widthPx = Math.round(SPEARHEAD_BOARD.widthInches * ppi); // 3000
    const heightPx = Math.round(SPEARHEAD_BOARD.heightInches * ppi); // 2240
    const mapPath = `systems/${SYSTEM_ID}/assets/maps/${realm}-${deployment}.svg`;

    // 1. Ensure Objective & Terrain base Actors exist in a dedicated folder
    let utilFolder = game.folders.find((f) => f.type === "Actor" && f.name === "先鋒軍戰場物件 (Objectives & Terrain)");
    if (!utilFolder) {
      utilFolder = await Folder.create({
        name: "先鋒軍戰場物件 (Objectives & Terrain)",
        type: "Actor",
        color: "#7c5a1a"
      });
    }

    const objDiameterIn = Number((SPEARHEAD_BOARD.objectiveBaseMm / MM_PER_INCH).toFixed(3));
    const objRadiusPx = (objDiameterIn * ppi) / 2;

    const objectiveTokensData = [];
    for (const spec of SPEARHEAD_OBJECTIVES_LAYOUT) {
      let objActor = game.actors.find(
        (a) => a.type === "objective" && a.system.objectiveNumber === spec.num
      );
      if (!objActor) {
        objActor = await Actor.create({
          name: spec.name,
          type: "objective",
          folder: utilFolder.id,
          img: `systems/${SYSTEM_ID}/assets/icons/objective.svg`,
          system: {
            objectiveNumber: spec.num,
            realm,
            controlledBy: "none",
            baseMm: 40,
            contestRangeInches: 3
          }
        });
      }
      objectiveTokensData.push({
        name: spec.name,
        actorId: objActor.id,
        actorLink: false,
        img: `systems/${SYSTEM_ID}/assets/icons/objective.svg`,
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
        { name: "大型地形 (防守方 Large Terrain)", sizeCategory: "large", ownerSide: "defender", w: 6.5, h: 3.5, xIn: 4.5, yIn: 3.0, cover: true, obscuring: true, unstable: true },
        { name: "小型地形 (防守方 Small Terrain)", sizeCategory: "small", ownerSide: "defender", w: 4.0, h: 2.2, xIn: 25.5, yIn: 3.0, cover: true, obscuring: false, unstable: true },
        { name: "大型地形 (進攻方 Large Terrain)", sizeCategory: "large", ownerSide: "attacker", w: 6.5, h: 3.5, xIn: 25.5, yIn: 19.4, cover: true, obscuring: true, unstable: true },
        { name: "小型地形 (進攻方 Small Terrain)", sizeCategory: "small", ownerSide: "attacker", w: 4.0, h: 2.2, xIn: 4.5, yIn: 19.4, cover: true, obscuring: false, unstable: true }
      ];

      for (const ts of terrainSpecs) {
        let tActor = game.actors.find((a) => a.type === "terrain" && a.name === ts.name);
        if (!tActor) {
          tActor = await Actor.create({
            name: ts.name,
            type: "terrain",
            folder: utilFolder.id,
            img: `systems/${SYSTEM_ID}/assets/icons/terrain.svg`,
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
          img: `systems/${SYSTEM_ID}/assets/icons/terrain.svg`,
          width: ts.w,
          height: ts.h,
          x: Math.round(ts.xIn * ppi - (ts.w * ppi) / 2),
          y: Math.round(ts.yIn * ppi - (ts.h * ppi) / 2),
          displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
          disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL
        });
      }
    }

    // 2. Create the Gridless 30" × 22.4" Scene
    const scene = await Scene.create({
      name: sceneName,
      width: widthPx,
      height: heightPx,
      padding: 0.05,
      backgroundColor: realm === "ghyran" ? "#14261c" : "#261512",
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

    // Sync BattleState realm & deployment if registered
    if (game.settings.settings.has(`${SYSTEM_ID}.battleState`)) {
      const state = foundry.utils.deepClone(game.settings.get(SYSTEM_ID, "battleState"));
      state.realm = realm;
      state.deployment = deployment;
      await game.settings.set(SYSTEM_ID, "battleState", state);
    }

    await scene.view();
    ui.notifications.info(`已建立並開啟先鋒軍戰場【${scene.name}】（30" × 22.4"，5 個目標點已就位）！`);
    return scene;
  }
}
