import {
  SYSTEM_ID,
  TURN_PHASES
} from "../constants.mjs";
import { requestGM } from "../utils/player-actions.mjs";
import { measureObjectiveControl } from "../canvas/measurement.mjs";
import { DataPackManager } from "./datapack-manager.mjs";
import { RulesJournalManager } from "./rules-journal.mjs";
import { TableManager, TableManagerApp } from "./table-manager.mjs";
import { show3DDice } from "../utils/integrations.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

/**
 * Capture current controlledBy state of all Objective Tokens on the active Scene (if matching table).
 */
function captureSceneObjectivesSnapshot(tableId = null) {
  const snap = {};
  if (!globalThis.canvas?.ready || !canvas.tokens?.placeables) return snap;
  if (tableId) {
    const tbl = TableManager.getTable(tableId);
    if (tbl?.sceneId && canvas.scene?.id !== tbl.sceneId) return snap;
  }
  for (const t of canvas.tokens.placeables) {
    if (t.actor?.type === "objective") {
      const key = String(t.actor.system.objectiveNumber || t.id);
      snap[key] = t.actor.system.controlledBy || "none";
    }
  }
  return snap;
}

/**
 * Create a fresh initial Spearhead Battle State object for a single Table.
 */
export function createInitialBattleState(overrides = {}) {
  const bp = DataPackManager.getActiveBattlepack(overrides.battlepackId);
  const defaultRealm = overrides.realm || bp.realms?.[0]?.id || "aqshy";
  const tacticDeck = DataPackManager.getActiveTacticDeck(bp.id);
  const allTacticIds = tacticDeck.map((c) => c.id);

  return {
    round: 1,
    maxRounds: 4,
    turnInRound: 1, // 1 or 2
    firstTurnSide: "attacker",
    lastRoundSecondSide: null,
    seizedInitiativeSide: null,
    noDrawSideThisRound: null,
    activeSide: "attacker",
    phaseIndex: 0,
    underdog: "none", // "none" | "attacker" | "defender"
    battlepackId: bp.id,
    realm: defaultRealm,
    deployment: "horizontal",
    terrainLocked: false,
    announcePhases: true,
    hideOpponentHand: false,
    activeTwist: null,
    usedTwistIds: [],
    turnStartObjectives: {},
    sides: {
      attacker: {
        label: "進攻方 Attacker",
        userId: "",
        vp: 0,
        deck: foundry.utils.deepClone(allTacticIds),
        hand: [],
        scored: [],
        discard: []
      },
      defender: {
        label: "防守方 Defender",
        userId: "",
        vp: 0,
        deck: foundry.utils.deepClone(allTacticIds),
        hand: [],
        scored: [],
        discard: []
      }
    },
    ...overrides
  };
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getTacticCardById(id, battlepackId = null) {
  const deck = DataPackManager.getActiveTacticDeck(battlepackId);
  const found = deck.find((c) => c.id === id);
  if (found) return found;
  for (const bp of Object.values(DataPackManager.getActiveBattlepacks())) {
    const alt = bp.tacticDeck?.find((c) => c.id === id);
    if (alt) return alt;
  }
  return null;
}

/**
 * Helper to post a ChatMessage explicitly isolated to a specific Table (`channel: "table", tableId`).
 */
async function postTableChatMessage(tableId, msgData = {}) {
  const tbl = TableManager.getTable(tableId);
  const tableName = tbl?.name?.split(" (")[0] || tableId;
  return ChatMessage.create({
    ...msgData,
    flags: {
      ...(msgData.flags || {}),
      [SYSTEM_ID]: {
        ...(msgData.flags?.[SYSTEM_ID] || {}),
        channel: "table",
        tableId,
        tableName
      }
    }
  });
}

/**
 * Multi-Table Spearhead Battle, Phase, VP, Twist & Battle Tactic Tracker (Foundry VTT v14 ApplicationV2).
 * Each Table (`table-1`, `table-2`, ...) maintains its own completely independent battle state!
 */
export class BattleTrackerApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;
  viewingHandSide = null;
  pinnedTableId = null;

  static DEFAULT_OPTIONS = {
    id: "aos-spearhead-battle-tracker",
    classes: ["aos-spearhead", "aos-battle-tracker"],
    position: {
      width: 880,
      height: 840
    },
    window: {
      title: "先鋒軍戰局追蹤面板 (Spearhead Battle Tracker)",
      icon: "fa-solid fa-chess-rook",
      resizable: true
    },
    actions: {
      setPhase: BattleTrackerApp.#onSetPhase,
      nextPhase: BattleTrackerApp.#onNextPhase,
      prevPhase: BattleTrackerApp.#onPrevPhase,
      switchActiveSide: BattleTrackerApp.#onSwitchActiveSide,
      endTurn: BattleTrackerApp.#onEndTurn,
      rollPriority: BattleTrackerApp.#onRollPriority,
      startNewRound: BattleTrackerApp.#onStartNewRound,
      startRoundSequence: BattleTrackerApp.#onStartRoundSequence,
      resetBattle: BattleTrackerApp.#onResetBattle,
      openRulesJournal: BattleTrackerApp.#onOpenRulesJournal,
      openTableLobby: BattleTrackerApp.#onOpenTableLobby,
      adjustVp: BattleTrackerApp.#onAdjustVp,
      syncObjectivesOnly: BattleTrackerApp.#onSyncObjectivesOnly,
      scoreObjectives: BattleTrackerApp.#onScoreObjectives,
      setRealm: BattleTrackerApp.#onSetRealm,
      drawTwist: BattleTrackerApp.#onDrawTwist,
      viewHand: BattleTrackerApp.#onViewHand,
      drawTacticsTo3: BattleTrackerApp.#onDrawTacticsTo3,
      scoreTacticCard: BattleTrackerApp.#onScoreTacticCard,
      useCommandCard: BattleTrackerApp.#onUseCommandCard,
      discardTacticCard: BattleTrackerApp.#onDiscardTacticCard,
      editSideNames: BattleTrackerApp.#onEditSideNames,
      selectedTokenAction: BattleTrackerApp.#onSelectedTokenAction,
      focusCombatToken: BattleTrackerApp.#onFocusCombatToken,
      cycleTokenStrikeOrder: BattleTrackerApp.#onCycleTokenStrikeOrder,
      toggleTokenFought: BattleTrackerApp.#onToggleTokenFought
    }
  };

  static PARTS = {
    tracker: {
      template: `systems/${SYSTEM_ID}/templates/apps/battle-tracker.hbs`,
      scrollable: [".aos-tracker-scroll"]
    }
  };

  static open(tableId = null) {
    if (!BattleTrackerApp.instance) {
      BattleTrackerApp.instance = new BattleTrackerApp();
    }
    if (tableId) {
      BattleTrackerApp.instance.pinnedTableId = tableId;
    } else {
      BattleTrackerApp.instance.pinnedTableId = null;
    }
    BattleTrackerApp.instance.render({ force: true });
    return BattleTrackerApp.instance;
  }

  static refreshIfOpen() {
    if (BattleTrackerApp.instance?.rendered) {
      BattleTrackerApp.instance.render();
    }
    globalThis.Hooks?.callAll?.("aosBattleStateChanged");
  }

  getActiveTableId() {
    return this.pinnedTableId || TableManager.getUserTableId();
  }

  /**
   * Read per-table battle state (migrating legacy single-table `battleState` into `table-1` automatically).
   */
  static getState(tableId = null) {
    const resolvedTableId =
      tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();

    let byTable = {};
    if (globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.battleStatesByTable`)) {
      byTable = game.settings.get(SYSTEM_ID, "battleStatesByTable") || {};
    }

    let raw = byTable[resolvedTableId];
    if (!raw && resolvedTableId === "table-1" && globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.battleState`)) {
      raw = game.settings.get(SYSTEM_ID, "battleState");
    }

    if (!raw || !raw.sides) return createInitialBattleState();
    return foundry.utils.mergeObject(
      createInitialBattleState({ battlepackId: raw.battlepackId }),
      raw,
      { inplace: false }
    );
  }

  static async updateState(mutator, tableId = null) {
    const resolvedTableId =
      tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    const current = BattleTrackerApp.getState(resolvedTableId);
    const next = foundry.utils.deepClone(current);
    await mutator(next);

    if (game.user.isGM) {
      const all = foundry.utils.deepClone(
        game.settings.settings.has(`${SYSTEM_ID}.battleStatesByTable`)
          ? game.settings.get(SYSTEM_ID, "battleStatesByTable") || {}
          : {}
      );
      all[resolvedTableId] = next;
      await game.settings.set(SYSTEM_ID, "battleStatesByTable", all);
    } else {
      await requestGM("updateBattleState", { tableId: resolvedTableId, state: next });
    }
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const activeTableId = this.getActiveTableId();
    const activeTable = TableManager.getTable(activeTableId) || TableManager.getCurrentUserTable();
    const allTables = TableManager.getTablesList().map((t) => ({
      id: t.id,
      name: t.name.split(" (")[0],
      selected: t.id === activeTableId
    }));
    if (!allTables.some((t) => t.id === activeTableId)) {
      allTables.push({ id: activeTableId, name: activeTable.name, selected: true });
    }

    const state = BattleTrackerApp.getState(activeTableId);
    const currentPhase = TURN_PHASES[state.phaseIndex] ?? TURN_PHASES[0];

    if (!this.viewingHandSide) {
      const uid = game.user?.id;
      if (uid && (state.sides.defender.userId === uid || activeTable.defenderUserId === uid)) {
        this.viewingHandSide = "defender";
      } else {
        this.viewingHandSide = "attacker";
      }
    }

    const battlepacks = DataPackManager.getActiveBattlepacks();
    const activeBp = DataPackManager.getActiveBattlepack(state.battlepackId);
    const battlepackList = Object.values(battlepacks).map((b) => ({
      id: b.id,
      label: b.label,
      selected: b.id === activeBp.id
    }));
    const realmButtons = (activeBp.realms || []).map((r) => ({
      ...r,
      isActive: r.id === state.realm
    }));
    const activeRealmDef =
      realmButtons.find((r) => r.isActive) || realmButtons[0] || { theme: "orange" };

    const phases = TURN_PHASES.map((p, idx) => ({
      ...p,
      index: idx,
      isActive: idx === state.phaseIndex,
      isDone: idx < state.phaseIndex
    }));

    const handSideKey = this.viewingHandSide;
    const handSide = state.sides[handSideKey];
    const oppSideKey = handSideKey === "attacker" ? "defender" : "attacker";
    const oppSide = state.sides[oppSideKey];

    // Check multiplayer blind-hand protection (supports either BattleTracker userId OR Table seat userId!)
    const effectiveSideUser =
      handSide.userId ||
      (handSideKey === "attacker" ? activeTable.attackerUserId : activeTable.defenderUserId) ||
      "";
    const effectiveOppUser =
      oppSide.userId ||
      (oppSideKey === "attacker" ? activeTable.attackerUserId : activeTable.defenderUserId) ||
      "";

    let isHandHiddenForViewer = false;
    if (state.hideOpponentHand && !game.user?.isGM) {
      const uid = game.user?.id;
      if (effectiveSideUser && effectiveSideUser !== uid) {
        isHandHiddenForViewer = true;
      } else if (!effectiveSideUser && effectiveOppUser === uid) {
        isHandHiddenForViewer = true;
      }
    }

    const handCards = (handSide.hand || [])
      .map((id) => getTacticCardById(id, activeBp.id))
      .filter(Boolean);
    const scoredCards = (handSide.scored || [])
      .map((id) => getTacticCardById(id, activeBp.id))
      .filter(Boolean);
    const discardCards = (handSide.discard || [])
      .map((id) => getTacticCardById(id, activeBp.id))
      .filter(Boolean);

    const isViewingThisTablesScene =
      !activeTable.sceneId || globalThis.canvas?.scene?.id === activeTable.sceneId;

    const controlledToken =
      isViewingThisTablesScene && globalThis.canvas?.ready
        ? canvas.tokens.controlled?.[0] ?? null
        : null;
    const controlledUnit =
      controlledToken?.actor?.type === "unit" ? controlledToken.actor : null;

    let combatGroups = null;
    if (
      isViewingThisTablesScene &&
      currentPhase.id === "combat" &&
      globalThis.canvas?.ready &&
      canvas.tokens?.placeables
    ) {
      const groups = { first: [], normal: [], last: [], done: [] };
      for (const t of canvas.tokens.placeables) {
        const a = t.actor;
        if (!a || a.type !== "unit" || (a.system.health?.value ?? 0) <= 0) continue;
        const order = a.system.turnState?.strikeOrder || "normal";
        const fought = Boolean(a.system.turnState?.fought);
        const entry = {
          tokenId: t.id,
          name: t.name,
          side: a.system.side,
          isAttacker: a.system.side === "attacker",
          charged: Boolean(a.system.turnState?.charged),
          strikeOrder: order,
          strikeBadge: order === "first" ? "⚡先攻" : order === "last" ? "🐢後攻" : "一般",
          fought
        };
        if (fought) groups.done.push(entry);
        else if (order === "first") groups.first.push(entry);
        else if (order === "last") groups.last.push(entry);
        else groups.normal.push(entry);
      }
      combatGroups = groups;
    }

    const underdogLabel =
      state.underdog === "attacker"
        ? state.sides.attacker.label
        : state.underdog === "defender"
          ? state.sides.defender.label
          : "平手（無劣勢方 None）";

    const isNoDrawLocked = state.noDrawSideThisRound === handSideKey;

    return {
      ...context,
      activeTableId,
      activeTableName: activeTable.name.split(" (")[0],
      allTables,
      state,
      battlepackList,
      hasMultipleBattlepacks: battlepackList.length > 1,
      realmButtons,
      activeRealmTheme: activeRealmDef.theme || "orange",
      phases,
      currentPhase,
      isAttackerActive: state.activeSide === "attacker",
      activeSideLabel: state.sides[state.activeSide]?.label ?? state.activeSide,
      underdogLabel,
      viewingHandSide: handSideKey,
      viewingAttackerHand: handSideKey === "attacker",
      handSide,
      isHandHiddenForViewer,
      isNoDrawLocked,
      handCards,
      scoredCards,
      discardCards,
      deckRemaining: handSide.deck?.length ?? 0,
      scoredCount: handSide.scored?.length ?? 0,
      discardCount: handSide.discard?.length ?? 0,
      controlledUnit,
      combatGroups
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);

    const tblSelect = this.element.querySelector("select[name='trackerTableSelect']");
    tblSelect?.addEventListener("change", async (ev) => {
      const nextTid = ev.target.value;
      this.pinnedTableId = null;
      this.viewingHandSide = null;
      await TableManager.setMyActiveTable(nextTid, { viewScene: true, notify: true });
      this.render();
    });

    const bpSelect = this.element.querySelector("select[name='battlepackSelect']");
    bpSelect?.addEventListener("change", async (ev) => {
      const newBpId = ev.target.value;
      const tid = this.getActiveTableId();
      const bp = DataPackManager.getActiveBattlepack(newBpId);
      const allIds = DataPackManager.getActiveTacticDeck(bp.id).map((c) => c.id);
      await BattleTrackerApp.updateState((s) => {
        s.battlepackId = bp.id;
        s.realm = bp.realms?.[0]?.id || "aqshy";
        s.usedTwistIds = [];
        s.activeTwist = null;
        if (
          s.round === 1 &&
          s.sides.attacker.scored.length === 0 &&
          s.sides.defender.scored.length === 0
        ) {
          s.sides.attacker.deck = foundry.utils.deepClone(allIds);
          s.sides.attacker.hand = [];
          s.sides.attacker.discard = [];
          s.sides.defender.deck = foundry.utils.deepClone(allIds);
          s.sides.defender.hand = [];
          s.sides.defender.discard = [];
        }
      }, tid);
      ui.notifications.info(`已切換本桌對戰包為【${bp.label}】！`);
    });
  }

  /**
   * Reset turn flags ONLY for units placed on THIS table's Scene (so other tables' units are untouched!).
   */
  static async resetUnitsForSide(side, { tableId = null, resetRoundAbilities = false } = {}) {
    if (!game.user.isGM) return;
    const tid = tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    const tbl = TableManager.getTable(tid);
    const targetScene =
      (tbl?.sceneId && game.scenes?.get(tbl.sceneId)) ||
      (String(tid).startsWith("scene:") ? game.scenes?.get(String(tid).slice(6)) : null) ||
      globalThis.canvas?.scene ||
      null;

    if (targetScene && targetScene.tokens?.size > 0) {
      const seenActorIds = new Set();
      for (const t of targetScene.tokens) {
        const actor = t.actor;
        if (!actor || actor.type !== "unit") continue;
        if (side !== "all" && actor.system.side !== side) continue;
        if (t.isLinked) {
          if (seenActorIds.has(actor.id)) continue;
          seenActorIds.add(actor.id);
        }
        await actor.resetTurnState({ resetRoundAbilities });
      }
      return;
    }

    // Fallback only if no tokens placed on scene yet (single-table sheet play)
    if (TableManager.getTablesList().length <= 1) {
      const units = game.actors.filter(
        (a) => a.type === "unit" && (side === "all" || a.system.side === side)
      );
      for (const u of units) {
        await u.resetTurnState({ resetRoundAbilities });
      }
    }
  }

  static #onOpenTableLobby() {
    TableManagerApp.open();
  }

  static async #onOpenRulesJournal() {
    const j = await RulesJournalManager.ensureCoreRulebook({ forceUpdate: false, openAfter: true });
    if (!j) {
      ui.notifications.warn("請由 GM 點擊一次以初始化世界規則日誌！");
    }
  }

  static async setPhase(index, tableId = null) {
    const tid = tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    const clamped = Math.max(0, Math.min(TURN_PHASES.length - 1, Number(index) || 0));
    const state = BattleTrackerApp.getState(tid);
    const phase = TURN_PHASES[clamped] ?? TURN_PHASES[0];
    await BattleTrackerApp.updateState(async (s) => {
      s.phaseIndex = clamped;
      if (clamped === 0) {
        s.turnStartObjectives = captureSceneObjectivesSnapshot(tid);
      }
    }, tid);
    if (state.announcePhases && clamped !== state.phaseIndex) {
      await postTableChatMessage(tid, {
        content: `
          <div class="aos-chat-card">
            <header class="aos-card-header" style="background:${phase.color};">
              <span class="phase-tag">第 ${state.round}/${state.maxRounds} 輪 · 第 ${state.turnInRound}/2 回合 · ${state.sides[state.activeSide].label}</span>
              <h4><i class="${phase.icon}"></i> 進入【${phase.label}】</h4>
            </header>
            <div class="aos-card-body">
              <p class="aos-rule-hint" style="margin:0;">${phase.reminder}</p>
            </div>
          </div>
        `
      });
    }
  }

  static async prevPhase(tableId = null) {
    const tid = tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    const state = BattleTrackerApp.getState(tid);
    await BattleTrackerApp.setPhase(Math.max(0, state.phaseIndex - 1), tid);
  }

  static async nextPhase(tableId = null) {
    const tid = tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    const state = BattleTrackerApp.getState(tid);
    if (state.phaseIndex < TURN_PHASES.length - 1) {
      await BattleTrackerApp.setPhase(state.phaseIndex + 1, tid);
    } else {
      await BattleTrackerApp.endTurn(tid);
    }
  }

  static async switchActiveSide(side, tableId = null) {
    if (side !== "attacker" && side !== "defender") return;
    const tid = tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    await BattleTrackerApp.updateState((s) => {
      s.activeSide = side;
      if (s.turnInRound === 1 && s.phaseIndex === 0) {
        s.firstTurnSide = side;
        if (s.round >= 2 && s.lastRoundSecondSide === side) {
          s.seizedInitiativeSide = side;
          const opp = side === "attacker" ? "defender" : "attacker";
          const deficit = s.sides[opp].vp - s.sides[side].vp;
          s.noDrawSideThisRound = s.underdog === side && deficit >= 5 ? null : side;
        } else {
          s.seizedInitiativeSide = null;
          s.noDrawSideThisRound = null;
        }
      }
      s.turnStartObjectives = captureSceneObjectivesSnapshot(tid);
    }, tid);
  }

  static async endTurn(tableId = null) {
    const tid = tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    const state = BattleTrackerApp.getState(tid);
    if (state.turnInRound === 1) {
      const nextSide = state.activeSide === "attacker" ? "defender" : "attacker";
      const snap = captureSceneObjectivesSnapshot(tid);
      await BattleTrackerApp.updateState((s) => {
        s.turnInRound = 2;
        s.activeSide = nextSide;
        s.phaseIndex = 0;
        s.turnStartObjectives = snap;
      }, tid);
      await BattleTrackerApp.resetUnitsForSide(nextSide, { tableId: tid });
      await postTableChatMessage(tid, {
        content: `
          <div class="aos-chat-card">
            <header class="aos-card-header phase-purple">
              <span class="phase-tag">第 ${state.round}/${state.maxRounds} 輪 · 下半回合 (2/2)</span>
              <h4>輪到【${state.sides[nextSide].label}】開始回合！</h4>
            </header>
            <div class="aos-card-body">
              <p class="aos-rule-hint" style="margin:0;">已自動重置本桌 ${state.sides[nextSide].label} 所有單位行動標記，進入【英雄階段】，並已記錄回合初目標點控制狀態。</p>
            </div>
          </div>
        `
      });
    } else if (state.round >= state.maxRounds) {
      const atkVp = state.sides.attacker.vp;
      const defVp = state.sides.defender.vp;
      const winner =
        atkVp > defVp
          ? `🏆 【${state.sides.attacker.label}】獲勝！`
          : defVp > atkVp
            ? `🏆 【${state.sides.defender.label}】獲勝！`
            : "⚔️ 雙方平手 Draw！";
      await postTableChatMessage(tid, {
        content: `
          <div class="aos-chat-card">
            <header class="aos-card-header phase-gold">
              <span class="phase-tag">先鋒軍第 ${state.maxRounds} 輪結束 · 本桌戰局終結 Battle Complete</span>
              <h4>${winner}</h4>
            </header>
            <div class="aos-card-body">
              <p class="aos-highlight-stat">${state.sides.attacker.label}：<strong>${atkVp} VP</strong> vs ${state.sides.defender.label}：<strong>${defVp} VP</strong></p>
            </div>
          </div>
        `
      });
    } else {
      await BattleTrackerApp.advanceToNextRound(tid, { autoSetup: true });
    }
  }

  /**
   * One-click Start-of-Round automation:
   * 1. Recalculate Underdog from VP
   * 2. Roll Priority (1D6 vs 1D6, tie breaks to prior first-turn side)
   * 3. Detect Seizing the Initiative no-draw penalty (exempt if Underdog trailing >= 5 VP)
   * 4. Draw this round's Realm Twist card (no duplicate)
   * 5. Draw Battle Tactic cards up to 3 for both sides (skipping locked side)
   * 6. Post a single rich Start-of-Round card to this Table's isolated chat tab!
   */
  static async runStartOfRoundSequence(tableId = null, { forceRoll = true, forceDrawTwist = true, forceDrawTactics = true } = {}) {
    const tid = tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    const state = BattleTrackerApp.getState(tid);

    let atkRoll = null;
    let defRoll = null;
    let winnerSide = state.firstTurnSide || "attacker";
    let tieNote = "";

    if (forceRoll) {
      let rerolls = 0;
      atkRoll = await new foundry.dice.Roll("1d6").evaluate();
      defRoll = await new foundry.dice.Roll("1d6").evaluate();
      while (atkRoll.total === defRoll.total && rerolls < 20) {
        rerolls++;
        atkRoll = await new foundry.dice.Roll("1d6").evaluate();
        defRoll = await new foundry.dice.Roll("1d6").evaluate();
      }
      if (atkRoll.total > defRoll.total) {
        winnerSide = "attacker";
      } else if (defRoll.total > atkRoll.total) {
        winnerSide = "defender";
      } else {
        winnerSide = state.firstTurnSide || "attacker";
        tieNote = `（連續平手 20 次，暫由【${state.sides[winnerSide].label}】勝出）`;
      }
      if (rerolls > 0 && atkRoll.total !== defRoll.total) {
        tieNote = `（先前平手已自動重擲 ${rerolls} 次分出勝負）`;
      }
    }

    // Determine Underdog & Seizing the Initiative
    const atkVp = state.sides.attacker.vp;
    const defVp = state.sides.defender.vp;
    let underdog = "none";
    if (atkVp < defVp) underdog = "attacker";
    else if (defVp < atkVp) underdog = "defender";

    let seizedSide = null;
    let noDrawSide = null;
    let seizedNote = "";
    if (state.round >= 2 && state.lastRoundSecondSide === winnerSide) {
      seizedSide = winnerSide;
      const opp = winnerSide === "attacker" ? "defender" : "attacker";
      const deficit = state.sides[opp].vp - state.sides[winnerSide].vp;
      if (underdog === winnerSide && deficit >= 5) {
        noDrawSide = null;
        seizedNote = `💡 奪取先手雙回合，但因身為劣勢方落後 <strong>${deficit} VP (≥5)</strong>，<strong>豁免禁抽牌懲罰</strong>！`;
      } else {
        noDrawSide = winnerSide;
        seizedNote = `⚠️ 觸發奪取先手（雙回合）：<strong>${state.sides[winnerSide].label}</strong> 本輪<strong>不可抽戰術卡</strong>！`;
      }
    }

    // Pick Twist Card if needed
    const twistDecks = DataPackManager.getActiveTwistDecks();
    const bp = DataPackManager.getActiveBattlepack(state.battlepackId);
    const realmDef =
      (bp.realms || []).find((r) => r.id === state.realm) || {
        label: state.realm,
        theme: "orange"
      };
    const twistDeck = twistDecks[state.realm] ?? twistDecks.aqshy ?? [];
    let pickedTwist = state.activeTwist;
    let usedTwistIds = [...(state.usedTwistIds || [])];
    if (forceDrawTwist && twistDeck.length > 0) {
      let avail = twistDeck.filter((c) => !usedTwistIds.includes(c.id));
      if (avail.length === 0) {
        avail = twistDeck;
        usedTwistIds = [];
      }
      pickedTwist = avail[Math.floor(Math.random() * avail.length)];
      usedTwistIds.push(pickedTwist.id);
    }

    const drawnCounts = { attacker: 0, defender: 0 };
    const snap = captureSceneObjectivesSnapshot(tid);

    await BattleTrackerApp.updateState((s) => {
      s.underdog = underdog;
      s.firstTurnSide = winnerSide;
      s.activeSide = winnerSide;
      s.turnInRound = 1;
      s.phaseIndex = 0;
      s.seizedInitiativeSide = seizedSide;
      s.noDrawSideThisRound = noDrawSide;
      s.turnStartObjectives = snap;
      if (pickedTwist) {
        s.activeTwist = pickedTwist;
        s.usedTwistIds = usedTwistIds;
      }

      if (forceDrawTactics) {
        for (const sideKey of ["attacker", "defender"]) {
          if (noDrawSide === sideKey) continue;
          const p = s.sides[sideKey];
          const shuffled = shuffleArray(p.deck || []);
          while (p.hand.length < 3 && shuffled.length > 0) {
            p.hand.push(shuffled.pop());
            drawnCounts[sideKey]++;
          }
          p.deck = shuffled;
        }
      }
    }, tid);

    const updated = BattleTrackerApp.getState(tid);
    const underdogLabel =
      underdog === "none"
        ? "雙方 VP 平手（無劣勢方）"
        : `${updated.sides[underdog].label}（落後 ${Math.abs(atkVp - defVp)} VP）`;

    const diceHtml =
      atkRoll && defRoll
        ? `<p style="margin:0 0 6px;"><strong>先攻擲骰：</strong>${updated.sides.attacker.label} <span class="die-pip hit">${atkRoll.total}</span> vs ${updated.sides.defender.label} <span class="die-pip hit">${defRoll.total}</span> ➔ <strong>${updated.sides[winnerSide].label} 先手</strong></p>${tieNote ? `<p class="aos-rule-hint" style="margin:0 0 4px;">${tieNote}</p>` : ""}`
        : "";

    const drawSummary = `🔵 進攻方抽 <b>${drawnCounts.attacker}</b> 張（手牌 ${updated.sides.attacker.hand.length}/3）｜ 🔴 防守方抽 <b>${drawnCounts.defender}</b> 張（手牌 ${updated.sides.defender.hand.length}/3）`;

    await postTableChatMessage(tid, {
      rolls: atkRoll && defRoll ? [atkRoll, defRoll] : [],
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-gold">
            <span class="phase-tag">第 ${updated.round} / ${updated.maxRounds} 戰鬥輪次開始 · 擲骰 ＆ 抽牌完成</span>
            <h4><i class="fa-solid fa-dice"></i> ${updated.sides[winnerSide].label} 先手開始【英雄階段】！</h4>
          </header>
          <div class="aos-card-body">
            ${diceHtml}
            <p style="margin:0 0 5px;"><strong>劣勢方 (Underdog)：</strong>${underdogLabel}</p>
            ${seizedNote ? `<p class="aos-damage-alert" style="margin:4px 0;font-size:12px;">${seizedNote}</p>` : ""}
            ${
              pickedTwist
                ? `<div class="active-twist-box" style="margin:6px 0;"><strong>🌀 本輪轉折卡（${realmDef.label}）：${pickedTwist.name}</strong><p>${pickedTwist.summary}</p></div>`
                : ""
            }
            <p class="aos-highlight-stat" style="margin:6px 0 0;font-size:12px;"><strong>🃏 戰術卡抽牌：</strong>${drawSummary}</p>
          </div>
        </div>
      `
    });

    globalThis.ui?.notifications?.info(
      `第 ${updated.round} 輪開局完成：${updated.sides[winnerSide].label} 先手 ｜ 抽轉折卡與雙方戰術手牌！`
    );
    return updated;
  }

  static async advanceToNextRound(tableId, { autoSetup = false } = {}) {
    const tid = tableId || TableManager.getUserTableId();
    const prev = BattleTrackerApp.getState(tid);
    const snap = captureSceneObjectivesSnapshot(tid);

    await BattleTrackerApp.updateState((s) => {
      const prevFirst = s.firstTurnSide || "attacker";
      s.lastRoundSecondSide = prevFirst === "attacker" ? "defender" : "attacker";
      s.seizedInitiativeSide = null;
      s.noDrawSideThisRound = null;
      s.round = Math.min(s.maxRounds, s.round + 1);
      s.turnInRound = 1;
      s.phaseIndex = 0;
      s.activeTwist = null;
      s.turnStartObjectives = snap;

      if (s.sides.attacker.vp < s.sides.defender.vp) s.underdog = "attacker";
      else if (s.sides.defender.vp < s.sides.attacker.vp) s.underdog = "defender";
      else s.underdog = "none";
    }, tid);

    await BattleTrackerApp.resetUnitsForSide("all", { tableId: tid, resetRoundAbilities: true });

    if (autoSetup && prev.round < prev.maxRounds) {
      return BattleTrackerApp.runStartOfRoundSequence(tid);
    }

    const updated = BattleTrackerApp.getState(tid);
    const underdogText =
      updated.underdog === "none"
        ? "雙方 VP 平手（無劣勢方）"
        : `${updated.sides[updated.underdog].label}（落後 ${Math.abs(updated.sides.attacker.vp - updated.sides.defender.vp)} VP）`;

    await postTableChatMessage(tid, {
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-dark">
            <span class="phase-tag">新戰鬥輪次開始 Start of Battle Round</span>
            <h4>進入第 ${updated.round} / ${updated.maxRounds} 戰鬥輪次！</h4>
          </header>
          <div class="aos-card-body">
            <p style="margin:0 0 6px;">本輪<strong>劣勢方 (Underdog)</strong>：<strong>${underdogText}</strong></p>
            <p class="aos-rule-hint" style="margin:0;">點擊上方或戰局面板的<strong>「🎲 開輪擲骰抽牌」</strong>即可一鍵完成先攻擲骰、抽轉折卡與雙方戰術手牌補滿 3 張！</p>
          </div>
        </div>
      `
    });
    return updated;
  }

  static async #onSetPhase(event, target) {
    await BattleTrackerApp.setPhase(Number(target.dataset.index || 0), this.getActiveTableId());
  }

  static async #onPrevPhase() {
    await BattleTrackerApp.prevPhase(this.getActiveTableId());
  }

  static async #onNextPhase() {
    await BattleTrackerApp.nextPhase(this.getActiveTableId());
  }

  static async #onSwitchActiveSide(event, target) {
    await BattleTrackerApp.switchActiveSide(target.dataset.side, this.getActiveTableId());
  }

  static async #onEndTurn() {
    await BattleTrackerApp.endTurn(this.getActiveTableId());
  }

  static async #onStartNewRound() {
    await BattleTrackerApp.advanceToNextRound(this.getActiveTableId(), { autoSetup: true });
  }

  static async #onStartRoundSequence() {
    await BattleTrackerApp.runStartOfRoundSequence(this.getActiveTableId());
  }

  static async setDeployment(deployment, tableId = null, { notify = true } = {}) {
    const mode = deployment === "diagonal" ? "diagonal" : "horizontal";
    const tid = tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    await BattleTrackerApp.updateState((s) => {
      s.deployment = mode;
    }, tid);

    // If the table's scene uses an SVG wireframe map, swap it to match horizontal/diagonal
    try {
      const { BattlefieldGenerator } = await import("./battlefield-generator.mjs");
      const tbl = TableManager.getTable(tid);
      const scene =
        (tbl?.sceneId && globalThis.game?.scenes?.get?.(tbl.sceneId)) ||
        globalThis.canvas?.scene ||
        null;
      if (scene && globalThis.game?.user?.isGM) {
        const curBg = BattlefieldGenerator.getSceneBackgroundSrc(scene);
        if (curBg.endsWith(".svg") && curBg.includes(`systems/${SYSTEM_ID}/assets/maps/`)) {
          const isJade = curBg.includes("ghyran");
          const nextSvg = `systems/${SYSTEM_ID}/assets/maps/${isJade ? "ghyran" : "aqshy"}-${mode}.svg`;
          if (nextSvg !== curBg) {
            await BattlefieldGenerator.applySceneBackground(
              scene,
              nextSvg,
              isJade ? "#14261c" : "#261512"
            );
          }
        }
      }
    } catch {
      // Ignore if running in headless test
    }

    try {
      const { DeploymentOverlay } = await import("../canvas/deployment-overlay.mjs");
      DeploymentOverlay.visible = true;
      DeploymentOverlay.draw();
    } catch {
      // Ignore in headless tests
    }

    globalThis.Hooks?.callAll?.("aosBattleStateChanged");
    if (notify) {
      globalThis.ui?.notifications?.info?.(
        `已切換本桌部署方式為【${mode === "diagonal" ? "斜邊部署 Diagonal" : "對邊部署 Horizontal"}】！`
      );
    }
    return mode;
  }

  static async #onRollPriority() {
    const tid = this.getActiveTableId();
    await BattleTrackerApp.runPriorityRollOff(tid);
  }

  /**
   * Build HTML for the interactive player Priority Roll-Off chat card.
   */
  static buildRollOffCardHtml(state, ro = {}) {
    const round = ro.round ?? state?.round ?? 1;
    const isR1 = round === 1;
    const tid = ro.tableId || TableManager.getUserTableId() || null;
    const tbl = tid ? TableManager.getTable(tid) : null;
    const seatAUid = tbl?.attackerUserId || state?.sides?.attacker?.userId || "";
    const seatBUid = tbl?.defenderUserId || state?.sides?.defender?.userId || "";
    const seatAUser = seatAUid ? globalThis.game?.users?.get?.(seatAUid) : null;
    const seatBUser = seatBUid ? globalThis.game?.users?.get?.(seatBUid) : null;

    const seatAName = seatAUser?.name || "";
    const seatBName = seatBUser?.name || "";

    const atkLabel = isR1
      ? foundry.utils.escapeHTML(seatAName || "玩家 1")
      : foundry.utils.escapeHTML(
          seatAName
            ? `${state?.sides?.attacker?.label || "進攻方"} · ${seatAName}`
            : state?.sides?.attacker?.label || "進攻方 Attacker"
        );
    const defLabel = isR1
      ? foundry.utils.escapeHTML(seatBName || "玩家 2")
      : foundry.utils.escapeHTML(
          seatBName
            ? `${state?.sides?.defender?.label || "防守方"} · ${seatBName}`
            : state?.sides?.defender?.label || "防守方 Defender"
        );

    const hasAtk = Number.isFinite(ro.attacker);
    const hasDef = Number.isFinite(ro.defender);
    const resolved = Boolean(ro.resolved);
    const winnerLabel = ro.winnerSide
      ? ro.winnerSide === "attacker"
        ? (ro.attackerRoller ? foundry.utils.escapeHTML(ro.attackerRoller) : atkLabel)
        : (ro.defenderRoller ? foundry.utils.escapeHTML(ro.defenderRoller) : defLabel)
      : "";

    const curUid = globalThis.game?.user?.id || "";
    const isGM = Boolean(globalThis.game?.user?.isGM);
    const curRolledAtk = Boolean(curUid && ro.attackerUserId && ro.attackerUserId === curUid);
    const curRolledDef = Boolean(curUid && ro.defenderUserId && ro.defenderUserId === curUid);
    const lockAtkBtn =
      !isGM && (curRolledDef || (seatAUid && curUid && seatAUid !== curUid));
    const lockDefBtn =
      !isGM && (curRolledAtk || (seatBUid && curUid && seatBUid !== curUid));

    const atkBtnText = seatAName ? `${foundry.utils.escapeHTML(seatAName)} 點這裡擲 1D6` : `擲 1D6（${atkLabel}）`;
    const defBtnText = seatBName ? `${foundry.utils.escapeHTML(seatBName)} 點這裡擲 1D6` : `擲 1D6（${defLabel}）`;
    const atkLockTitle = seatAUid && curUid && seatAUid !== curUid
      ? `這是 ${foundry.utils.escapeHTML(seatAName)} 的按鈕，請點你自己的`
      : "你已擲過另一邊，請由另一位玩家擲骰";
    const defLockTitle = seatBUid && curUid && seatBUid !== curUid
      ? `這是 ${foundry.utils.escapeHTML(seatBName)} 的按鈕，請點你自己的`
      : "你已擲過另一邊，請由另一位玩家擲骰";

    const atkControl = hasAtk
      ? `<span class="die-pip hit" style="font-size:15px;padding:2px 10px;">${ro.attacker}</span>${ro.attackerRoller ? `<small style="opacity:0.8;margin-left:4px;">(${foundry.utils.escapeHTML(ro.attackerRoller)})</small>` : ""}`
      : `<button type="button" class="aos-chat-btn primary" data-aos-rolloff="attacker" ${lockAtkBtn ? `disabled title="${atkLockTitle}"` : ""}><i class="fa-solid fa-dice-d6"></i> ${atkBtnText}</button>`;

    const defControl = hasDef
      ? `<span class="die-pip hit" style="font-size:15px;padding:2px 10px;">${ro.defender}</span>${ro.defenderRoller ? `<small style="opacity:0.8;margin-left:4px;">(${foundry.utils.escapeHTML(ro.defenderRoller)})</small>` : ""}`
      : `<button type="button" class="aos-chat-btn danger" data-aos-rolloff="defender" ${lockDefBtn ? `disabled title="${defLockTitle}"` : ""}><i class="fa-solid fa-dice-d6"></i> ${defBtnText}</button>`;

    const bothNamedPrompt =
      seatAName && seatBName
        ? `請 ${foundry.utils.escapeHTML(seatAName)} 與 ${foundry.utils.escapeHTML(seatBName)} 各點自己的按鈕！`
        : "請兩位玩家各點一顆擲 1D6（贏家選攻守）！";

    const headerTitle = resolved
      ? isR1
        ? `<i class="fa-solid fa-trophy"></i> 拼點贏家：【${winnerLabel}】→ 決定攻守方`
        : `<i class="fa-solid fa-trophy"></i> 拼點贏家：【${winnerLabel}】`
      : isR1
        ? `<i class="fa-solid fa-dice"></i> ${bothNamedPrompt}`
        : `<i class="fa-solid fa-dice"></i> 請雙方玩家各點擊自己的按鈕擲出 1D6！`;

    const tieNotice = ro.tieNotice
      ? `<p class="aos-damage-alert" style="margin:6px 0 0;font-size:12px;">${ro.tieNotice}</p>`
      : "";

    const autoBtn = !resolved
      ? `<div style="margin-top:8px;text-align:right;">
           <button type="button" class="aos-chat-btn" style="font-size:11px;opacity:0.85;" data-aos-rolloff="auto" title="單人測試或 GM 代雙方一次擲完">
             <i class="fa-solid fa-bolt"></i> 系統代雙方擲骰
           </button>
         </div>`
      : "";

    return `
      <div class="aos-chat-card" data-aos-rolloff-card="1">
        <header class="aos-card-header phase-gold">
          <span class="phase-tag">${isR1 ? "戰前擲骰決定攻守 Roll-Off" : `第 ${round} 輪 · 先攻擲骰 Priority Roll`}</span>
          <h4>${headerTitle}</h4>
        </header>
        <div class="aos-card-body">
          <div style="display:flex;flex-direction:column;gap:6px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <strong>${isR1 ? "🎲" : "🔵"} ${atkLabel}</strong>
              <div>${atkControl}</div>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <strong>${isR1 ? "🎲" : "🔴"} ${defLabel}</strong>
              <div>${defControl}</div>
            </div>
          </div>
          ${tieNotice}
          ${autoBtn}
        </div>
      </div>
    `;
  }

  /**
   * Bind interactive player Roll-Off button listeners on rendered chat cards.
   */
  static bindRollOffListeners(message, html) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;
    const buttons = root.querySelectorAll("[data-aos-rolloff]");
    if (!buttons.length) return;

    buttons.forEach((btn) => {
      if (btn.dataset.aosRolloffBound === "1") return;
      btn.dataset.aosRolloffBound = "1";
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        const act = btn.dataset.aosRolloff;
        if (!act) return;
        const ro = message.flags?.[SYSTEM_ID]?.rollOff;
        if (!ro || ro.resolved) return;

        const curUser = globalThis.game?.user;
        const curUid = curUser?.id || "";
        const isGM = Boolean(curUser?.isGM);

        // Enforce seat assignment & one roll per player (non-GM cannot roll the opponent's button or both sides)
        if (!isGM && (act === "attacker" || act === "defender")) {
          const tid = ro.tableId || TableManager.getUserTableId() || null;
          const tbl = tid ? TableManager.getTable(tid) : null;
          const state = tid ? BattleTrackerApp.getState(tid) : null;
          const seatUid = act === "attacker"
            ? tbl?.attackerUserId || state?.sides?.attacker?.userId || ""
            : tbl?.defenderUserId || state?.sides?.defender?.userId || "";
          if (seatUid && curUid && seatUid !== curUid) {
            const ownerName = globalThis.game?.users?.get?.(seatUid)?.name || "對手";
            globalThis.ui?.notifications?.warn?.(`這是【${ownerName}】的擲骰按鈕，請點擊你自己的！`);
            return;
          }
          const otherUid = act === "attacker" ? ro.defenderUserId : ro.attackerUserId;
          if (otherUid && curUid && otherUid === curUid) {
            globalThis.ui?.notifications?.warn?.("你已經擲過另一邊了！請由另一位玩家點擊擲骰。");
            return;
          }
        }

        btn.disabled = true;
        try {
          if (act === "auto") {
            const rAtk = await new foundry.dice.Roll("1d6").evaluate();
            const rDef = await new foundry.dice.Roll("1d6").evaluate();
            await show3DDice(rAtk);
            await show3DDice(rDef);
            const payload = {
              type: "rollOffSubmit",
              messageId: message.id,
              both: {
                attacker: rAtk.total,
                defender: rDef.total,
                rollerName: curUser?.name || "系統",
                rollerUserId: curUid
              }
            };
            if (isGM || message.author?.id === curUid) {
              await BattleTrackerApp.applyRollOffResult(message, payload);
            } else {
              await requestGM("rollOffSubmit", payload);
            }
          } else if (act === "attacker" || act === "defender") {
            const r = await new foundry.dice.Roll("1d6").evaluate();
            await show3DDice(r);
            const rollerName = curUser?.name || "";
            const payload = {
              type: "rollOffSubmit",
              messageId: message.id,
              side: act,
              value: r.total,
              rollerName,
              rollerUserId: curUid,
              isGM
            };
            if (isGM || message.author?.id === curUid) {
              await BattleTrackerApp.applyRollOffResult(message, payload);
            } else {
              await requestGM("rollOffSubmit", payload);
              globalThis.ui?.notifications?.info?.(`你已擲出 ${r.total} 點，等待對手擲骰…`);
            }
          }
        } catch (err) {
          console.error("[aos-spearhead] roll-off error:", err);
          btn.disabled = false;
        }
      });
    });
  }

  /**
   * Apply a player's submitted 1D6 result to the Roll-Off chat card (runs on GM or message author).
   */
  static async applyRollOffResult(
    message,
    { side, value, rollerName = "", rollerUserId = "", isGM = false, both = null } = {}
  ) {
    if (!message) return;
    const prev = foundry.utils.deepClone(message.flags?.[SYSTEM_ID]?.rollOff || {});
    if (prev.resolved) return;

    const tid = prev.tableId || TableManager.getUserTableId();
    const state = BattleTrackerApp.getState(tid);
    const ro = { ...prev, tieNotice: "" };

    if (both) {
      ro.attacker = Number(both.attacker);
      ro.defender = Number(both.defender);
      ro.attackerRoller = both.rollerName || "系統";
      ro.defenderRoller = both.rollerName || "系統";
      ro.attackerUserId = both.rollerUserId || "";
      ro.defenderUserId = both.rollerUserId || "";
    } else if (side === "attacker" && !Number.isFinite(ro.attacker)) {
      if (!isGM && rollerUserId && ro.defenderUserId && ro.defenderUserId === rollerUserId) {
        return;
      }
      ro.attacker = Number(value);
      ro.attackerRoller = rollerName;
      ro.attackerUserId = rollerUserId;
    } else if (side === "defender" && !Number.isFinite(ro.defender)) {
      if (!isGM && rollerUserId && ro.attackerUserId && ro.attackerUserId === rollerUserId) {
        return;
      }
      ro.defender = Number(value);
      ro.defenderRoller = rollerName;
      ro.defenderUserId = rollerUserId;
    } else {
      return;
    }

    const bothDone = Number.isFinite(ro.attacker) && Number.isFinite(ro.defender);
    let winnerSide = null;
    let shouldFinalize = false;
    let atkFinal = ro.attacker;
    let defFinal = ro.defender;

    if (bothDone) {
      if (ro.attacker === ro.defender) {
        // User ruling (#10): ALL rounds re-roll ties until there is a clear winner!
        ro.tieNotice = `平手！（${ro.attacker} vs ${ro.defender}）請兩位玩家重新點擊「擲 1D6」重骰！`;
        ro.attacker = null;
        ro.defender = null;
        ro.attackerRoller = "";
        ro.defenderRoller = "";
        ro.attackerUserId = "";
        ro.defenderUserId = "";
      } else {
        winnerSide = ro.attacker > ro.defender ? "attacker" : "defender";
        ro.resolved = true;
        ro.winnerSide = winnerSide;
        shouldFinalize = true;
      }
    }

    await message.update({
      content: BattleTrackerApp.buildRollOffCardHtml(state, ro),
      [`flags.${SYSTEM_ID}.rollOff`]: ro
    });

    if (shouldFinalize && winnerSide) {
      await BattleTrackerApp.finalizePriorityRollOff(tid, winnerSide, atkFinal, defFinal, {
        round: ro.round,
        slotANameOverride: ro.attackerRoller || "",
        slotBNameOverride: ro.defenderRoller || ""
      });
    }
  }

  /**
   * Prompt players to roll their own 1D6 for priority (or auto-roll if mode === "auto").
   */
  static async runPriorityRollOff(tableId = null, { mode = "prompt" } = {}) {
    const tid = tableId || BattleTrackerApp.instance?.getActiveTableId() || TableManager.getUserTableId();
    const state = BattleTrackerApp.getState(tid);

    if (mode !== "auto") {
      const ro = {
        tableId: tid,
        round: state.round,
        attacker: null,
        defender: null,
        attackerRoller: "",
        defenderRoller: "",
        attackerUserId: "",
        defenderUserId: "",
        resolved: false,
        winnerSide: null,
        tieNotice: ""
      };
      await postTableChatMessage(tid, {
        flags: { [SYSTEM_ID]: { rollOff: ro } },
        content: BattleTrackerApp.buildRollOffCardHtml(state, ro)
      });
      globalThis.ui?.notifications?.info?.(
        "🎲 已發出擲骰提示！請進攻方與防守方各自點擊聊天室的「擲 1D6」按鈕完成拼點。"
      );
      return;
    }

    let atkRoll = await new foundry.dice.Roll("1d6").evaluate();
    let defRoll = await new foundry.dice.Roll("1d6").evaluate();
    let rerollCount = 0;

    while (atkRoll.total === defRoll.total && rerollCount < 20) {
      rerollCount++;
      atkRoll = await new foundry.dice.Roll("1d6").evaluate();
      defRoll = await new foundry.dice.Roll("1d6").evaluate();
    }

    let winnerSide = "attacker";
    let tieNote = "";
    if (atkRoll.total > defRoll.total) winnerSide = "attacker";
    else if (defRoll.total > atkRoll.total) winnerSide = "defender";
    else {
      winnerSide = state.firstTurnSide || "attacker";
      tieNote = `（連續平手 20 次，暫由【${state.sides[winnerSide].label}】勝出）`;
    }
    if (rerollCount > 0 && atkRoll.total !== defRoll.total) {
      tieNote = `（先前平手已自動重擲 ${rerollCount} 次分出勝負）`;
    }

    await postTableChatMessage(tid, {
      rolls: [atkRoll, defRoll],
      content: BattleTrackerApp.buildRollOffCardHtml(state, {
        round: state.round,
        attacker: atkRoll.total,
        defender: defRoll.total,
        resolved: true,
        winnerSide,
        tieNotice: tieNote
      })
    });

    await BattleTrackerApp.finalizePriorityRollOff(tid, winnerSide, atkRoll.total, defRoll.total, {
      round: state.round
    });
  }

  /**
   * Open the Round 1 setup dialog (Defender picks Realm/Board/Deployment) or Round 2+ first-turn choice
   * after both players finish rolling priority.
   */
  static async finalizePriorityRollOff(
    tid,
    winnerSide,
    atkTotal,
    defTotal,
    { round = null, slotANameOverride = "", slotBNameOverride = "" } = {}
  ) {
    const state = BattleTrackerApp.getState(tid);
    const activeRound = round ?? state.round;

    if (activeRound === 1) {
      const { BATTLEMAT_BOARDS, BattlefieldGenerator } = await import("./battlefield-generator.mjs");
      const bp = DataPackManager.getActiveBattlepack(state.battlepackId);
      const realms = bp.realms || [{ id: "aqshy", label: "熔岩戰場 A" }, { id: "ghyran", label: "翡翠戰場 B" }];
      const tbl = TableManager.getTable(tid);
      const scene =
        (tbl?.sceneId && globalThis.game?.scenes?.get?.(tbl.sceneId)) ||
        globalThis.canvas?.scene ||
        null;
      const curBg = BattlefieldGenerator.getSceneBackgroundSrc(scene);

      const realmOptionsHtml =
        `<option value="random">🎲 擲骰隨機決定場地界域面（自動擲骰）</option>` +
        realms
          .map(
            (r) =>
              `<option value="${foundry.utils.escapeHTML(r.id)}" ${r.id === state.realm ? "selected" : ""}>${foundry.utils.escapeHTML(r.label)}</option>`
          )
          .join("");

      const boardOptionsHtml =
        `<option value="random">🎲 擲骰隨機決定戰場底板（自動擲骰）</option>` +
        BATTLEMAT_BOARDS.map((b) => {
          const sel = (b.src && curBg === b.src) || (!b.src && curBg.endsWith(".svg")) ? "selected" : "";
          return `<option value="${foundry.utils.escapeHTML(b.id)}" ${sel}>${foundry.utils.escapeHTML(b.label)}</option>`;
        }).join("");

      const slotAName =
        slotANameOverride ||
        (tbl?.attackerUserId && globalThis.game?.users?.get?.(tbl.attackerUserId)?.name) ||
        "玩家 1";
      const slotBName =
        slotBNameOverride ||
        (tbl?.defenderUserId && globalThis.game?.users?.get?.(tbl.defenderUserId)?.name) ||
        "玩家 2";
      const winnerName = winnerSide === "attacker" ? slotAName : slotBName;
      const loserName = winnerSide === "attacker" ? slotBName : slotAName;
      const winVal = winnerSide === "attacker" ? atkTotal : defTotal;
      const loseVal = winnerSide === "attacker" ? defTotal : atkTotal;

      const curDeploy = state.deployment === "diagonal" ? "diagonal" : "horizontal";
      const result = await DialogV2.wait({
        window: {
          title: `開局選擇：由贏家【${winnerName}】決定攻守與先後攻`,
          icon: "fa-solid fa-dice"
        },
        position: { width: 560 },
        content: `
          <div class="aos-form-grid">
            <p class="aos-rule-hint" style="margin:0 0 6px;">
              🎲 拼點結果：<strong>${foundry.utils.escapeHTML(slotAName)} ${atkTotal} 點</strong> vs <strong>${foundry.utils.escapeHTML(slotBName)} ${defTotal} 點</strong> → 由贏家 <strong>【${foundry.utils.escapeHTML(winnerName)}】（${winVal} 點 &gt; ${loseVal} 點）</strong> 決定攻守位置與先後手！
            </p>
            <div class="form-group">
              <label>① 贏家【${foundry.utils.escapeHTML(winnerName)}】決定要當進攻方或防守方</label>
              <select name="winnerRole">
                <option value="attacker" selected>${foundry.utils.escapeHTML(winnerName)} 當【進攻方 Attacker】／${foundry.utils.escapeHTML(loserName)} 當【防守方 Defender】</option>
                <option value="defender">${foundry.utils.escapeHTML(winnerName)} 當【防守方 Defender】／${foundry.utils.escapeHTML(loserName)} 當【進攻方 Attacker】</option>
              </select>
            </div>
            <div class="form-group">
              <label>② 場地界域面 Realm Side（防守方選擇或擲骰隨機）</label>
              <select name="realm">
                ${realmOptionsHtml}
              </select>
            </div>
            <div class="form-group">
              <label>③ 戰場底板風格 Battlemat Board（防守方選擇或擲骰隨機）</label>
              <select name="boardId">
                ${boardOptionsHtml}
              </select>
            </div>
            <div class="form-group">
              <label>④ 部署方式 Deployment（防守方選擇或擲骰隨機，確認後立即顯示可部署區域）</label>
              <select name="deployment">
                <option value="random">🎲 擲骰隨機決定部署方式（1D6：單數對邊／雙數斜邊）</option>
                <option value="horizontal" ${curDeploy === "horizontal" ? "selected" : ""}>對邊部署 Horizontal（左右領土對峙，每方 9"×22.4"，距中線單邊 6"／總寬 12" 緩衝帶）</option>
                <option value="diagonal" ${curDeploy === "diagonal" ? "selected" : ""}>斜邊部署 Diagonal（斜角領土對峙，斜向單邊 6"／總寬 12" 緩衝帶）</option>
              </select>
            </div>
            <div class="form-group">
              <label>⑤ 贏家【${foundry.utils.escapeHTML(winnerName)}】／進攻方決定第 1 輪先後手</label>
              <select name="firstTurnSide">
                <option value="attacker" selected>進攻方先手（第 1 回合行動）</option>
                <option value="defender">防守方先手（第 1 回合行動）</option>
              </select>
            </div>
          </div>
        `,
        buttons: [
          {
            action: "confirm",
            label: "確認開局並套用場地與部署區",
            icon: "fa-solid fa-check",
            default: true,
            callback: (ev, btn) => {
              const f = btn.form.elements;
              const winnerRole = f.winnerRole.value === "defender" ? "defender" : "attacker";
              return {
                swapSides: winnerRole !== winnerSide,
                realm: f.realm.value || state.realm,
                boardId: f.boardId.value || "ash",
                deployment: f.deployment.value || curDeploy,
                firstTurnSide: f.firstTurnSide.value === "defender" ? "defender" : "attacker",
                forceRollBattlefield: false
              };
            }
          },
          {
            action: "rollBattlefield",
            label: "🎲 擲骰決定場地與部署",
            icon: "fa-solid fa-dice",
            callback: (ev, btn) => {
              const f = btn.form.elements;
              const winnerRole = f.winnerRole.value === "defender" ? "defender" : "attacker";
              return {
                swapSides: winnerRole !== winnerSide,
                realm: "random",
                boardId: "random",
                deployment: "random",
                firstTurnSide: f.firstTurnSide.value === "defender" ? "defender" : "attacker",
                forceRollBattlefield: true
              };
            }
          },
          { action: "cancel", label: "取消" }
        ]
      });

      if (!result || typeof result !== "object") return;

      if (result.forceRollBattlefield || result.realm === "random") {
        const sides = Math.max(2, realms.length);
        const r = await new foundry.dice.Roll(`1d${sides}`).evaluate();
        await show3DDice(r);
        result.realm = realms[Math.max(0, Math.min(realms.length - 1, (r.total || 1) - 1))].id;
      }
      if (result.forceRollBattlefield || result.boardId === "random") {
        const sides = Math.max(2, BATTLEMAT_BOARDS.length);
        const r = await new foundry.dice.Roll(`1d${sides}`).evaluate();
        await show3DDice(r);
        result.boardId = BATTLEMAT_BOARDS[Math.max(0, Math.min(BATTLEMAT_BOARDS.length - 1, (r.total || 1) - 1))].id;
      }
      if (result.forceRollBattlefield || result.deployment === "random") {
        const r = await new foundry.dice.Roll("1d6").evaluate();
        await show3DDice(r);
        result.deployment = r.total % 2 === 1 ? "horizontal" : "diagonal";
      }

      await TableManager.updateConfig((cfg) => {
        const t = cfg.tables[tid];
        if (!t) return;
        if (result.swapSides) {
          const tmp = t.attackerUserId;
          t.attackerUserId = t.defenderUserId;
          t.defenderUserId = tmp;
        }
        t.rolesDecided = true;
      });

      await BattleTrackerApp.updateState((s) => {
        if (result.swapSides) {
          const tmp = foundry.utils.deepClone(s.sides.attacker);
          s.sides.attacker = foundry.utils.deepClone(s.sides.defender);
          s.sides.defender = tmp;
        }
        s.realm = result.realm;
        s.deployment = result.deployment;
        s.firstTurnSide = result.firstTurnSide;
        s.activeSide = result.firstTurnSide;
        s.turnInRound = 1;
        s.phaseIndex = 0;
      }, tid);

      if (scene) {
        await BattlefieldGenerator.switchCurrentSceneBoard(result.boardId, { scene });
      }
      await BattleTrackerApp.setDeployment(result.deployment, tid, { notify: false });

      const updated = BattleTrackerApp.getState(tid);
      const deployLabel = result.deployment === "diagonal" ? "斜邊部署 Diagonal" : "對邊部署 Horizontal";
      const chosenRealm = realms.find((r) => r.id === result.realm)?.label || result.realm;
      const chosenBoard = BATTLEMAT_BOARDS.find((b) => b.id === result.boardId)?.label || result.boardId;

      await postTableChatMessage(tid, {
        content: `
          <div class="aos-chat-card">
            <header class="aos-card-header phase-dark">
              <span class="phase-tag">開局設定完成 · 場地與可部署區域已顯示</span>
              <h4>${deployLabel} · ${updated.sides[result.firstTurnSide].label} 先手</h4>
            </header>
            <div class="aos-card-body">
              <p style="margin:0 0 4px;"><strong>先攻（進攻方）：</strong>${updated.sides.attacker.label} ｜ <strong>後攻（防守方）：</strong>${updated.sides.defender.label}</p>
              <p style="margin:0 0 4px;"><strong>後攻選定場地：</strong>${chosenRealm} / ${chosenBoard}</p>
              <p style="margin:0;">戰場可部署區域與單邊 6"（總寬 12"）中立緩衝帶已顯示，請雙方依顏色分區部署完畢後點擊「開輪擲骰抽牌」！</p>
            </div>
          </div>
        `
      });
      return;
    }

    const otherSide = winnerSide === "attacker" ? "defender" : "attacker";
    const willWinnerSeize = state.lastRoundSecondSide === winnerSide;
    const winnerDeficit = state.sides[otherSide].vp - state.sides[winnerSide].vp;
    const seizeWarning = willWinnerSeize
      ? winnerDeficit >= 5 && state.underdog === winnerSide
        ? `<p class="aos-j-box green" style="padding:6px 10px;font-size:12px;">💡 <strong>${state.sides[winnerSide].label}</strong> 若選擇自己先手雖屬「奪取先手（雙回合）」，但因身為劣勢方且落後達 <strong>${winnerDeficit} VP (≥5 VP)</strong>，<strong>本輪仍可正常抽戰術卡</strong>！</p>`
        : `<p class="aos-damage-alert" style="font-size:12px;">⚠️ 注意：<strong>${state.sides[winnerSide].label}</strong> 上一輪為後手！若選擇本輪先手（奪取先手／雙回合），<strong>本輪將不得棄牌或抽取任何戰術卡</strong>！</p>`
      : "";

    const chosenFirst = await DialogV2.wait({
      window: { title: `第 ${activeRound} 輪先手權選擇 — ${state.sides[winnerSide].label} 獲勝` },
      position: { width: 450 },
      content: `
        <div>
          <p>請由先攻贏家 <strong>【${state.sides[winnerSide].label}】</strong> 選擇本戰鬥輪次由誰先手：</p>
          ${seizeWarning}
        </div>
      `,
      buttons: [
        {
          action: winnerSide,
          label: `${state.sides[winnerSide].label} 先手`,
          default: true,
          callback: () => winnerSide
        },
        {
          action: otherSide,
          label: `讓 ${state.sides[otherSide].label} 先手`,
          callback: () => otherSide
        }
      ]
    });

    if (chosenFirst !== "attacker" && chosenFirst !== "defender") return;
    const snap = captureSceneObjectivesSnapshot(tid);

    let seizedMsg = "";
    await BattleTrackerApp.updateState((s) => {
      s.firstTurnSide = chosenFirst;
      s.activeSide = chosenFirst;
      s.turnInRound = 1;
      s.phaseIndex = 0;
      s.turnStartObjectives = snap;

      if (s.lastRoundSecondSide === chosenFirst) {
        s.seizedInitiativeSide = chosenFirst;
        const opp = chosenFirst === "attacker" ? "defender" : "attacker";
        const deficit = s.sides[opp].vp - s.sides[chosenFirst].vp;
        if (s.underdog === chosenFirst && deficit >= 5) {
          s.noDrawSideThisRound = null;
          seizedMsg = `（奪取先手雙回合，但因落後 ${deficit} VP ≥ 5，豁免禁抽牌懲罰！）`;
        } else {
          s.noDrawSideThisRound = chosenFirst;
          seizedMsg = `（⚠️ 觸發奪取先手 Seizing the Initiative：${s.sides[chosenFirst].label} 本輪不可抽戰術卡！）`;
        }
      } else {
        s.seizedInitiativeSide = null;
        s.noDrawSideThisRound = null;
      }
    }, tid);

    await postTableChatMessage(tid, {
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-dark">
            <span class="phase-tag">第 ${activeRound} 輪先手確認</span>
            <h4>本輪由【${state.sides[chosenFirst].label}】擔任先手！</h4>
          </header>
          ${seizedMsg ? `<div class="aos-card-body"><p class="aos-rule-hint" style="margin:0;">${seizedMsg}</p></div>` : ""}
        </div>
      `
    });
  }

  static async #onAdjustVp(event, target) {
    const tid = this.getActiveTableId();
    const side = target.dataset.side;
    const delta = Number(target.dataset.delta || 0);
    await BattleTrackerApp.updateState((s) => {
      if (!s.sides[side]) return;
      s.sides[side].vp = Math.max(0, s.sides[side].vp + delta);
      if (s.sides.attacker.vp < s.sides.defender.vp) s.underdog = "attacker";
      else if (s.sides.defender.vp < s.sides.attacker.vp) s.underdog = "defender";
      else s.underdog = "none";
    }, tid);
  }

  static async #onSyncObjectivesOnly() {
    const tid = this.getActiveTableId();
    const tbl = TableManager.getTable(tid);
    if (tbl?.sceneId && globalThis.canvas?.scene?.id !== tbl.sceneId) {
      ui.notifications.warn(`請先將畫面切換至【${tbl.name}】綁定的戰場地圖再掃描目標點！`);
      return;
    }
    if (!globalThis.canvas?.ready || !canvas.scene) {
      ui.notifications.warn("請先開啟具有目標點的戰場場景 (Scene)！");
      return;
    }
    const objTokens = canvas.tokens.placeables.filter((t) => t.actor?.type === "objective");
    if (!objTokens.length) {
      ui.notifications.warn("目前場景上沒有任何目標點 Token！");
      return;
    }

    const snap = {};
    let atk = 0;
    let def = 0;
    for (const ot of objTokens) {
      const res = measureObjectiveControl(ot);
      let controller = ot.actor.system.controlledBy || "none";
      if (res.attackerScore > res.defenderScore) controller = "attacker";
      else if (res.defenderScore > res.attackerScore) controller = "defender";
      if (game.user.isGM && controller !== ot.actor.system.controlledBy) {
        await ot.actor.update({ "system.controlledBy": controller });
      }
      const key = String(ot.actor.system.objectiveNumber || ot.id);
      snap[key] = controller;
      if (controller === "attacker") atk++;
      else if (controller === "defender") def++;
    }
    canvas.tokens.placeables.forEach((t) => t.refresh());
    await BattleTrackerApp.updateState((s) => {
      s.turnStartObjectives = snap;
    }, tid);
    ui.notifications.info(`已更新本桌目標點控制權並設為本回合起始快照（進攻方 ${atk} 座 ／ 防守方 ${def} 座）！`);
  }

  static async #onScoreObjectives() {
    return BattleTrackerApp.scoreObjectives(this.getActiveTableId());
  }

  /**
   * Measure objective control, update objective actors, award Spearhead primary VP,
   * and post the scoring card to the table's chat.
   */
  static async scoreObjectives(tableId = null) {
    const tid = tableId || this.getActiveTableId();
    const tbl = TableManager.getTable(tid);
    if (tbl?.sceneId && globalThis.canvas?.scene?.id !== tbl.sceneId) {
      ui.notifications.warn(`請先切換畫面至【${tbl.name}】的戰場地圖再執行自動計分！`);
      return null;
    }
    if (!globalThis.canvas?.ready || !canvas.scene) {
      ui.notifications.warn("請先開啟具有目標點的戰場場景 (Scene)！");
      return;
    }

    const objTokens = canvas.tokens.placeables.filter((t) => t.actor?.type === "objective");
    if (!objTokens.length) {
      ui.notifications.warn("目前場景上沒有任何「戰場目標點 Objective Marker」Token！");
      return;
    }

    const state = BattleTrackerApp.getState(tid);
    const active = state.activeSide;
    const opp = active === "attacker" ? "defender" : "attacker";
    const startSnap = state.turnStartObjectives || {};

    let atkControlled = 0;
    let defControlled = 0;
    let flippedFromOpponent = 0;
    const lines = [];

    for (const ot of objTokens) {
      const res = measureObjectiveControl(ot);
      const key = String(ot.actor.system.objectiveNumber || ot.id);
      const prevController = startSnap[key] ?? ot.actor.system.controlledBy ?? "none";

      let controller = ot.actor.system.controlledBy || "none";
      if (res.attackerScore > res.defenderScore) controller = "attacker";
      else if (res.defenderScore > res.attackerScore) controller = "defender";

      if (game.user.isGM && controller !== ot.actor.system.controlledBy) {
        await ot.actor.update({ "system.controlledBy": controller });
      }
      if (controller === "attacker") atkControlled++;
      else if (controller === "defender") defControlled++;

      let flipBadge = "";
      if (controller === active && prevController === opp) {
        flippedFromOpponent++;
        flipBadge = ` <span class="aos-badge gold">本回合奪自對手!</span>`;
      }

      const tag =
        controller === "attacker"
          ? "🔵 進攻方"
          : controller === "defender"
            ? "🔴 防守方"
            : "⚪ 未控制";
      lines.push(
        `<li><strong>${ot.name}</strong>：進攻 ${res.attackerScore} vs 防守 ${res.defenderScore} ➔ <b>${tag}</b>${flipBadge}</li>`
      );
    }

    canvas.tokens.placeables.forEach((t) => t.refresh());

    const myCount = active === "attacker" ? atkControlled : defControlled;
    const oppCount = active === "attacker" ? defControlled : atkControlled;

    let vpGained = 0;
    const reasons = [];
    if (myCount >= 1) {
      vpGained += 1;
      reasons.push("控制 ≥1 個目標 (+1 VP)");
    }
    if (myCount >= 2) {
      vpGained += 1;
      reasons.push("控制 ≥2 個目標 (+1 VP)");
    }
    if (myCount > oppCount) {
      vpGained += 1;
      reasons.push("控制數多於對手 (+1 VP)");
    }

    await BattleTrackerApp.updateState((s) => {
      s.sides[active].vp += vpGained;
    }, tid);

    await postTableChatMessage(tid, {
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-purple">
            <span class="phase-tag">第 ${state.round} 輪 · 回合結束目標點計分 Primary Scoring</span>
            <h4>${state.sides[active].label} 獲得 +${vpGained} VP！</h4>
          </header>
          <div class="aos-card-body">
            <ul style="margin:0 0 8px;padding-left:18px;font-size:12px;">${lines.join("")}</ul>
            <p>控制目標數：<strong>進攻方 ${atkControlled}</strong> vs <strong>防守方 ${defControlled}</strong></p>
            ${
              flippedFromOpponent > 0
                ? `<p style="font-size:12px;color:#7c2d12;font-weight:700;">🚩 本回合自對手手中奪取了 ${flippedFromOpponent} 座目標點（可用於判定『發起猛攻 / 出其不意奪取 / 雙線進擊』）！</p>`
                : ""
            }
            <p class="aos-highlight-stat">${reasons.length ? reasons.join("、") : "未達成目標點計分條件 (+0 VP)"}</p>
          </div>
        </div>
      `
    });
    return { vpGained, atkControlled, defControlled, flippedFromOpponent };
  }

  static async #onSetRealm(event, target) {
    const tid = this.getActiveTableId();
    const realm = target.value || target.dataset.realm || "aqshy";
    await BattleTrackerApp.updateState((s) => {
      s.realm = realm;
      s.usedTwistIds = [];
      s.activeTwist = null;
    }, tid);
  }

  static async #onDrawTwist() {
    const tid = this.getActiveTableId();
    const state = BattleTrackerApp.getState(tid);
    const twistDecks = DataPackManager.getActiveTwistDecks();
    const bp = DataPackManager.getActiveBattlepack(state.battlepackId);
    const realmDef =
      (bp.realms || []).find((r) => r.id === state.realm) || {
        label: state.realm,
        theme: "orange"
      };
    const deck = twistDecks[state.realm] ?? twistDecks.aqshy ?? [];
    if (!deck.length) return;
    let available = deck.filter((c) => !state.usedTwistIds.includes(c.id));
    if (available.length === 0) {
      available = deck;
    }
    const picked = available[Math.floor(Math.random() * available.length)];

    await BattleTrackerApp.updateState((s) => {
      if (available.length === deck.length) s.usedTwistIds = [picked.id];
      else s.usedTwistIds.push(picked.id);
      s.activeTwist = picked;
    }, tid);

    const headerCls =
      realmDef.theme === "green"
        ? "phase-green"
        : realmDef.theme === "purple"
          ? "phase-purple"
          : "phase-orange";

    await postTableChatMessage(tid, {
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header ${headerCls}">
            <span class="phase-tag">第 ${state.round} 輪轉折卡 Twist Card · ${realmDef.label}</span>
            <h4>${picked.name}</h4>
          </header>
          <div class="aos-card-body">
            <p>${picked.summary}</p>
          </div>
        </div>
      `
    });
  }

  static #onViewHand(event, target) {
    this.viewingHandSide = target.dataset.side || "attacker";
    this.render();
  }

  static async #onDrawTacticsTo3() {
    const tid = this.getActiveTableId();
    const side = this.viewingHandSide || "attacker";
    const state = BattleTrackerApp.getState(tid);

    if (state.noDrawSideThisRound === side) {
      const override = await DialogV2.confirm({
        window: { title: "奪取先手（雙回合）禁抽牌保護" },
        content: `<p>⚠️ <strong>${state.sides[side].label}</strong> 本輪觸發了<strong>「奪取先手 Seizing the Initiative（雙回合）」</strong>且未落後達 5 VP，依官方規則本輪<strong>不得抽取戰術卡</strong>！<br/>是否因特殊規則仍要強制抽牌？</p>`
      });
      if (!override) return;
    }

    let drawnCards = [];
    await BattleTrackerApp.updateState((s) => {
      const p = s.sides[side];
      let shuffled = shuffleArray(p.deck);
      while (p.hand.length < 3 && shuffled.length > 0) {
        const nextId = shuffled.pop();
        p.hand.push(nextId);
        drawnCards.push(getTacticCardById(nextId, s.battlepackId)?.tacticTitle ?? nextId);
      }
      p.deck = shuffled;
    }, tid);

    if (drawnCards.length > 0) {
      ui.notifications.info(`已抽取 ${drawnCards.length} 張先鋒軍戰術卡補滿手牌！`);
    } else {
      ui.notifications.info("手牌已滿 3 張或牌庫已抽完。");
    }
  }

  static async #onScoreTacticCard(event, target) {
    const tid = this.getActiveTableId();
    const cardId = target.dataset.cardId;
    const side = this.viewingHandSide || "attacker";
    const state = BattleTrackerApp.getState(tid);
    const card = getTacticCardById(cardId, state.battlepackId);
    if (!card) return;

    await BattleTrackerApp.updateState((s) => {
      const p = s.sides[side];
      p.hand = p.hand.filter((id) => id !== cardId);
      p.scored.push(cardId);
      p.vp += 1;
    }, tid);

    await postTableChatMessage(tid, {
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-purple">
            <span class="phase-tag">達成先鋒軍戰術 Battle Tactic Scored (+1 VP) · ${state.sides[side].label}</span>
            <h4>#${card.number} ${card.tacticTitle}</h4>
          </header>
          <div class="aos-card-body">
            <p>${card.tacticText}</p>
          </div>
        </div>
      `
    });
  }

  static async #onUseCommandCard(event, target) {
    const tid = this.getActiveTableId();
    const cardId = target.dataset.cardId;
    const side = this.viewingHandSide || "attacker";
    const state = BattleTrackerApp.getState(tid);
    const card = getTacticCardById(cardId, state.battlepackId);
    if (!card) return;

    await BattleTrackerApp.updateState((s) => {
      const p = s.sides[side];
      p.hand = p.hand.filter((id) => id !== cardId);
      p.discard.push(cardId);
    }, tid);

    await postTableChatMessage(tid, {
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-orange">
            <span class="phase-tag">發動戰術卡指揮技能 Command Used · ${state.sides[side].label}</span>
            <h4>${card.commandTitle}</h4>
          </header>
          <div class="aos-card-body">
            <p class="aos-once-tag">發動時機：${card.commandTiming}</p>
            <p>${card.commandText}</p>
          </div>
        </div>
      `
    });
  }

  static async #onDiscardTacticCard(event, target) {
    const tid = this.getActiveTableId();
    const cardId = target.dataset.cardId;
    const side = this.viewingHandSide || "attacker";
    const state = BattleTrackerApp.getState(tid);

    if (state.noDrawSideThisRound === side) {
      const override = await DialogV2.confirm({
        window: { title: "奪取先手（雙回合）提醒" },
        content: `<p>⚠️ 您本輪奪取了先手，棄掉這張手牌後本輪<strong>無法補抽新牌</strong>！確定仍要公開棄置此卡嗎？</p>`
      });
      if (!override) return;
    }

    const card = getTacticCardById(cardId, state.battlepackId);
    await BattleTrackerApp.updateState((s) => {
      const p = s.sides[side];
      p.hand = p.hand.filter((id) => id !== cardId);
      p.discard.push(cardId);
    }, tid);

    if (card) {
      await postTableChatMessage(tid, {
        content: `<div class="aos-chat-card"><div class="aos-card-body" style="padding:6px 10px;font-size:12px;">🗑️ <strong>${state.sides[side].label}</strong> 公開棄置了戰術卡：<strong>#${card.number} ${card.tacticTitle}</strong></div></div>`
      });
    }
  }

  static async #onEditSideNames() {
    const tid = this.getActiveTableId();
    const tbl = TableManager.getTable(tid);
    const state = BattleTrackerApp.getState(tid);
    const users = Array.from(game.users || []);
    const buildUserOpts = (selectedId) =>
      `<option value="">— 未綁定（所有人皆可檢視）—</option>` +
      users
        .map(
          (u) =>
            `<option value="${u.id}" ${u.id === selectedId ? "selected" : ""}>${foundry.utils.escapeHTML(u.name)}</option>`
        )
        .join("");

    const curAtkUid = state.sides.attacker.userId || tbl?.attackerUserId || "";
    const curDefUid = state.sides.defender.userId || tbl?.defenderUserId || "";

    await DialogV2.prompt({
      window: { title: `設定【${tbl?.name || tid}】雙方名稱與連線暗牌保護` },
      position: { width: 460 },
      content: `
        <div class="aos-form-grid">
          <div class="form-group">
            <label>🔵 進攻方名稱 Attacker</label>
            <input type="text" name="atkLabel" value="${foundry.utils.escapeHTML(state.sides.attacker.label)}" />
          </div>
          <div class="form-group">
            <label>🔵 進攻方綁定玩家（同步至分桌座位與暗牌保護）</label>
            <select name="atkUser">${buildUserOpts(curAtkUid)}</select>
          </div>
          <div class="form-group">
            <label>🔴 防守方名稱 Defender</label>
            <input type="text" name="defLabel" value="${foundry.utils.escapeHTML(state.sides.defender.label)}" />
          </div>
          <div class="form-group">
            <label>🔴 防守方綁定玩家（同步至分桌座位與暗牌保護）</label>
            <select name="defUser">${buildUserOpts(curDefUid)}</select>
          </div>
          <label style="display:flex;align-items:center;gap:6px;margin-top:4px;">
            <input type="checkbox" name="hideOpponentHand" ${state.hideOpponentHand ? "checked" : ""} />
            <strong>啟用連線對戰暗牌保護</strong>（非 GM 玩家無法偷看對手未打出的戰術手牌）
          </label>
          <label style="display:flex;align-items:center;gap:6px;">
            <input type="checkbox" name="announcePhases" ${state.announcePhases ? "checked" : ""} />
            切換階段時於本桌戰報發送規則提醒
          </label>
        </div>
      `,
      ok: {
        label: "儲存設定",
        callback: async (event, button) => {
          const f = button.form.elements;
          const atkUid = f.atkUser.value || "";
          const defUid = f.defUser.value || "";
          await BattleTrackerApp.updateState((s) => {
            s.sides.attacker.label = f.atkLabel.value.trim() || "進攻方 Attacker";
            s.sides.attacker.userId = atkUid;
            s.sides.defender.label = f.defLabel.value.trim() || "防守方 Defender";
            s.sides.defender.userId = defUid;
            s.hideOpponentHand = f.hideOpponentHand.checked;
            s.announcePhases = f.announcePhases.checked;
          }, tid);

          await TableManager.updateConfig((cfg) => {
            if (cfg.tables[tid]) {
              cfg.tables[tid].attackerUserId = atkUid;
              cfg.tables[tid].defenderUserId = defUid;
            }
          });
        }
      }
    });
  }

  /** GM only: unlock every terrain token on a table's scene. */
  static async unlockTerrainTokens(tableId) {
    if (!game.user?.isGM) return;
    const tbl = TableManager.getTable(tableId);
    const scene =
      (tbl?.sceneId && game.scenes?.get(tbl.sceneId)) ||
      (String(tableId).startsWith("scene:") ? game.scenes?.get(String(tableId).slice(6)) : null);
    const updates = (scene?.tokens?.contents ?? [])
      .filter((t) => t.actor?.type === "terrain" && t.locked)
      .map((t) => ({ _id: t.id, locked: false }));
    if (updates.length) await scene.updateEmbeddedDocuments("Token", updates);
  }

  static async lockTerrain(tableId = null, { requesterName = "" } = {}) {
    const tid = tableId || TableManager.getUserTableId();
    const state = BattleTrackerApp.getState(tid);
    if (state?.terrainLocked && !globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("地形已鎖定，無法再變更！");
      return false;
    }
    const actorName = requesterName || globalThis.game?.user?.name || "玩家";

    if (!globalThis.game?.user?.isGM) {
      return requestGM("lockTerrain", { tableId: tid });
    }

    await BattleTrackerApp.updateState((s) => {
      s.terrainLocked = true;
    }, tid);

    const tbl = TableManager.getTable(tid);
    const scene =
      (tbl?.sceneId && globalThis.game?.scenes?.get?.(tbl.sceneId)) ||
      (String(tid).startsWith("scene:") ? globalThis.game?.scenes?.get?.(String(tid).slice(6)) : null) ||
      globalThis.canvas?.scene ||
      null;

    if (scene?.tokens) {
      const updates = [];
      for (const tok of scene.tokens) {
        if (tok.actor?.type === "terrain" && !tok.locked) {
          updates.push({ _id: tok.id, locked: true });
        }
      }
      if (updates.length) {
        await scene.updateEmbeddedDocuments("Token", updates);
      }
    }

    if (globalThis.canvas?.ready && globalThis.canvas?.tokens?.controlled) {
      for (const tok of [...globalThis.canvas.tokens.controlled]) {
        if (tok.actor?.type === "terrain") tok.release?.();
      }
    }

    await postTableChatMessage(tid, {
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-gold">
            <span class="phase-tag">地形佈置確認</span>
            <h4><i class="fa-solid fa-lock"></i> 本場地形已鎖定</h4>
          </header>
          <div class="aos-card-body">
            <p>已由 <strong>${foundry.utils.escapeHTML(actorName)}</strong> 鎖定本場所有地形！對戰期間無法再移動或旋轉，直到本場結束、重置至下一場部署階段才會自動解鎖。</p>
          </div>
        </div>
      `
    });
    globalThis.ui?.notifications?.info?.(`🔒 已鎖定【${tbl?.name || tid}】本場地形！`);
    return true;
  }

  static async #onResetBattle() {
    const tid = this.getActiveTableId();
    const tbl = TableManager.getTable(tid);
    const confirmed = await DialogV2.confirm({
      window: { title: `重置【${tbl?.name || tid}】先鋒軍戰局` },
      content: `<p>確定要將<strong>【${foundry.utils.escapeHTML(tbl?.name || tid)}】</strong>的戰鬥輪次歸回第 1 輪、清空雙方 VP 並洗回 12 張戰術卡與轉折卡嗎？（同時會解鎖地形以利下一場部署，不會影響其他對戰桌次！）</p>`
    });
    if (!confirmed) return;

    const current = BattleTrackerApp.getState(tid);
    const base = createInitialBattleState({
      battlepackId: current.battlepackId,
      realm: current.realm,
      deployment: current.deployment,
      hideOpponentHand: current.hideOpponentHand,
      announcePhases: current.announcePhases
    });
    base.sides.attacker.label = current.sides.attacker.label;
    base.sides.attacker.userId = current.sides.attacker.userId || "";
    base.sides.defender.label = current.sides.defender.label;
    base.sides.defender.userId = current.sides.defender.userId || "";
    base.turnStartObjectives = captureSceneObjectivesSnapshot(tid);

    await BattleTrackerApp.updateState((s) => {
      for (const k of Object.keys(s)) delete s[k];
      Object.assign(s, base);
    }, tid);

    // Unlock terrain tokens for the next game's deployment phase
    await BattleTrackerApp.unlockTerrainTokens(tid);

    await BattleTrackerApp.resetUnitsForSide("all", { tableId: tid, resetRoundAbilities: true });
    ui.notifications.info(`已重置【${tbl?.name || tid}】戰局、解鎖地形、洗勻雙方 12 張戰術牌庫並重置本桌單位狀態！`);
  }

  static async #onSelectedTokenAction(event, target) {
    const token = canvas?.tokens?.controlled?.[0];
    const actor = token?.actor;
    if (!actor || actor.type !== "unit") {
      ui.notifications.warn("請先在畫布點選 1 個單位 Token！");
      return;
    }
    const act = target.dataset.act;
    if (act === "sheet") actor.sheet.render({ force: true });
    else if (act === "move") await actor.performNormalMove();
    else if (act === "run") await actor.performRun();
    else if (act === "retreat") await actor.performRetreat();
    else if (act === "charge") await actor.performCharge();
    else if (act === "fight") await actor.performFight();
    else if (act === "mortal") {
      const { AttackFlow } = await import("../dice/attack-flow.mjs");
      await AttackFlow.promptMortalDamage(actor);
    }
  }

  static async #onFocusCombatToken(event, target) {
    const tokenId = target.dataset.tokenId;
    const tok = canvas?.tokens?.get(tokenId);
    if (!tok) return;
    tok.control({ releaseOthers: true });
    await canvas.animatePan({ x: tok.center.x, y: tok.center.y, duration: 250 });
  }

  static async #onCycleTokenStrikeOrder(event, target) {
    const tokenId = target.dataset.tokenId;
    const actor = canvas?.tokens?.get(tokenId)?.actor;
    if (!actor) return;
    const curr = actor.system.turnState?.strikeOrder || "normal";
    const next = curr === "normal" ? "first" : curr === "first" ? "last" : "normal";
    await actor.update({ "system.turnState.strikeOrder": next });
    BattleTrackerApp.refreshIfOpen();
  }

  static async #onToggleTokenFought(event, target) {
    const tokenId = target.dataset.tokenId;
    const actor = canvas?.tokens?.get(tokenId)?.actor;
    if (!actor) return;
    await actor.update({ "system.turnState.fought": !actor.system.turnState?.fought });
    BattleTrackerApp.refreshIfOpen();
  }
}
