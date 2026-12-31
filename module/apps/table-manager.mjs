import { SYSTEM_ID } from "../constants.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const TABLE_COLORS = [
  "#1d4ed8",
  "#b45309",
  "#15803d",
  "#6d28d9",
  "#be123c",
  "#0f766e",
  "#4338ca",
  "#a16207"
];

/**
 * Default initial Multi-Table Registry (starts with Table 1 & Table 2 ready out-of-the-box).
 */
export function createDefaultTablesConfig() {
  return {
    tables: {
      "table-1": {
        id: "table-1",
        name: "第 1 桌 (Table 1)",
        color: TABLE_COLORS[0],
        sceneId: "",
        attackerUserId: "",
        defenderUserId: "",
        spectatorIds: []
      },
      "table-2": {
        id: "table-2",
        name: "第 2 桌 (Table 2)",
        color: TABLE_COLORS[1],
        sceneId: "",
        attackerUserId: "",
        defenderUserId: "",
        spectatorIds: []
      }
    }
  };
}

/**
 * Central Multi-Table State & Scene/User Resolution Service.
 * Maps Scenes <-> Tables and Users <-> Active Tables so multiple Spearhead games
 * can run simultaneously in a single Foundry VTT v14 World without interfering!
 */
export class TableManager {
  /** Local client override for instant responsiveness before user flag / setting roundtrip */
  static clientActiveTableId = null;

