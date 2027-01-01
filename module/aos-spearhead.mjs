import { formatKeywordZh, registerKeywordTranslations, SYSTEM_ID } from "./constants.mjs";
import {
  getKeywordDescription,
  highlightKeywordsInHtml,
  KeywordTooltips
} from "./utils/keyword-tooltips.mjs";
import { StatusMarkers } from "./utils/status-markers.mjs";
import { ObjectiveDataModel, TerrainDataModel, UnitDataModel } from "./data/actor-models.mjs";
import {
  AbilityDataModel,
  TacticCardDataModel,
  TwistCardDataModel,
  WeaponDataModel
} from "./data/item-models.mjs";
import { AosActor } from "./documents/actor.mjs";
import { AosItem } from "./documents/item.mjs";
import { AosActorSheet } from "./sheets/actor-sheet.mjs";
import { AosItemSheet } from "./sheets/item-sheet.mjs";
import { AttackFlow } from "./dice/attack-flow.mjs";
import { TokenAuras } from "./canvas/auras.mjs";
import { DeploymentOverlay } from "./canvas/deployment-overlay.mjs";
import { SquadDropManager } from "./canvas/squad-drop.mjs";
import { createAosTokenClass, TokenMoveLimiter } from "./canvas/move-limiter.mjs";
import { promptMeasureSelectedToTarget } from "./canvas/measurement.mjs";
import { BattlefieldGenerator } from "./apps/battlefield-generator.mjs";
import { BattleTrackerApp, createInitialBattleState } from "./apps/battle-tracker.mjs";
import { DataPackManager } from "./apps/datapack-manager.mjs";
import { RulesJournalManager } from "./apps/rules-journal.mjs";
import {
  createDefaultTablesConfig,
  TableManager,
  TableManagerApp
} from "./apps/table-manager.mjs";
import { RoundPhaseHud } from "./apps/round-hud.mjs";
import { TabbedChatManager } from "./chat/chat-tabs.mjs";

/**
 * Ensure common comparison Handlebars helpers exist across all Foundry VTT v14 configurations.
 */
function registerHandlebarsHelpers() {
  const helpers = {
    eq: (a, b) => a === b,
    ne: (a, b) => a !== b,
    gt: (a, b) => Number(a) > Number(b),
    gte: (a, b) => Number(a) >= Number(b),
    lt: (a, b) => Number(a) < Number(b),
    lte: (a, b) => Number(a) <= Number(b),
    and: (a, b) => Boolean(a && b),
    or: (a, b) => Boolean(a || b),
    kwZh: (k) => formatKeywordZh(k),
    kwTip: (k) => getKeywordDescription(k),
    kwHighlight: (html) => new Handlebars.SafeString(highlightKeywordsInHtml(html))
  };
  for (const [name, fn] of Object.entries(helpers)) {
    if (!Handlebars.helpers[name]) {
      Handlebars.registerHelper(name, fn);
    }
  }
}

