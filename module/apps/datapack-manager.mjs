import {
  DEFAULT_BATTLEPACKS,
  DEFAULT_TACTIC_DECK,
  DEFAULT_TWIST_DECKS,
  SYSTEM_ID
} from "../constants.mjs";
import { RulesJournalManager } from "./rules-journal.mjs";
import { requestTrustedAction } from "../utils/trusted-actions.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Registry and UI Manager for external Companion Modules and local JSON Data Packs
 * (armies, units, multi-season battlepacks, twist decks, battle tactic decks, and FVTT Journals).
 */
export class DataPackManager extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  /** @type {Map<string, object>} */
  static registeredForces = new Map();

  /** @type {object|null} */
  static customTwistDecks = null;

  /** @type {Array<object>|null} */
  static customTacticDeck = null;

  /** @type {object|null} */
  static customBattlepacks = null;

  /** @type {object|null} */
  static lastRegisteredPack = null;

  searchQuery = "";
  allianceFilter = "all";

  static DEFAULT_OPTIONS = {
    id: "aos-spearhead-datapack-manager",
    classes: ["aos-spearhead", "aos-datapack-manager"],
    position: {
      width: 800,
      height: 740
    },
    window: {
      title: "資料包與軍團匯入管理器 (Data Pack & Force Importer)",
      icon: "fa-solid fa-boxes-packing",
      resizable: true
    },
    actions: {
      importSelectedForces: DataPackManager.#onImportSelectedForces,
      selectAllVisible: DataPackManager.#onSelectAllVisible,
      clearSelection: DataPackManager.#onClearSelection,
      uploadJsonFile: DataPackManager.#onUploadJsonFile,
      applyDecksToWorld: DataPackManager.#onApplyDecksToWorld,
      syncJournalsToWorld: DataPackManager.#onSyncJournalsToWorld,
      setAllianceFilter: DataPackManager.#onSetAllianceFilter
    }
  };

  static PARTS = {
    manager: {
      template: `systems/${SYSTEM_ID}/templates/apps/datapack-manager.hbs`,
      scrollable: [".aos-pack-list"]
    }
  };

  static open() {
    if (!DataPackManager.instance) {
      DataPackManager.instance = new DataPackManager();
    }
    DataPackManager.instance.render({ force: true });
    return DataPackManager.instance;
  }

  /**
   * Look up a registered force definition by key (or by matching folderName / spearheadName).
   */
  static getForceDefinition(keyOrName) {
    if (!keyOrName) return null;
    if (DataPackManager.registeredForces.has(keyOrName)) {
      return DataPackManager.registeredForces.get(keyOrName);
    }
    const lower = String(keyOrName).toLowerCase();
    for (const f of DataPackManager.registeredForces.values()) {
      if (
        f.folderName.toLowerCase().includes(lower) ||
        (f.spearheadName && f.spearheadName.toLowerCase() === lower)
      ) {
        return f;
      }
    }
    return null;
  }

  /**
   * Public API called by companion modules or uploaded JSON files to register forces, battlepacks & card decks.
   */
  static registerDataPack(pack, { persistToWorld = false, syncJournals = true } = {}) {
    if (!pack || typeof pack !== "object") return { forcesAdded: 0, decksLoaded: false };
    DataPackManager.lastRegisteredPack = pack;

    let forcesAdded = 0;
    if (pack.forces && typeof pack.forces === "object") {
      for (const [key, forceDef] of Object.entries(pack.forces)) {
        DataPackManager.registeredForces.set(key, {
          key,
          alliance: forceDef.alliance || "Other",
          faction: forceDef.faction || "",
          spearheadName: forceDef.spearheadName || "",
          folderName: forceDef.folderName || forceDef.name || key,
          color: forceDef.color || "#374151",
          side: forceDef.side || "attacker",
          battleTraitSummary: forceDef.battleTraitSummary || "",
          battleTraits: Array.isArray(forceDef.battleTraits) ? forceDef.battleTraits : [],
          regimentOptions: Array.isArray(forceDef.regimentOptions) ? forceDef.regimentOptions : [],
          enhancementOptions: Array.isArray(forceDef.enhancementOptions) ? forceDef.enhancementOptions : [],
          units: Array.isArray(forceDef.units) ? forceDef.units : []
        });
        forcesAdded++;
      }
    }

    let decksLoaded = false;
    if (pack.twistDecks && typeof pack.twistDecks === "object") {
      DataPackManager.customTwistDecks = foundry.utils.deepClone(pack.twistDecks);
      decksLoaded = true;
    }
    if (Array.isArray(pack.tacticDeck) && pack.tacticDeck.length > 0) {
      DataPackManager.customTacticDeck = foundry.utils.deepClone(pack.tacticDeck);
      decksLoaded = true;
    }
    if (pack.battlepacks && typeof pack.battlepacks === "object") {
      DataPackManager.customBattlepacks = foundry.utils.deepClone(pack.battlepacks);
      decksLoaded = true;
    }

    if (
      persistToWorld &&
      globalThis.game?.user?.isGM &&
      globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.customDecks`)
    ) {
      game.settings.set(SYSTEM_ID, "customDecks", {
        twistDecks: DataPackManager.customTwistDecks,
        tacticDeck: DataPackManager.customTacticDeck,
        battlepacks: DataPackManager.customBattlepacks
      });
    }

    if (syncJournals && globalThis.game?.user?.isGM && globalThis.JournalEntry) {
      RulesJournalManager.syncDataPackJournals(pack, { notify: false }).catch((err) =>
        console.error(`${SYSTEM_ID} | Journal sync error:`, err)
      );
    }

    if (DataPackManager.instance?.rendered) {
      DataPackManager.instance.render();
    }
    return { forcesAdded, decksLoaded };
  }

  /**
   * Get active Battlepacks dictionary (world setting -> module registered -> generic placeholder).
   */
  static getActiveBattlepacks() {
    if (globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.customDecks`)) {
      const saved = game.settings.get(SYSTEM_ID, "customDecks");
      if (saved?.battlepacks && Object.keys(saved.battlepacks).length > 0) {
        return saved.battlepacks;
      }
    }
    if (DataPackManager.customBattlepacks && Object.keys(DataPackManager.customBattlepacks).length > 0) {
      return DataPackManager.customBattlepacks;
    }
    // Wrap single customTacticDeck/customTwistDecks if legacy pack loaded without `battlepacks`
    if (DataPackManager.customTacticDeck || DataPackManager.customTwistDecks) {
      return {
        standard: {
          ...DEFAULT_BATTLEPACKS.standard,
          tacticDeck: DataPackManager.getActiveTacticDeck()
        }
      };
    }
    return DEFAULT_BATTLEPACKS;
  }

  static getActiveBattlepack(battlepackId) {
    const all = DataPackManager.getActiveBattlepacks();
    if (battlepackId && all[battlepackId]) return all[battlepackId];
    const firstKey = Object.keys(all)[0];
    return all[firstKey] ?? DEFAULT_BATTLEPACKS.standard;
  }

  /**
   * Get active Twist Decks (world setting -> module registered -> clean generic placeholder).
   */
  static getActiveTwistDecks() {
    if (globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.customDecks`)) {
      const saved = game.settings.get(SYSTEM_ID, "customDecks");
      if (saved?.twistDecks) return saved.twistDecks;
    }
    return DataPackManager.customTwistDecks ?? DEFAULT_TWIST_DECKS;
  }

  /**
   * Get active 12-card Tactic Deck for a given battlepackId (or default).
   */
  static getActiveTacticDeck(battlepackId = null) {
    const packs = DataPackManager.getActiveBattlepacks();
    if (battlepackId && packs[battlepackId]?.tacticDeck?.length) {
      return packs[battlepackId].tacticDeck;
    }
    const firstBp = packs[Object.keys(packs)[0]];
    if (firstBp?.tacticDeck?.length && firstBp.id !== "standard") {
      return firstBp.tacticDeck;
    }
    if (globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.customDecks`)) {
      const saved = game.settings.get(SYSTEM_ID, "customDecks");
      if (saved?.tacticDeck?.length) return saved.tacticDeck;
    }
    return DataPackManager.customTacticDeck ?? DEFAULT_TACTIC_DECK;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const allForces = Array.from(DataPackManager.registeredForces.values());
    const q = this.searchQuery.trim().toLowerCase();

    const filtered = allForces.filter((f) => {
      if (this.allianceFilter !== "all" && f.alliance.toLowerCase() !== this.allianceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        f.folderName.toLowerCase().includes(q) ||
        f.faction.toLowerCase().includes(q) ||
        f.units.some((u) => u.name.toLowerCase().includes(q))
      );
    });

    const bps = DataPackManager.getActiveBattlepacks();
    const bpNames = Object.values(bps)
      .filter((b) => b.id !== "standard")
      .map((b) => b.label);
    const hasCustomDecks = Boolean(
      bpNames.length ||
        DataPackManager.customTacticDeck?.length ||
        (game.settings.settings.has(`${SYSTEM_ID}.customDecks`) &&
          game.settings.get(SYSTEM_ID, "customDecks")?.tacticDeck?.length)
    );

    const { TableManager } = await import("./table-manager.mjs");
    const tables = TableManager.getTablesList().map((t) => ({
      id: t.id,
      shortName: t.name.split(" (")[0]
    }));

    return {
      ...context,
      totalRegistered: allForces.length,
      battlepackSummary: bpNames.length ? bpNames.join(" ＋ ") : "",
      forces: filtered.map((f) => ({
        ...f,
        unitCount: f.units.length,
        regimentCount: f.regimentOptions?.length || 0,
        enhancementCount: f.enhancementOptions?.length || 0,
        unitNames: f.units.map((u) => u.name).join("、")
      })),
      tables,
      allianceFilter: this.allianceFilter,
      searchQuery: this.searchQuery,
      hasCustomDecks
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    const searchInput = this.element.querySelector("input[name='packSearch']");
    searchInput?.addEventListener("input", (ev) => {
      this.searchQuery = ev.target.value;
      this.render();
    });
  }

  static #onSetAllianceFilter(event, target) {
    this.allianceFilter = target.dataset.alliance || "all";
    this.render();
  }

  static #onSelectAllVisible() {
    this.element.querySelectorAll("input[name='forceKey']").forEach((cb) => {
      cb.checked = true;
    });
  }

  static #onClearSelection() {
    this.element.querySelectorAll("input[name='forceKey']").forEach((cb) => {
      cb.checked = false;
    });
  }

  static async #onUploadJsonFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const res = DataPackManager.registerDataPack(parsed, { persistToWorld: true, syncJournals: true });
        ui.notifications.info(
          `已載入資料包【${file.name}】：新增 ${res.forcesAdded} 支先鋒軍編制${res.decksLoaded ? "、啟用完整雙賽季牌組並寫入 FVTT 日誌" : ""}！`
        );
      } catch (err) {
        console.error(err);
        ui.notifications.error(`讀取資料包 JSON 失敗：${err.message}`);
      }
    });
    input.click();
  }

  static async #onApplyDecksToWorld() {
    if (!game.user.isGM) return;
    await game.settings.set(SYSTEM_ID, "customDecks", {
      twistDecks: DataPackManager.getActiveTwistDecks(),
      tacticDeck: DataPackManager.getActiveTacticDeck(),
      battlepacks: DataPackManager.getActiveBattlepacks()
    });
    ui.notifications.info("已將目前資料包的雙賽季轉折卡與戰術牌組同步至本世界戰局追蹤器！");
  }

  static async #onSyncJournalsToWorld() {
    if (!game.user.isGM) {
      ui.notifications.warn("僅限 GM 可寫入世界日誌！");
      return;
    }
    await RulesJournalManager.ensureCoreRulebook({ forceUpdate: true, openAfter: true });
    if (DataPackManager.lastRegisteredPack) {
      await RulesJournalManager.syncDataPackJournals(DataPackManager.lastRegisteredPack, { notify: true });
    } else {
      ui.notifications.info("已更新 FVTT「📖 先鋒戰棋核心規則與操作手冊」日誌！");
    }
  }

  static async #onImportSelectedForces() {
    const canImport = Boolean(game.user?.isGM || game.user?.isTrusted);
    if (!canImport) {
      ui.notifications.warn("僅限 GM 或受信玩家（Trusted Player）可匯入先鋒軍單位！");
      return;
    }
    const checkedKeys = Array.from(
      this.element.querySelectorAll("input[name='forceKey']:checked")
    ).map((el) => el.value);

    if (!checkedKeys.length) {
      ui.notifications.warn("請至少勾選 1 支要匯入的先鋒軍編制！");
      return;
    }

    const sideSelect = this.element.querySelector("select[name='importSide']")?.value || "default";
    const tablePrefix = this.element.querySelector("select[name='importTablePrefix']")?.value || "";

    if (!game.user.isGM) {
      requestTrustedAction("trustedImportForces", {
        forceKeys: checkedKeys,
        options: {
          overrideSide: sideSelect,
          tablePrefix
        }
      }).then((res) => {
        if (!res) return;
        ui.notifications.info(
          `✅ 私人軍團匯入完成！共建立 ${res.forcesCount} 個資料夾、${res.unitsCount} 支單位（僅你與 GM 看得到）。`
        );
      });
      ui.notifications.info(
        `已送出匯入請求（${checkedKeys.length} 支軍團）給 GM！完成後僅你與 GM 看得到。`
      );
      return;
    }

    const result = await DataPackManager.importForces(checkedKeys, {
      overrideSide: sideSelect,
      tablePrefix
    });
    ui.notifications.info(
      `匯入完成！共建立 ${result.forcesCount} 個陣營資料夾、${result.unitsCount} 支戰爭卷軸單位（並已於「📖 日誌」建立參戰軍團規則卡）。`
    );
  }

  /**
   * Convert a pack ability option (Battle Trait, Regiment Ability, Enhancement) into an embedded Item payload.
   */
  static buildEmbeddedAbilityItem(opt, category) {
    return {
      name: opt.name,
      type: "ability",
      img:
        category === "battleTrait"
          ? "icons/magic/symbols/runes-star-pentagon-orange.webp"
          : category === "regiment"
            ? "icons/sundries/flags/banner-symbol-axe-gold.webp"
            : "icons/equipment/neck/amulet-round-gold-blue.webp",
      system: {
        category,
        timing: opt.timing || "passive",
        timingDetail: opt.timingDetail || opt.timingLabel || "",
        colorCode: opt.colorCode || (opt.timing === "passive" ? "green" : "yellow"),
        oncePer: opt.oncePer || "none",
        rollFormula: opt.rollFormula || "",
        targetRoll: opt.targetRoll || 0,
        declare: opt.declare || "",
        effect: opt.effect || "<p>—</p>",
        keywords: opt.keywords || []
      }
    };
  }

  /**
   * Instantiate selected force keys as World Folders + Unit Actors with embedded Weapons,
   * Battle Traits, default Regiment Ability & Enhancement, plus a dedicated Force Journal Entry!
   */
  static async importForces(
    forceKeys = [],
    { overrideSide = "default", tablePrefix = "", ownerUserId = null, privateToOwner = false } = {}
  ) {
    let forcesCount = 0;
    let unitsCount = 0;
    const isPrivate = Boolean(privateToOwner && ownerUserId);
    const ownerName = isPrivate ? globalThis.game?.users?.get?.(ownerUserId)?.name || "玩家" : "";
    const noneLevel = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.NONE ?? 0;
    const ownerLevel = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
    const docOwnership = isPrivate
      ? { default: noneLevel, [ownerUserId]: ownerLevel }
      : undefined;

    for (const key of forceKeys) {
      const pack = DataPackManager.registeredForces.get(key);
      if (!pack) continue;

      const baseName = tablePrefix ? `[${tablePrefix}] ${pack.folderName}` : pack.folderName;
      const targetFolderName = isPrivate ? `[${ownerName}] ${baseName}` : baseName;
      let folder = game.folders.find((f) => f.type === "Actor" && f.name === targetFolderName);
      if (!folder) {
        folder = await Folder.create({
          name: targetFolderName,
          type: "Actor",
          color: pack.color
        });
      }
      forcesCount++;

      // Write dedicated quick-reference Journal Entry for this imported Spearhead force
      await RulesJournalManager.createForceQuickJournal(pack, {
        ownerUserId,
        privateToOwner: isPrivate
      });

      for (const unitSpec of pack.units) {
        const sysData = foundry.utils.deepClone(unitSpec.system || {});
        sysData.forceKey = key;

        if (overrideSide === "attacker" || overrideSide === "defender") {
          sysData.side = overrideSide;
        } else if (!sysData.side) {
          sysData.side = pack.side || "attacker";
        }

        const embeddedItems = foundry.utils.deepClone(unitSpec.items || []);

        // Automatically attach Battle Traits + default 1st Regiment Ability + 1st Enhancement to the General!
        if (sysData.isGeneral) {
          if (Array.isArray(pack.battleTraits)) {
            for (const bt of pack.battleTraits) {
              embeddedItems.push(DataPackManager.buildEmbeddedAbilityItem(bt, "battleTrait"));
            }
          }
          if (Array.isArray(pack.regimentOptions) && pack.regimentOptions.length > 0) {
            const firstReg = pack.regimentOptions[0];
            sysData.regimentAbility = firstReg.name;
            embeddedItems.push(DataPackManager.buildEmbeddedAbilityItem(firstReg, "regiment"));
          }
          if (Array.isArray(pack.enhancementOptions) && pack.enhancementOptions.length > 0) {
            const firstEnh = pack.enhancementOptions[0];
            sysData.enhancement = firstEnh.name;
            embeddedItems.push(DataPackManager.buildEmbeddedAbilityItem(firstEnh, "enhancement"));
          }
        }

        const fallbackImg =
          sysData.side === "defender"
            ? `systems/${SYSTEM_ID}/assets/icons/unit-red.svg`
            : `systems/${SYSTEM_ID}/assets/icons/unit-blue.svg`;

        const resolveSafeAsset = async (candidate, fallback) => {
          if (!candidate) return fallback;
          if (candidate.startsWith(`systems/${SYSTEM_ID}/`)) return candidate;
          if (typeof globalThis.foundry?.utils?.srcExists === "function") {
            try {
              const ok = await globalThis.foundry.utils.srcExists(candidate);
              return ok ? candidate : fallback;
            } catch (_err) {
              return fallback;
            }
          }
          return candidate;
        };

        const resolvedImg = await resolveSafeAsset(unitSpec.img, fallbackImg);
        const resolvedTokenImg = await resolveSafeAsset(unitSpec.tokenImg || resolvedImg, resolvedImg);

        const actorData = {
          name: unitSpec.name,
          type: "unit",
          folder: folder.id,
          img: resolvedImg,
          prototypeToken: {
            texture: { src: resolvedTokenImg }
          },
          system: sysData
        };
        if (docOwnership) {
          actorData.ownership = docOwnership;
        }
        const actor = await Actor.create(actorData);

        if (embeddedItems.length) {
          await actor.createEmbeddedDocuments("Item", embeddedItems);
        }
        await actor.syncTokenDimensions({ updatePlaced: false, notify: false });
        unitsCount++;
      }
    }

    return { forcesCount, unitsCount };
  }
}