  static getConfig() {
    if (!globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.tablesConfig`)) {
      return createDefaultTablesConfig();
    }
    const raw = game.settings.get(SYSTEM_ID, "tablesConfig");
    if (!raw || !raw.tables || Object.keys(raw.tables).length === 0) {
      return createDefaultTablesConfig();
    }
    return raw;
  }

  static getTablesList() {
    const cfg = TableManager.getConfig();
    return Object.values(cfg.tables);
  }

  static getTable(tableId) {
    if (!tableId) return null;
    const cfg = TableManager.getConfig();
    if (cfg.tables[tableId]) return cfg.tables[tableId];

    // Dynamic fallback if an unmapped Scene acts as an ad-hoc table ("scene:<id>")
    if (String(tableId).startsWith("scene:")) {
      const sceneId = String(tableId).slice(6);
      const sc = globalThis.game?.scenes?.get(sceneId);
      return {
        id: tableId,
        name: sc ? `地圖桌：${sc.name}` : "臨時桌次",
        color: "#475569",
        sceneId,
        attackerUserId: "",
        defenderUserId: "",
        spectatorIds: []
      };
    }
    return null;
  }

  /**
   * Check if a Scene ID is explicitly bound to a registered Table ID.
   */
  static getBoundTableIdForScene(sceneId) {
    if (!sceneId) return null;
    const cfg = TableManager.getConfig();
    for (const t of Object.values(cfg.tables)) {
      if (t.sceneId && t.sceneId === sceneId) return t.id;
    }
    const sc = globalThis.game?.scenes?.get(sceneId);
    const flagged = sc?.flags?.[SYSTEM_ID]?.tableId;
    if (flagged && cfg.tables[flagged]) return flagged;
    return null;
  }

  /**
   * Resolve which Table ID owns a given Scene ID.
   * If a Scene isn't explicitly bound to a registered table yet:
   * - If there's only 1 Scene or it has flag `tableId`, use that;
   * - Otherwise return `scene:<sceneId>` so two unconfigured maps STILL automatically isolate dice rolls!
   */
  static getTableIdForScene(sceneId) {
    if (!sceneId) return null;
    const bound = TableManager.getBoundTableIdForScene(sceneId);
    if (bound) return bound;

    const cfg = TableManager.getConfig();
    // If only table-1 exists with no scene bound and world has <=1 scene, default to table-1
    const boundScenes = Object.values(cfg.tables).filter((t) => Boolean(t.sceneId));
    if (boundScenes.length === 0 && (globalThis.game?.scenes?.size ?? 0) <= 1) {
      return "table-1";
    }
    return `scene:${sceneId}`;
  }

  /**
   * Called on `canvasReady`: when a user navigates to another battlefield Scene via Foundry's top bar,
   * automatically align their active table with that Scene's table!
   */
  static syncActiveTableWithCanvas() {
    const sceneId = globalThis.canvas?.scene?.id;
    if (!sceneId) return;
    const bound = TableManager.getBoundTableIdForScene(sceneId);
    const nextTableId =
      bound || ((globalThis.game?.scenes?.size ?? 0) > 1 ? `scene:${sceneId}` : null);
    if (nextTableId && TableManager.clientActiveTableId !== nextTableId) {
      TableManager.clientActiveTableId = nextTableId;
      Hooks.callAll("aosTableChanged", nextTableId, TableManager.getTable(nextTableId));
    }
  }

  /**
   * Determine a user's currently active Table ID.
   * Priority:
   * 1. Currently viewed Scene's bound Table (if viewing a specific table's map!)
   * 2. Local client override (for local user) / User's saved `activeTableId` flag
   * 3. Seat assignment (`attackerUserId` / `defenderUserId` / `spectatorIds`)
   * 4. `"table-1"`
   */
  static getUserTableId(userId = globalThis.game?.user?.id) {
    const isSelf = userId && userId === globalThis.game?.user?.id;
    const user = globalThis.game?.users?.get(userId);
    const cfg = TableManager.getConfig();

    // 1. Check explicit seat or user flag / local selection first if it matches viewed scene or no scene bound
    if (isSelf && TableManager.clientActiveTableId) {
      if (cfg.tables[TableManager.clientActiveTableId] || String(TableManager.clientActiveTableId).startsWith("scene:")) {
        return TableManager.clientActiveTableId;
      }
    }

    // 2. Check viewed scene (on self: canvas.scene.id; on remote user: user.viewedScene)
    const viewedSceneId = isSelf
      ? globalThis.canvas?.scene?.id || user?.viewedScene
      : user?.viewedScene;
    if (viewedSceneId) {
      for (const t of Object.values(cfg.tables)) {
        if (t.sceneId === viewedSceneId) return t.id;
      }
      const sc = globalThis.game?.scenes?.get(viewedSceneId);
      const flagged = sc?.flags?.[SYSTEM_ID]?.tableId;
      if (flagged) return flagged;
    }

    // 3. Check user flag
    const flaggedTable = user?.flags?.[SYSTEM_ID]?.activeTableId;
    if (flaggedTable && (cfg.tables[flaggedTable] || String(flaggedTable).startsWith("scene:"))) {
      return flaggedTable;
    }

    // 4. Check seat assignment in tablesConfig
    for (const t of Object.values(cfg.tables)) {
      if (
        t.attackerUserId === userId ||
        t.defenderUserId === userId ||
        (Array.isArray(t.spectatorIds) && t.spectatorIds.includes(userId))
      ) {
        return t.id;
      }
    }

    // 5. If viewing a distinct unmapped scene when multiple scenes exist, isolate by scene
    if (viewedSceneId && (globalThis.game?.scenes?.size ?? 0) > 1) {
      return `scene:${viewedSceneId}`;
    }

    return Object.keys(cfg.tables)[0] || "table-1";
  }

  static getCurrentUserTable() {
    const tid = TableManager.getUserTableId();
    return (
      TableManager.getTable(tid) || {
        id: "table-1",
        name: "第 1 桌 (Table 1)",
        color: TABLE_COLORS[0],
        sceneId: ""
      }
    );
  }

  /**
   * Switch the local user's active table (and optionally view its linked battlefield Scene!).
   */
  static async setMyActiveTable(tableId, { viewScene = true, notify = true } = {}) {
    TableManager.clientActiveTableId = tableId;
    if (globalThis.game?.user?.setFlag) {
      await game.user.setFlag(SYSTEM_ID, "activeTableId", tableId);
    }

    const table = TableManager.getTable(tableId);
    if (viewScene && table?.sceneId && globalThis.game?.scenes) {
      const sc = game.scenes.get(table.sceneId);
      if (sc && globalThis.canvas?.scene?.id !== sc.id) {
        await sc.view();
      }
    }

    Hooks.callAll("aosTableChanged", tableId, table);
    if (notify && table) {
      ui.notifications?.info(`已切換至【${table.name}】（聊天室戰報與戰局追蹤器已同步切換）！`);
    }
    TableManagerApp.refreshIfOpen();
  }

  /**
   * Update world `tablesConfig` (directly if GM, or via socket forwarding to active GM).
   */
  static async updateConfig(mutator) {
    const next = foundry.utils.deepClone(TableManager.getConfig());
    await mutator(next);

    if (game.user?.isGM) {
      await game.settings.set(SYSTEM_ID, "tablesConfig", next);
    } else {
      game.socket?.emit(`system.${SYSTEM_ID}`, {
        type: "updateTablesConfig",
        config: next
      });
    }
  }

  /**
   * Ensure a Scene has OBSERVER default ownership and navigation enabled so players on that table
   * can independently view & play on that map without GM forcing global scene activation!
   */
  static async makeSceneMultiTableAccessible(scene, tableId = "", tableName = "") {
    if (!scene || !game.user?.isGM) return;
    const observer = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
    const updates = {
      navigation: true,
      "ownership.default": observer
    };
    if (tableId) {
      updates[`flags.${SYSTEM_ID}.tableId`] = tableId;
    }
    if (tableName) {
      const cleanBase = scene.name.replace(/^\[.*?\]\s*/, "");
      updates.navName = `[${tableName.split(" ")[0]}] ${cleanBase}`;
    }
    await scene.update(updates);
  }

  /**
   * Bind a Scene to a Table ID (creating a new table if `tableId === "new"`).
   */
  static async bindSceneToTable(scene, tableId = "table-1") {
    if (!scene) return "table-1";
    let finalId = tableId;

    await TableManager.updateConfig((cfg) => {
      if (tableId === "new" || !cfg.tables[tableId]) {
        const idx = Object.keys(cfg.tables).length + 1;
        finalId = tableId !== "new" && tableId ? tableId : `table-${idx}`;
        cfg.tables[finalId] = {
          id: finalId,
          name: `第 ${idx} 桌 (Table ${idx})`,
          color: TABLE_COLORS[(idx - 1) % TABLE_COLORS.length],
          sceneId: scene.id,
          attackerUserId: "",
          defenderUserId: "",
          spectatorIds: []
        };
      } else {
        cfg.tables[finalId].sceneId = scene.id;
      }
    });

    const tbl = TableManager.getTable(finalId);
    await TableManager.makeSceneMultiTableAccessible(scene, finalId, tbl?.name || finalId);
    return finalId;
  }

  /**
   * Classify any ChatMessage Document or pre-create data into `{ channel: "table" | "global", tableId, tableName, isRollOrSkill }`.
   */
  static classifyMessage(message) {
    const flags = message.flags?.[SYSTEM_ID] || {};
    const hasRolls = Boolean(
      (Array.isArray(message.rolls) && message.rolls.length > 0) ||
        message.isRoll
    );
    const contentStr = String(message.content || "");
    const isSystemCard = Boolean(
      flags.cardType ||
        contentStr.includes("aos-chat-card") ||
        contentStr.includes("dice-roll")
    );
    const isRollOrSkill = hasRolls || isSystemCard;

    // Resolve tableId
    let tableId = flags.tableId || "";
    if (!tableId && message.speaker?.scene) {
      tableId = TableManager.getTableIdForScene(message.speaker.scene) || "";
    }
    if (!tableId) {
      const authorId = message.author?.id || message.author || message.user?.id || message.user || globalThis.game?.user?.id;
      tableId = TableManager.getUserTableId(authorId);
    }

    // CRITICAL INVARIANT: Any roll or skill/system card is strictly table-isolated ("table"), NEVER "global"!
    const channel = isRollOrSkill
      ? "table"
      : flags.channel === "global"
        ? "global"
        : flags.channel === "table"
          ? "table"
          : "global";

    const tbl = TableManager.getTable(tableId);
    return {
      channel,
      tableId,
      tableName: flags.tableName || tbl?.name?.split(" (")[0] || tableId,
      tableColor: tbl?.color || "#475569",
      isRollOrSkill
    };
  }
}

/**
 * ApplicationV2 UI for Multi-Table Lobby, Seat Selection, Map Binding & Table Creation.
 */
export class TableManagerApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: "aos-spearhead-table-manager",
    classes: ["aos-spearhead", "aos-table-manager"],
    position: {
      width: 680,
      height: 640
    },
    window: {
      title: "分桌對戰大廳與桌次管理 (Multi-Table Lobby)",
      icon: "fa-solid fa-table-cells-large",
      resizable: true
    },
    actions: {
      createTable: TableManagerApp.#onCreateTable,
      deleteTable: TableManagerApp.#onDeleteTable,
      renameTable: TableManagerApp.#onRenameTable,
      joinSeat: TableManagerApp.#onJoinSeat,
      switchToTable: TableManagerApp.#onSwitchToTable,
      generateTableScene: TableManagerApp.#onGenerateTableScene,
      openTableTracker: TableManagerApp.#onOpenTableTracker
    }
  };

  static PARTS = {
    lobby: {
      template: `systems/${SYSTEM_ID}/templates/apps/table-manager.hbs`,
      scrollable: [".aos-table-list"]
    }
  };

  static open() {
    if (!TableManagerApp.instance) {
      TableManagerApp.instance = new TableManagerApp();
    }
    TableManagerApp.instance.render({ force: true });
    return TableManagerApp.instance;
  }

  static refreshIfOpen() {
    if (TableManagerApp.instance?.rendered) {
      TableManagerApp.instance.render();
    }
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const myTableId = TableManager.getUserTableId();
    const scenes = Array.from(globalThis.game?.scenes || []).map((s) => ({
      id: s.id,
      name: s.name
    }));

    // Read per-table battle score summary if available
    const allStatesRaw = globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.battleStatesByTable`)
      ? game.settings.get(SYSTEM_ID, "battleStatesByTable") || {}
      : {};

    const tables = TableManager.getTablesList().map((t) => {
      const atkUser = t.attackerUserId ? game.users?.get(t.attackerUserId) : null;
      const defUser = t.defenderUserId ? game.users?.get(t.defenderUserId) : null;
      const spectators = (t.spectatorIds || [])
        .map((uid) => game.users?.get(uid)?.name)
        .filter(Boolean);
      const scene = t.sceneId ? game.scenes?.get(t.sceneId) : null;
      const bState = allStatesRaw[t.id] || null;

      return {
        ...t,
        isMyTable: t.id === myTableId,
        sceneName: scene ? scene.name : "（尚未綁定地圖）",
        hasScene: Boolean(scene),
        attackerName: atkUser ? atkUser.name : "空位（點擊入座）",
        defenderName: defUser ? defUser.name : "空位（點擊入座）",
        isMeAttacker: Boolean(game.user && t.attackerUserId === game.user.id),
        isMeDefender: Boolean(game.user && t.defenderUserId === game.user.id),
        spectatorsText: spectators.length ? spectators.join("、") : "無",
        battleSummary: bState
          ? `第 ${bState.round}/4 輪 ｜ 🔵 ${bState.sides?.attacker?.vp ?? 0} : ${bState.sides?.defender?.vp ?? 0} 🔴`
          : "尚未開局 (0 : 0)",
        scenes: scenes.map((s) => ({ ...s, selected: s.id === t.sceneId }))
      };
    });

    return {
      ...context,
      isGM: Boolean(game.user?.isGM),
      myTableId,
      myTableName: TableManager.getCurrentUserTable()?.name || myTableId,
      tables
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    this.element.querySelectorAll("select[data-table-scene]").forEach((sel) => {
      sel.addEventListener("change", async (ev) => {
        if (!game.user?.isGM) return;
        const tableId = sel.dataset.tableScene;
        const sceneId = ev.target.value;
        await TableManager.updateConfig((cfg) => {
          if (cfg.tables[tableId]) cfg.tables[tableId].sceneId = sceneId;
        });
        if (sceneId) {
          const sc = game.scenes?.get(sceneId);
          const tbl = TableManager.getTable(tableId);
          await TableManager.makeSceneMultiTableAccessible(sc, tableId, tbl?.name);
        }
        ui.notifications.info("已更新桌次綁定戰場地圖（並已開啟玩家獨立瀏覽權限）！");
      });
    });
  }

  static async #onCreateTable() {
    if (!game.user?.isGM) {
      ui.notifications.warn("僅限 GM 可新增對戰桌次！");
      return;
    }
    let createdName = "";
    await TableManager.updateConfig((cfg) => {
      let idx = Object.keys(cfg.tables).length + 1;
      while (cfg.tables[`table-${idx}`]) idx++;
      const id = `table-${idx}`;
      createdName = `第 ${idx} 桌 (Table ${idx})`;
      cfg.tables[id] = {
        id,
        name: createdName,
        color: TABLE_COLORS[(idx - 1) % TABLE_COLORS.length],
        sceneId: "",
        attackerUserId: "",
        defenderUserId: "",
        spectatorIds: []
      };
    });
    ui.notifications.info(`已新增對戰桌次【${createdName}】！`);
  }