/* -------------------------------------------- */
/*  Foundry VTT v14 Initialization Hook         */
/* -------------------------------------------- */
Hooks.once("init", () => {
  console.log(`${SYSTEM_ID} | Initializing Spearhead Skirmish Wargame System (FVTT v14)`);

  // Expose public API for Companion Data Pack Modules & Macros
  game.aosSpearhead = {
    openTracker: (tableId) => BattleTrackerApp.open(tableId),
    openTableLobby: () => TableManagerApp.open(),
    setActiveTable: (tableId, opts) => TableManager.setMyActiveTable(tableId, opts),
    openDataPackManager: () => DataPackManager.open(),
    openRulesJournal: () => RulesJournalManager.ensureCoreRulebook({ openAfter: true }),
    syncRulesJournals: (pack, opts) =>
      pack
        ? RulesJournalManager.syncDataPackJournals(pack, opts)
        : RulesJournalManager.ensureCoreRulebook({ forceUpdate: true, openAfter: true }),
    registerDataPack: (pack, opts) => DataPackManager.registerDataPack(pack, opts),
    importForces: (keys, opts) => DataPackManager.importForces(keys, opts),
    generateBattlefield: (opts) =>
      opts ? BattlefieldGenerator.generateScene(opts) : BattlefieldGenerator.promptCreateScene(),
    measureDistance: () => promptMeasureSelectedToTarget(),
    toggleCombatAuras: () => TokenAuras.toggleGlobalCombatRange(),
    toggleMoveLimit: () => TokenMoveLimiter.toggleEnforcement(),
    registerKeywordTranslations: (map) => registerKeywordTranslations(map),
    formatKeywordZh: (k) => formatKeywordZh(k),
    registerKeywordGlossary: (entries) => KeywordTooltips.registerGlossary(entries),
    applyMarker: (actor, statusId, opts) => StatusMarkers.applyStatusMarker(actor, statusId, opts),
    removeMarker: (actor, statusId, opts) => StatusMarkers.removeStatusMarker(actor, statusId, opts),
    spawnToken: (tokenId, opts) => StatusMarkers.spawnTokenActorAndPlace(tokenId, opts)
  };

  // Register native Foundry status effects for Spearhead markers (Grudge Mark, Quarry, Strike-first/last, etc.)
  StatusMarkers.registerSpearheadStatusEffects();

  // Document & Canvas Placeable Classes
  CONFIG.Actor.documentClass = AosActor;
  CONFIG.Item.documentClass = AosItem;
  if (CONFIG.Token?.objectClass) {
    CONFIG.Token.objectClass = createAosTokenClass(CONFIG.Token.objectClass);
  }

  // TypeDataModels
  Object.assign(CONFIG.Actor.dataModels, {
    unit: UnitDataModel,
    objective: ObjectiveDataModel,
    terrain: TerrainDataModel
  });

  Object.assign(CONFIG.Item.dataModels, {
    weapon: WeaponDataModel,
    ability: AbilityDataModel,
    tacticCard: TacticCardDataModel,
    twistCard: TwistCardDataModel
  });

  // Trackable Token Resource Bars
  CONFIG.Actor.trackableAttributes = {
    unit: {
      bar: ["health", "models"],
      value: ["control", "move", "save"]
    }
  };

  // Register ApplicationV2 Document Sheets (FVTT v14 DocumentSheetConfig API)
  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(foundry.documents.Actor, SYSTEM_ID, AosActorSheet, {
    types: ["unit", "objective", "terrain"],
    makeDefault: true,
    label: "先鋒戰棋單位卡 (Unit Sheet)"
  });

  DocumentSheetConfig.registerSheet(foundry.documents.Item, SYSTEM_ID, AosItemSheet, {
    types: ["weapon", "ability", "tacticCard", "twistCard"],
    makeDefault: true,
    label: "武器 / 技能 / 卡牌設定 (Item Sheet)"
  });

  // Visible World Setting: Drag Movement Cap & Limit Ghost Silhouette
  game.settings.register(SYSTEM_ID, "enforceDragMoveLimit", {
    name: "拖曳移動力上限鎖定與極限虛影 (Enforce Drag Move Limit & Limit Ghost)",
    hint: "開啟後，畫布單次拖拉單位 Token 不可超過該單位的移動力（奔跑／衝鋒／推進時自動套用對應距離上限），並在極限距離處顯示底座與單位虛影提示。按住 Alt 鍵拖拉可暫時自由擺放（方便戰前部署）。",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      ui.controls?.render?.();
    }
  });

  // Register World Custom Decks Setting (populated by local JSON or private module)
  game.settings.register(SYSTEM_ID, "customDecks", {
    name: "Custom Twist & Tactic Decks",
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: () => {
      BattleTrackerApp.refreshIfOpen();
    }
  });

  // Register Multi-Table Registry Setting
  game.settings.register(SYSTEM_ID, "tablesConfig", {
    name: "Multi-Table Configuration",
    scope: "world",
    config: false,
    type: Object,
    default: createDefaultTablesConfig(),
    onChange: () => {
      TableManagerApp.refreshIfOpen();
      BattleTrackerApp.refreshIfOpen();
      TabbedChatManager.refreshAllChatViews();
    }
  });

  // Register Per-Table Independent Battle States Dictionary
  game.settings.register(SYSTEM_ID, "battleStatesByTable", {
    name: "Spearhead Battle States By Table",
    scope: "world",
    config: false,
    type: Object,
    default: {
      "table-1": createInitialBattleState(),
      "table-2": createInitialBattleState()
    },
    onChange: () => {
      BattleTrackerApp.refreshIfOpen();
      TableManagerApp.refreshIfOpen();
    }
  });

  // Legacy single-table setting preserved for seamless migration
  game.settings.register(SYSTEM_ID, "battleState", {
    name: "Spearhead Battle State (Legacy)",
    scope: "world",
    config: false,
    type: Object,
    default: createInitialBattleState()
  });

  registerHandlebarsHelpers();
  KeywordTooltips.register();
  TokenAuras.registerHooks();
  DeploymentOverlay.registerHooks();
  TokenMoveLimiter.registerHooks();
  SquadDropManager.registerHooks();
  TabbedChatManager.registerHooks();
  RoundPhaseHud.registerHooks();

  // Auto-highlight keywords in Rules Journals & Chat rule cards (Twist, Tactic, Abilities, etc.)
  const decorateJournal = (_app, html) => {
    const el = html instanceof HTMLElement ? html : html?.[0];
    if (!el) return;
    el.querySelectorAll(".journal-page-content, .aos-j-box, .aos-j-table").forEach((node) => {
      KeywordTooltips.decorateElement(node);
    });
  };
  Hooks.on("renderJournalEntryPageTextSheet", decorateJournal);
  Hooks.on("renderJournalPageSheet", decorateJournal);
  Hooks.on("renderJournalTextPageSheet", decorateJournal);
  Hooks.on("renderChatMessageHTML", (_msg, html) => {
    const el = html instanceof HTMLElement ? html : html?.[0];
    if (!el) return;
    el.querySelectorAll(".aos-card-body, .active-twist-box, .aos-ability-block").forEach((node) => {
      KeywordTooltips.decorateElement(node);
    });
  });

  // Notify companion modules that the API is ready for registration
  Hooks.callAll("aosSpearheadInit", game.aosSpearhead);
});

