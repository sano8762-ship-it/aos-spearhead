import { DEFAULT_TACTIC_DECK, DEFAULT_TWIST_DECKS, SYSTEM_ID } from "../constants.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Registry and UI Manager for external Companion Modules and local JSON Data Packs
 * (armies, units, twist decks, and battle tactic decks).
 * Keeps the core system 100% copyright-clean while allowing seamless 1-click private pack loading!
 */
export class DataPackManager extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  /** @type {Map<string, object>} */
  static registeredForces = new Map();

  /** @type {object} */
  static customTwistDecks = null;

  /** @type {Array<object>} */
  static customTacticDeck = null;

  searchQuery = "";
  allianceFilter = "all";

  static DEFAULT_OPTIONS = {
    id: "aos-spearhead-datapack-manager",
    classes: ["aos-spearhead", "aos-datapack-manager"],
    position: {
      width: 680,
      height: 700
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
   * Public API called by companion modules or uploaded JSON files to register forces & card decks.
   * @param {object} pack
   */
  static registerDataPack(pack, { persistToWorld = false } = {}) {
    if (!pack || typeof pack !== "object") return { forcesAdded: 0, decksLoaded: false };

    let forcesAdded = 0;
    if (pack.forces && typeof pack.forces === "object") {
      for (const [key, forceDef] of Object.entries(pack.forces)) {
        DataPackManager.registeredForces.set(key, {
          key,
          alliance: forceDef.alliance || "Other",
          faction: forceDef.faction || "",
          folderName: forceDef.folderName || forceDef.name || key,
          color: forceDef.color || "#374151",
          side: forceDef.side || "attacker",
          battleTraitSummary: forceDef.battleTraitSummary || "",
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

    if (persistToWorld && game.user?.isGM && game.settings.settings.has(`${SYSTEM_ID}.customDecks`)) {
      game.settings.set(SYSTEM_ID, "customDecks", {
        twistDecks: DataPackManager.customTwistDecks,
        tacticDeck: DataPackManager.customTacticDeck
      });
    }

    if (DataPackManager.instance?.rendered) {
      DataPackManager.instance.render();
    }
    return { forcesAdded, decksLoaded };
  }

  /**
   * Get active Twist Decks (world setting -> module registered -> clean generic placeholder).
   */
  static getActiveTwistDecks() {
    if (game.settings?.settings?.has(`${SYSTEM_ID}.customDecks`)) {
      const saved = game.settings.get(SYSTEM_ID, "customDecks");
      if (saved?.twistDecks) return saved.twistDecks;
    }
    return DataPackManager.customTwistDecks ?? DEFAULT_TWIST_DECKS;
  }

  /**
   * Get active 12-card Tactic Deck (world setting -> module registered -> clean generic placeholder).
   */
  static getActiveTacticDeck() {
    if (game.settings?.settings?.has(`${SYSTEM_ID}.customDecks`)) {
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

    const hasCustomDecks = Boolean(
      DataPackManager.customTacticDeck?.length ||
        (game.settings.settings.has(`${SYSTEM_ID}.customDecks`) &&
          game.settings.get(SYSTEM_ID, "customDecks")?.tacticDeck?.length)
    );

    return {
      ...context,
      totalRegistered: allForces.length,
      forces: filtered.map((f) => ({
        ...f,
        unitCount: f.units.length,
        unitNames: f.units.map((u) => u.name).join("、")
      })),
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
        const res = DataPackManager.registerDataPack(parsed, { persistToWorld: true });
        ui.notifications.info(
          `已載入資料包【${file.name}】：新增 ${res.forcesAdded} 支先鋒軍編制${res.decksLoaded ? "，並已啟用完整轉折卡/戰術卡牌組" : ""}！`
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
      tacticDeck: DataPackManager.getActiveTacticDeck()
    });
    ui.notifications.info("已將目前資料包的轉折卡與戰術牌組同步至本世界戰局追蹤器！");
  }

  static async #onImportSelectedForces() {
    if (!game.user.isGM) {
      ui.notifications.warn("僅限 GM 可匯入先鋒軍單位至世界目錄！");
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
    const result = await DataPackManager.importForces(checkedKeys, { overrideSide: sideSelect });
    ui.notifications.info(
      `匯入完成！共建立 ${result.forcesCount} 個陣營資料夾、${result.unitsCount} 支戰爭卷軸單位。`
    );
  }

  /**
   * Instantiate selected force keys as World Folders + Unit Actors with embedded Weapons & Abilities.
   */
  static async importForces(forceKeys = [], { overrideSide = "default" } = {}) {
    let forcesCount = 0;
    let unitsCount = 0;

    // Create top-level alliance parent folders if needed
    for (const key of forceKeys) {
      const pack = DataPackManager.registeredForces.get(key);
      if (!pack) continue;

      let folder = game.folders.find((f) => f.type === "Actor" && f.name === pack.folderName);
      if (!folder) {
        folder = await Folder.create({
          name: pack.folderName,
          type: "Actor",
          color: pack.color
        });
      }
      forcesCount++;

      for (const unitSpec of pack.units) {
        const sysData = foundry.utils.deepClone(unitSpec.system || {});
        if (overrideSide === "attacker" || overrideSide === "defender") {
          sysData.side = overrideSide;
        } else if (!sysData.side) {
          sysData.side = pack.side || "attacker";
        }

        const fallbackImg =
          sysData.side === "defender"
            ? `systems/${SYSTEM_ID}/assets/icons/unit-red.svg`
            : `systems/${SYSTEM_ID}/assets/icons/unit-blue.svg`;

        const actor = await Actor.create({
          name: unitSpec.name,
          type: "unit",
          folder: folder.id,
          img: unitSpec.img || fallbackImg,
          system: sysData
        });

        if (unitSpec.items?.length) {
          await actor.createEmbeddedDocuments("Item", foundry.utils.deepClone(unitSpec.items));
        }
        await actor.syncTokenDimensions({ updatePlaced: false, notify: false });
        unitsCount++;
      }
    }

    return { forcesCount, unitsCount };
  }
}