  static async #onRenameTable(event, target) {
    if (!game.user?.isGM) return;
    const tableId = target.dataset.tableId;
    const tbl = TableManager.getTable(tableId);
    if (!tbl) return;

    await DialogV2.prompt({
      window: { title: `重新命名桌次 — ${tbl.name}` },
      content: `
        <div class="form-group">
          <label>桌次顯示名稱</label>
          <input type="text" name="tName" value="${foundry.utils.escapeHTML(tbl.name)}" />
        </div>
      `,
      ok: {
        label: "儲存",
        callback: async (ev, btn) => {
          const val = btn.form.elements.tName.value.trim();
          if (!val) return;
          await TableManager.updateConfig((cfg) => {
            if (cfg.tables[tableId]) cfg.tables[tableId].name = val;
          });
        }
      }
    });
  }

  static async #onDeleteTable(event, target) {
    if (!game.user?.isGM) return;
    const tableId = target.dataset.tableId;
    const list = TableManager.getTablesList();
    if (list.length <= 1) {
      ui.notifications.warn("至少需保留 1 張對戰桌次！");
      return;
    }
    const tbl = TableManager.getTable(tableId);
    const ok = await DialogV2.confirm({
      window: { title: `刪除桌次 ${tbl?.name}` },
      content: `<p>確定要移除桌次<strong>【${foundry.utils.escapeHTML(tbl?.name)}】</strong>嗎？（不會刪除已建立的戰場地圖）</p>`
    });
    if (!ok) return;
    await TableManager.updateConfig((cfg) => {
      delete cfg.tables[tableId];
    });
  }

  static async #onJoinSeat(event, target) {
    const tableId = target.dataset.tableId;
    const seat = target.dataset.seat; // "attacker" | "defender" | "spectator" | "leave"
    const uid = game.user?.id;
    if (!uid || !tableId) return;

    await TableManager.updateConfig((cfg) => {
      // Remove user from any other table seats first
      for (const t of Object.values(cfg.tables)) {
        if (t.attackerUserId === uid) t.attackerUserId = "";
        if (t.defenderUserId === uid) t.defenderUserId = "";
        t.spectatorIds = (t.spectatorIds || []).filter((id) => id !== uid);
      }
      const targetTable = cfg.tables[tableId];
      if (!targetTable || seat === "leave") return;

      if (seat === "attacker") targetTable.attackerUserId = uid;
      else if (seat === "defender") targetTable.defenderUserId = uid;
      else if (seat === "spectator") {
        targetTable.spectatorIds = Array.from(new Set([...(targetTable.spectatorIds || []), uid]));
      }
    });

    if (seat !== "leave") {
      await TableManager.setMyActiveTable(tableId, { viewScene: true, notify: true });

      // Also sync player userId into this table's BattleTracker state for blind-hand protection!
      const { BattleTrackerApp } = await import("./battle-tracker.mjs");
      if (seat === "attacker" || seat === "defender") {
        await BattleTrackerApp.updateState((s) => {
          s.sides[seat].userId = uid;
        }, tableId);
      }
    }
  }

  static async #onSwitchToTable(event, target) {
    const tableId = target.dataset.tableId;
    if (!tableId) return;
    await TableManager.setMyActiveTable(tableId, { viewScene: true, notify: true });
  }

  static async #onGenerateTableScene(event, target) {
    if (!game.user?.isGM) {
      ui.notifications.warn("僅限 GM 可生成新戰場場景！");
      return;
    }
    const tableId = target.dataset.tableId;
    const { BattlefieldGenerator } = await import("./battlefield-generator.mjs");
    await BattlefieldGenerator.promptCreateScene({ defaultTableId: tableId });
  }

  static async #onOpenTableTracker(event, target) {
    const tableId = target.dataset.tableId;
    if (tableId) {
      await TableManager.setMyActiveTable(tableId, { viewScene: true, notify: false });
    }
    const { BattleTrackerApp } = await import("./battle-tracker.mjs");
    BattleTrackerApp.open(tableId);
  }
}