/* -------------------------------------------- */
/*  Scene Control Toolbar Buttons (FVTT v14)    */
/* -------------------------------------------- */
Hooks.on("getSceneControlButtons", (controls) => {
  const tokenTools = controls.tokens?.tools;
  if (!tokenTools) return;

  let nextOrder = Object.keys(tokenTools).length + 10;

  tokenTools.aosTableLobby = {
    name: "aosTableLobby",
    title: "AOS_SPEARHEAD.Controls.TableLobby",
    icon: "fa-solid fa-table-cells-large",
    order: nextOrder++,
    button: true,
    visible: true,
    onChange: () => {
      TableManagerApp.open();
    }
  };

  tokenTools.aosBattleTracker = {
    name: "aosBattleTracker",
    title: "AOS_SPEARHEAD.Controls.BattleTracker",
    icon: "fa-solid fa-chess-rook",
    order: nextOrder++,
    button: true,
    visible: true,
    onChange: () => {
      BattleTrackerApp.open();
    }
  };

  tokenTools.aosToggleRoundHud = {
    name: "aosToggleRoundHud",
    title: "顯示／隱藏頂部輪次與階段列 (Round & Phase HUD)",
    icon: "fa-solid fa-timeline",
    order: nextOrder++,
    toggle: true,
    active: !RoundPhaseHud.hidden,
    visible: true,
    onChange: () => {
      RoundPhaseHud.toggleVisibility();
    }
  };

  tokenTools.aosRulesJournal = {
    name: "aosRulesJournal",
    title: "AOS_SPEARHEAD.Controls.RulesJournal",
    icon: "fa-solid fa-book-open",
    order: nextOrder++,
    button: true,
    visible: true,
    onChange: () => {
      RulesJournalManager.ensureCoreRulebook({ openAfter: true });
    }
  };

  tokenTools.aosMeasureBase = {
    name: "aosMeasureBase",
    title: "AOS_SPEARHEAD.Controls.MeasureBaseToBase",
    icon: "fa-solid fa-ruler-horizontal",
    order: nextOrder++,
    button: true,
    visible: true,
    onChange: () => {
      promptMeasureSelectedToTarget();
    }
  };

  tokenTools.aosToggleMoveLimit = {
    name: "aosToggleMoveLimit",
    title: "AOS_SPEARHEAD.Controls.ToggleMoveLimit",
    icon: "fa-solid fa-shoe-prints",
    order: nextOrder++,
    toggle: true,
    active: TokenMoveLimiter.isEnforced(),
    visible: true,
    onChange: () => {
      TokenMoveLimiter.toggleEnforcement();
    }
  };

  tokenTools.aosToggleCombatAuras = {
    name: "aosToggleCombatAuras",
    title: "AOS_SPEARHEAD.Controls.ToggleCombatAuras",
    icon: "fa-solid fa-circle-radiation",
    order: nextOrder++,
    toggle: true,
    active: TokenAuras.globalShowCombatRange,
    visible: true,
    onChange: () => {
      TokenAuras.toggleGlobalCombatRange();
    }
  };

  tokenTools.aosGenerateBattlefield = {
    name: "aosGenerateBattlefield",
    title: "AOS_SPEARHEAD.Controls.GenerateBattlefield",
    icon: "fa-solid fa-map-location-dot",
    order: nextOrder++,
    button: true,
    visible: Boolean(game.user?.isGM || game.user?.isTrusted),
    onChange: () => {
      BattlefieldGenerator.promptCreateScene();
    }
  };

  tokenTools.aosDataPackManager = {
    name: "aosDataPackManager",
    title: "AOS_SPEARHEAD.Controls.DataPackManager",
    icon: "fa-solid fa-boxes-packing",
    order: nextOrder++,
    button: true,
    visible: Boolean(game.user?.isGM || game.user?.isTrusted),
    onChange: () => {
      DataPackManager.open();
    }
  };
});

