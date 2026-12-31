import { SYSTEM_ID } from "./constants.mjs";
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
import { promptMeasureSelectedToTarget } from "./canvas/measurement.mjs";
import { BattlefieldGenerator } from "./apps/battlefield-generator.mjs";
import { BattleTrackerApp, createInitialBattleState } from "./apps/battle-tracker.mjs";
import { DataPackManager } from "./apps/datapack-manager.mjs";
import { RulesJournalManager } from "./apps/rules-journal.mjs";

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
    or: (a, b) => Boolean(a || b)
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
    openTracker: () => BattleTrackerApp.open(),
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
    toggleCombatAuras: () => TokenAuras.toggleGlobalCombatRange()
  };

  // Document Classes
  CONFIG.Actor.documentClass = AosActor;
  CONFIG.Item.documentClass = AosItem;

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

  // Register World Battle State Setting
  game.settings.register(SYSTEM_ID, "battleState", {
    name: "Spearhead Battle State",
    scope: "world",
    config: false,
    type: Object,
    default: createInitialBattleState(),
    onChange: () => {
      BattleTrackerApp.refreshIfOpen();
    }
  });

  registerHandlebarsHelpers();
  TokenAuras.registerHooks();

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
    visible: Boolean(game.user?.isGM),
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
    visible: Boolean(game.user?.isGM),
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

  const root = html instanceof HTMLElement ? html : html[0];
  root?.querySelectorAll("[data-aos-quickstart]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      const cmd = btn.dataset.aosQuickstart;
      if (cmd === "forces") DataPackManager.open();
      else if (cmd === "scene") BattlefieldGenerator.promptCreateScene();
      else if (cmd === "tracker") BattleTrackerApp.open();
      else if (cmd === "rules") RulesJournalManager.ensureCoreRulebook({ openAfter: true });
    });
  });
});

Hooks.on("controlToken", () => {
  BattleTrackerApp.refreshIfOpen();
});

/* -------------------------------------------- */
/*  Ready Hook & Socket Listener                */
/* -------------------------------------------- */
Hooks.once("ready", async () => {
  // Automatically ensure the Core Skirmish Rules & FVTT Operations Guide exists in Journal Entries
  if (game.user.isGM) {
    await RulesJournalManager.ensureCoreRulebook({ forceUpdate: false, openAfter: false });
  }

  // Let any enabled companion content modules register their data packs & write expansion Journals
  Hooks.callAll("aosSpearheadReady", game.aosSpearhead);

  // Multiplayer non-GM BattleTracker & Chat Resolution updates forwarded to active GM
  game.socket?.on(`system.${SYSTEM_ID}`, async (payload) => {
    if (!game.user.isActiveGM) return;
    if (payload?.type === "updateBattleState" && payload.state) {
      await game.settings.set(SYSTEM_ID, "battleState", payload.state);
    } else if (payload?.type === "markChatCardResolved" && payload.messageId) {
      const msg = game.messages?.get(payload.messageId);
      if (msg && !msg.flags?.[SYSTEM_ID]?.resolved) {
        await msg.update({ [`flags.${SYSTEM_ID}.resolved`]: true });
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
            <h4>先鋒戰棋規則系統 (Spearhead Skirmish System)</h4>
          </header>
          <div class="aos-card-body">
            <p>快速開局四步驟（核心規則書已自動寫入右側「📖 日誌」分頁！）：</p>
            <div class="aos-chat-actions" style="flex-direction:column;">
              <button type="button" class="aos-chat-btn" data-aos-quickstart="rules">
                <i class="fa-solid fa-book-open"></i> 0. 閱讀先鋒戰棋完整規則與 FVTT 操作手冊日誌
              </button>
              <button type="button" class="aos-chat-btn primary" data-aos-quickstart="forces">
                <i class="fa-solid fa-boxes-packing"></i> 1. 開啟資料包管理器 (匯入擴充模組或本機 .json 軍團合集)
              </button>
              <button type="button" class="aos-chat-btn" data-aos-quickstart="scene">
                <i class="fa-solid fa-map"></i> 2. 一鍵建立 30"×22.4" 無網格標準戰場與 5 座祭壇目標點
              </button>
              <button type="button" class="aos-chat-btn" data-aos-quickstart="tracker">
                <i class="fa-solid fa-chess-rook"></i> 3. 開啟戰局階段、轉折卡與戰術手牌追蹤面板
              </button>
            </div>
          </div>
        </div>
      `
    });
  }
});