/* -------------------------------------------- */
/*  Chat Cards & Canvas Selection Hooks         */
/* -------------------------------------------- */
Hooks.on("renderChatMessageHTML", (message, html) => {
  AttackFlow.bindChatListeners(message, html);
  BattleTrackerApp.bindRollOffListeners(message, html);
  StatusMarkers.bindChatListeners(message, html);

  const root = html instanceof HTMLElement ? html : html[0];
  root?.querySelectorAll("[data-aos-quickstart]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      const cmd = btn.dataset.aosQuickstart;
      if (cmd === "forces") DataPackManager.open();
      else if (cmd === "scene") BattlefieldGenerator.promptCreateScene();
      else if (cmd === "tracker") BattleTrackerApp.open();
      else if (cmd === "tables") TableManagerApp.open();
      else if (cmd === "rules") RulesJournalManager.ensureCoreRulebook({ openAfter: true });
    });
  });
});

Hooks.on("controlToken", () => {
  BattleTrackerApp.refreshIfOpen();
});

Hooks.on("aosTableChanged", () => {
  BattleTrackerApp.refreshIfOpen();
});

// Enforce permanent z-order layering at elevation 0 (never buried under the map!):
// Map (background) < Objectives (-1000) < Ground Units (0) < Terrain (500) < Flying Units (1000)
const isFlyingUnitActor = (actor) => {
  if (!actor || actor.type !== "unit") return false;
  const kws = actor.system?.keywords;
  if (Array.isArray(kws)) return kws.some((k) => /\bfly\b|飛行/i.test(String(k)));
  return /\bfly\b|飛行/i.test(String(kws || ""));
};

Hooks.on("preCreateToken", (tokenDoc) => {
  const actor = tokenDoc.actor;
  const type = actor?.type;
  if (type === "objective") {
    tokenDoc.updateSource({ sort: -1000, elevation: 0 });
  } else if (type === "terrain") {
    tokenDoc.updateSource({ sort: 500, elevation: 0 });
  } else if (type === "unit") {
    const wantSort = isFlyingUnitActor(actor) ? 1000 : 0;
    tokenDoc.updateSource({ sort: wantSort, elevation: 0 });
  }
});

/* -------------------------------------------- */
/*  Ready Hook & Socket Listener                */
/* -------------------------------------------- */
Hooks.once("ready", async () => {
  TabbedChatManager.patchChatNotify();
  TabbedChatManager.refreshAllChatViews();

  // Automatically ensure the Core Skirmish Rules & FVTT Operations Guide exists in Journal Entries
  if (game.user.isGM) {
    await RulesJournalManager.ensureCoreRulebook({ forceUpdate: false, openAfter: false });

    // Upgrade any existing Objective / Terrain Actors & Tokens still showing default mystery-man or old SVG icons
    const isLegacyTex = (src) =>
      !src ||
      src === "icons/svg/mystery-man.svg" ||
      src.endsWith("/assets/icons/objective.svg") ||
      src.endsWith("/assets/icons/terrain.svg");
    const pickTerrainTex = (name = "", sizeCategory = "large") => {
      if (String(name).includes("地穴") || String(name).toLowerCase().includes("crypt")) {
        return `systems/${SYSTEM_ID}/assets/terrain/terrain-crypt.webp`;
      }
      return sizeCategory === "small"
        ? `systems/${SYSTEM_ID}/assets/terrain/terrain-small.webp`
        : `systems/${SYSTEM_ID}/assets/terrain/terrain-large.webp`;
    };
    const objTex = `systems/${SYSTEM_ID}/assets/icons/objective-marker.webp`;

    for (const actor of game.actors ?? []) {
      if (actor.type === "objective") {
        const curImg = actor.img;
        const curTok = actor.prototypeToken?.texture?.src;
        if (isLegacyTex(curImg) || isLegacyTex(curTok)) {
          await actor.update({ img: objTex, "prototypeToken.texture.src": objTex });
        }
      } else if (actor.type === "unit" && actor.getFlag(SYSTEM_ID, "isBattlefieldToken")) {
        const tid = actor.getFlag(SYSTEM_ID, "tokenDefId");
        const tDef = StatusMarkers.TOKEN_BY_ID.get(tid);
        if (tDef) {
          const sizeIn = Number(((tDef.baseMm || 25) / 25.4).toFixed(3));
          const presetKey = `${tDef.baseMm || 25}mm`;
          if (actor.img !== tDef.img || actor.system?.base?.preset !== presetKey) {
            await actor.update({
              img: tDef.img,
              "system.base.preset": presetKey,
              "system.base.widthMm": tDef.baseMm || 25,
              "system.base.heightMm": tDef.baseMm || 25,
              "system.base.shape": "circle",
              "prototypeToken.texture.src": tDef.img,
              "prototypeToken.width": sizeIn,
              "prototypeToken.height": sizeIn,
              "prototypeToken.displayBars": CONST.TOKEN_DISPLAY_MODES?.NONE ?? 0
            });
          }
        }
      } else if (actor.type === "terrain") {
        const targetTex = pickTerrainTex(actor.name, actor.system?.sizeCategory);
        const curImg = actor.img;
        const curTok = actor.prototypeToken?.texture?.src;
        if (isLegacyTex(curImg) || isLegacyTex(curTok)) {
          await actor.update({ img: targetTex, "prototypeToken.texture.src": targetTex });
        }
      }
    }

    for (const scene of game.scenes ?? []) {
      const updates = [];
      for (const tok of scene.tokens ?? []) {
        const actor = tok.actor;
        if (!actor) continue;
        if (actor.type === "unit") {
          const wantSort = isFlyingUnitActor(actor) ? 1000 : 0;
          const patch = { _id: tok.id };
          let dirty = false;
          if ((tok.sort ?? 0) !== wantSort) {
            patch.sort = wantSort;
            dirty = true;
          }
          if ((tok.elevation ?? 0) < 0) {
            patch.elevation = 0;
            dirty = true;
          }
          if (actor.getFlag(SYSTEM_ID, "isBattlefieldToken")) {
            const tDef = StatusMarkers.TOKEN_BY_ID.get(actor.getFlag(SYSTEM_ID, "tokenDefId"));
            if (tDef) {
              const sizeIn = Number(((tDef.baseMm || 25) / 25.4).toFixed(3));
              if (tok.texture?.src !== tDef.img) {
                patch["texture.src"] = tDef.img;
                dirty = true;
              }
              if (Math.abs((tok.width ?? 1) - sizeIn) > 0.02 || Math.abs((tok.height ?? 1) - sizeIn) > 0.02) {
                patch.width = sizeIn;
                patch.height = sizeIn;
                dirty = true;
              }
              if ((tok.displayBars ?? 0) !== (CONST.TOKEN_DISPLAY_MODES?.NONE ?? 0)) {
                patch.displayBars = CONST.TOKEN_DISPLAY_MODES?.NONE ?? 0;
                dirty = true;
              }
            }
          }
          if (dirty) updates.push(patch);
          continue;
        }
        if (actor.type !== "objective" && actor.type !== "terrain") continue;
        const patch = { _id: tok.id };
        let dirty = false;
        if (isLegacyTex(tok.texture?.src)) {
          patch["texture.src"] =
            actor.type === "objective"
              ? objTex
              : pickTerrainTex(tok.name || actor.name, actor.system?.sizeCategory);
          dirty = true;
        }
        const wantSort = actor.type === "objective" ? -1000 : 500;
        const wantElev = 0;
        if ((tok.sort ?? 0) !== wantSort) {
          patch.sort = wantSort;
          dirty = true;
        }
        if ((tok.elevation ?? 0) !== wantElev) {
          patch.elevation = wantElev;
          dirty = true;
        }
        if (dirty) updates.push(patch);
      }
      if (updates.length) {
        await scene.updateEmbeddedDocuments("Token", updates);
      }

      // Ensure existing public terrain Actors allow player control during Deployment phase
      const ownerLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
      const pubTerrainFolder = game.folders?.find(
        (f) => f.type === "Actor" && f.name === "先鋒軍戰場物件 (Objectives & Terrain)"
      );
      if (pubTerrainFolder && game.actors) {
        for (const a of game.actors) {
          if (
            a.type === "terrain" &&
            a.folder?.id === pubTerrainFolder.id &&
            (a.ownership?.default ?? 0) < ownerLevel
          ) {
            await a.update({ "ownership.default": ownerLevel });
          }
        }
      }

      // Auto-upgrade legacy flat SVG map backgrounds OR repair blank FVTT v14 embedded Level backgrounds
      const topBg = scene.background?.src || "";
      const lvlBg = BattlefieldGenerator.getSceneBackgroundSrc(scene);
      const effectiveBg = lvlBg || topBg;
      if (effectiveBg.endsWith(".svg") && effectiveBg.includes(`systems/${SYSTEM_ID}/assets/maps/`)) {
        const isJade = effectiveBg.includes("ghyran");
        const nextBg = isJade
          ? `systems/${SYSTEM_ID}/assets/maps/board-jade-ruins.webp`
          : `systems/${SYSTEM_ID}/assets/maps/board-ash-wastes.webp`;
        await BattlefieldGenerator.applySceneBackground(
          scene,
          nextBg,
          isJade ? "#142218" : "#1f1210"
        );
      } else if (topBg && !lvlBg && scene.levels?.size > 0) {
        await BattlefieldGenerator.applySceneBackground(
          scene,
          topBg,
          scene.backgroundColor || "#1f1210"
        );
      } else if (!effectiveBg && (scene.name?.includes("先鋒") || scene.name?.includes("Spearhead"))) {
        await BattlefieldGenerator.applySceneBackground(
          scene,
          `systems/${SYSTEM_ID}/assets/maps/board-ash-wastes.webp`,
          "#1f1210"
        );
      }
    }
  }

  // Let any enabled companion content modules register their data packs & write expansion Journals
  Hooks.callAll("aosSpearheadReady", game.aosSpearhead);

  // Multiplayer non-GM Table, BattleTracker & Chat Resolution updates forwarded to active GM
  game.socket?.on(`system.${SYSTEM_ID}`, async (payload) => {
    // Result feedback sent back to the requesting Trusted Player
    if (payload?.type === "trustedActionResult" && payload.targetUserId === game.user?.id) {
      if (payload.ok) {
        ui.notifications?.info?.(payload.message || "操作完成！");
        if (payload.sceneId) {
          const targetScene = game.scenes?.get?.(payload.sceneId);
          if (targetScene) {
            await targetScene.view?.();
          }
        }
      } else {
        ui.notifications?.error?.(payload.message || "操作失敗，請聯繫 GM。");
      }
      return;
    }

    if (!game.user.isActiveGM) return;
    if (payload?.type === "updateTablesConfig" && payload.config) {
      await game.settings.set(SYSTEM_ID, "tablesConfig", payload.config);
    } else if (payload?.type === "updateTableBattleState" && payload.tableId && payload.state) {
      const all = foundry.utils.deepClone(
        game.settings.get(SYSTEM_ID, "battleStatesByTable") || {}
      );
      all[payload.tableId] = payload.state;
      await game.settings.set(SYSTEM_ID, "battleStatesByTable", all);
    } else if (payload?.type === "updateBattleState" && payload.state) {
      const all = foundry.utils.deepClone(
        game.settings.get(SYSTEM_ID, "battleStatesByTable") || {}
      );
      all["table-1"] = payload.state;
      await game.settings.set(SYSTEM_ID, "battleStatesByTable", all);
    } else if (payload?.type === "markChatCardResolved" && payload.messageId) {
      const msg = game.messages?.get(payload.messageId);
      if (msg && !msg.flags?.[SYSTEM_ID]?.resolved) {
        await msg.update({ [`flags.${SYSTEM_ID}.resolved`]: true });
      }
    } else if (payload?.type === "switchSceneBoard" && payload.boardId) {
      const sc =
        (payload.sceneId && game.scenes?.get(payload.sceneId)) ||
        canvas?.scene ||
        null;
      if (sc) {
        await BattlefieldGenerator.switchCurrentSceneBoard(payload.boardId, { scene: sc });
      }
    } else if (payload?.type === "rollOffSubmit" && payload.messageId) {
      const msg = game.messages?.get(payload.messageId);
      if (msg) {
        await BattleTrackerApp.applyRollOffResult(msg, payload);
      }
    } else if (payload?.type === "trustedCreateBattlefield" && payload.requesterId) {
      const requester = game.users?.get?.(payload.requesterId);
      if (!requester || (!requester.isGM && !requester.isTrusted)) return;
      try {
        const scene = await BattlefieldGenerator.generateScene({
          ...(payload.options || {}),
          ownerUserId: requester.id,
          privateToOwner: !requester.isGM
        });
        game.socket?.emit?.(`system.${SYSTEM_ID}`, {
          type: "trustedActionResult",
          targetUserId: requester.id,
          ok: true,
          sceneId: scene?.id || "",
          message: `✅ 已建立你的私人戰場「${scene?.name || "戰場"}」（僅你與 GM 看得到）！`
        });
      } catch (err) {
        console.error(`[${SYSTEM_ID}] trustedCreateBattlefield failed:`, err);
        game.socket?.emit?.(`system.${SYSTEM_ID}`, {
          type: "trustedActionResult",
          targetUserId: requester.id,
          ok: false,
          message: `建立戰場失敗：${err.message}`
        });
      }
    } else if (payload?.type === "lockTerrain" && payload.tableId) {
      await BattleTrackerApp.lockTerrain(payload.tableId, {
        requesterName: payload.requesterName || ""
      });
    } else if (payload?.type === "trustedImportForces" && payload.requesterId) {
      const requester = game.users?.get?.(payload.requesterId);
      if (!requester || (!requester.isGM && !requester.isTrusted)) return;
      try {
        const res = await DataPackManager.importForces(payload.forceKeys || [], {
          ...(payload.options || {}),
          ownerUserId: requester.id,
          privateToOwner: !requester.isGM
        });
        game.socket?.emit?.(`system.${SYSTEM_ID}`, {
          type: "trustedActionResult",
          targetUserId: requester.id,
          ok: true,
          message: `✅ 私人軍團匯入完成！共建立 ${res.forcesCount} 個資料夾、${res.unitsCount} 支單位（僅你與 GM 看得到）。`
        });
      } catch (err) {
        console.error(`[${SYSTEM_ID}] trustedImportForces failed:`, err);
        game.socket?.emit?.(`system.${SYSTEM_ID}`, {
          type: "trustedActionResult",
          targetUserId: requester.id,
          ok: false,
          message: `匯入軍團失敗：${err.message}`
        });
      }
    }
  });

  // Post a helpful one-time Quickstart Card in a brand-new empty World
  if (game.user.isGM && game.actors.size === 0 && game.messages.size === 0) {
    await ChatMessage.create({
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-gold">
            <span class="phase-tag">歡迎使用 Foundry VTT v14 微縮模型戰棋系統</span>
            <h4>先鋒戰棋規則系統 (支援多桌獨立對戰 ＆ 聊天分頁)</h4>
          </header>
          <div class="aos-card-body">
            <p>快速開局選單（核心規則書已自動寫入右側「📖 日誌」分頁！）：</p>
            <div class="aos-chat-actions" style="flex-direction:column;">
              <button type="button" class="aos-chat-btn" data-aos-quickstart="rules">
                <i class="fa-solid fa-book-open"></i> 0. 閱讀先鋒戰棋完整規則與分桌操作手冊日誌
              </button>
              <button type="button" class="aos-chat-btn" data-aos-quickstart="tables">
                <i class="fa-solid fa-table-cells-large"></i> 1. 開啟分桌對戰大廳（設定第 1 桌／第 2 桌座位與地圖）
              </button>
              <button type="button" class="aos-chat-btn primary" data-aos-quickstart="forces">
                <i class="fa-solid fa-boxes-packing"></i> 2. 開啟資料包管理器 (匯入擴充模組或本機 .json 軍團合集)
              </button>
              <button type="button" class="aos-chat-btn" data-aos-quickstart="scene">
                <i class="fa-solid fa-map"></i> 3. 一鍵建立桌次專屬 30"×22.4" 無網格標準戰場
              </button>
              <button type="button" class="aos-chat-btn" data-aos-quickstart="tracker">
                <i class="fa-solid fa-chess-rook"></i> 4. 開啟本桌戰局階段、轉折卡與戰術手牌追蹤面板
              </button>
            </div>
          </div>
        </div>
      `
    });
  }
});
