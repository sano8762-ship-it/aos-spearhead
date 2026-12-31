import {
  SYSTEM_ID,
  TURN_PHASES
} from "../constants.mjs";
import { measureObjectiveControl } from "../canvas/measurement.mjs";
import { DataPackManager } from "./datapack-manager.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

/**
 * Create a fresh initial Spearhead Battle State object.
 */
export function createInitialBattleState(overrides = {}) {
  const tacticDeck = DataPackManager.getActiveTacticDeck();
  const allTacticIds = tacticDeck.map((c) => c.id);
  return {
    round: 1,
    maxRounds: 4,
    turnInRound: 1, // 1 or 2
    firstTurnSide: "attacker",
    activeSide: "attacker",
    phaseIndex: 0,
    underdog: "none", // "none" | "attacker" | "defender"
    realm: "aqshy",
    deployment: "horizontal",
    announcePhases: true,
    activeTwist: null,
    usedTwistIds: [],
    sides: {
      attacker: {
        label: "進攻方 Attacker",
        vp: 0,
        deck: foundry.utils.deepClone(allTacticIds),
        hand: [],
        scored: [],
        discard: []
      },
      defender: {
        label: "防守方 Defender",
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

/**
 * Shuffle an array in-place using Fisher-Yates.
 */
function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Look up a Battle Tactic card definition by ID.
 */
function getTacticCardById(id) {
  const deck = DataPackManager.getActiveTacticDeck();
  return deck.find((c) => c.id === id) ?? null;
}

/**
 * Spearhead Battle, Phase, VP, Twist & Battle Tactic Tracker (Foundry VTT v14 ApplicationV2).
 */
export class BattleTrackerApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;
  viewingHandSide = "attacker";

  static DEFAULT_OPTIONS = {
    id: "aos-spearhead-battle-tracker",
    classes: ["aos-spearhead", "aos-battle-tracker"],
    position: {
      width: 660,
      height: 720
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
      resetBattle: BattleTrackerApp.#onResetBattle,
      adjustVp: BattleTrackerApp.#onAdjustVp,
      scoreObjectives: BattleTrackerApp.#onScoreObjectives,
      setRealm: BattleTrackerApp.#onSetRealm,
      drawTwist: BattleTrackerApp.#onDrawTwist,
      viewHand: BattleTrackerApp.#onViewHand,
      drawTacticsTo3: BattleTrackerApp.#onDrawTacticsTo3,
      scoreTacticCard: BattleTrackerApp.#onScoreTacticCard,
      useCommandCard: BattleTrackerApp.#onUseCommandCard,
      discardTacticCard: BattleTrackerApp.#onDiscardTacticCard,
      editSideNames: BattleTrackerApp.#onEditSideNames,
      selectedTokenAction: BattleTrackerApp.#onSelectedTokenAction
    }
  };

  static PARTS = {
    tracker: {
      template: `systems/${SYSTEM_ID}/templates/apps/battle-tracker.hbs`,
      scrollable: [".aos-tracker-scroll"]
    }
  };

  static open() {
    if (!BattleTrackerApp.instance) {
      BattleTrackerApp.instance = new BattleTrackerApp();
    }
    BattleTrackerApp.instance.render({ force: true });
    return BattleTrackerApp.instance;
  }

  static refreshIfOpen() {
    if (BattleTrackerApp.instance?.rendered) {
      BattleTrackerApp.instance.render();
    }
  }

  static getState() {
    const raw = game.settings.get(SYSTEM_ID, "battleState");
    if (!raw || !raw.sides) return createInitialBattleState();
    return foundry.utils.mergeObject(createInitialBattleState(), raw, { inplace: false });
  }

  static async updateState(mutator) {
    const current = BattleTrackerApp.getState();
    const next = foundry.utils.deepClone(current);
    await mutator(next);

    if (game.user.isGM) {
      await game.settings.set(SYSTEM_ID, "battleState", next);
    } else {
      game.socket.emit(`system.${SYSTEM_ID}`, {
        type: "updateBattleState",
        state: next
      });
    }
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const state = BattleTrackerApp.getState();
    const currentPhase = TURN_PHASES[state.phaseIndex] ?? TURN_PHASES[0];

    const phases = TURN_PHASES.map((p, idx) => ({
      ...p,
      index: idx,
      isActive: idx === state.phaseIndex,
      isDone: idx < state.phaseIndex
    }));

    const handSideKey = this.viewingHandSide;
    const handSide = state.sides[handSideKey];
    const handCards = (handSide.hand || []).map(getTacticCardById).filter(Boolean);

    const controlledToken = canvas?.ready ? canvas.tokens.controlled?.[0] ?? null : null;
    const controlledUnit =
      controlledToken?.actor?.type === "unit" ? controlledToken.actor : null;

    const underdogLabel =
      state.underdog === "attacker"
        ? state.sides.attacker.label
        : state.underdog === "defender"
          ? state.sides.defender.label
          : "平手（無劣勢方 None）";

    return {
      ...context,
      state,
      phases,
      currentPhase,
      isAttackerActive: state.activeSide === "attacker",
      activeSideLabel: state.sides[state.activeSide]?.label ?? state.activeSide,
      underdogLabel,
      viewingHandSide: handSideKey,
      viewingAttackerHand: handSideKey === "attacker",
      handSide,
      handCards,
      deckRemaining: handSide.deck?.length ?? 0,
      scoredCount: handSide.scored?.length ?? 0,
      discardCount: handSide.discard?.length ?? 0,
      controlledUnit
    };
  }

  /** Reset turn flags on all unit Actors belonging to a given side ("attacker" | "defender" | "all"). */
  static async resetUnitsForSide(side, { resetRoundAbilities = false } = {}) {
    if (!game.user.isGM) return;
    const units = game.actors.filter(
      (a) => a.type === "unit" && (side === "all" || a.system.side === side)
    );
    for (const u of units) {
      await u.resetTurnState({ resetRoundAbilities });
    }
    // Also reset unlinked token actors on active scene
    if (canvas?.ready && canvas.scene) {
      for (const t of canvas.scene.tokens) {
        if (!t.isLinked && t.actor?.type === "unit") {
          if (side === "all" || t.actor.system.side === side) {
            await t.actor.resetTurnState({ resetRoundAbilities });
          }
        }
      }
    }
  }

  static async #onSetPhase(event, target) {
    const idx = Number(target.dataset.index || 0);
    await BattleTrackerApp.updateState(async (s) => {
      s.phaseIndex = Math.max(0, Math.min(TURN_PHASES.length - 1, idx));
    });
  }

  static async #onPrevPhase() {
    await BattleTrackerApp.updateState(async (s) => {
      s.phaseIndex = Math.max(0, s.phaseIndex - 1);
    });
  }

  static async #onNextPhase() {
    const state = BattleTrackerApp.getState();
    if (state.phaseIndex < TURN_PHASES.length - 1) {
      const nextIdx = state.phaseIndex + 1;
      const nextPhase = TURN_PHASES[nextIdx];
      await BattleTrackerApp.updateState((s) => {
        s.phaseIndex = nextIdx;
      });
      if (state.announcePhases) {
        await ChatMessage.create({
          content: `
            <div class="aos-chat-card">
              <header class="aos-card-header" style="background:${nextPhase.color};">
                <span class="phase-tag">第 ${state.round} 輪 · ${state.sides[state.activeSide].label}</span>
                <h4><i class="${nextPhase.icon}"></i> 進入【${nextPhase.label}】</h4>
              </header>
            </div>
          `
        });
      }
    } else {
      await BattleTrackerApp.#onEndTurn();
    }
  }

  static async #onSwitchActiveSide(event, target) {
    const side = target.dataset.side;
    if (side !== "attacker" && side !== "defender") return;
    await BattleTrackerApp.updateState((s) => {
      s.activeSide = side;
    });
  }

  static async #onEndTurn() {
    const state = BattleTrackerApp.getState();
    if (state.turnInRound === 1) {
      const nextSide = state.activeSide === "attacker" ? "defender" : "attacker";
      await BattleTrackerApp.updateState((s) => {
        s.turnInRound = 2;
        s.activeSide = nextSide;
        s.phaseIndex = 0;
      });
      await BattleTrackerApp.resetUnitsForSide(nextSide);
      await ChatMessage.create({
        content: `
          <div class="aos-chat-card">
            <header class="aos-card-header phase-purple">
              <span class="phase-tag">第 ${state.round} 戰鬥輪次 · 下半回合</span>
              <h4>輪到【${state.sides[nextSide].label}】開始回合！</h4>
            </header>
            <div class="aos-card-body">
              <p class="aos-rule-hint">已自動重置 ${state.sides[nextSide].label} 所有單位的本回合行動狀態。</p>
            </div>
          </div>
        `
      });
    } else {
      // End of Battle Round!
      if (state.round >= state.maxRounds) {
        const atkVp = state.sides.attacker.vp;
        const defVp = state.sides.defender.vp;
        const winner =
          atkVp > defVp
            ? `🏆 【${state.sides.attacker.label}】獲勝！`
            : defVp > atkVp
              ? `🏆 【${state.sides.defender.label}】獲勝！`
              : "⚔️ 雙方平手 Draw！";
        await ChatMessage.create({
          content: `
            <div class="aos-chat-card">
              <header class="aos-card-header phase-gold">
                <span class="phase-tag">先鋒軍第 4 輪結束 · 戰局終結 Battle Complete</span>
                <h4>${winner}</h4>
              </header>
              <div class="aos-card-body">
                <p class="aos-highlight-stat">${state.sides.attacker.label}：<strong>${atkVp} VP</strong> vs ${state.sides.defender.label}：<strong>${defVp} VP</strong></p>
              </div>
            </div>
          `
        });
      } else {
        await BattleTrackerApp.#advanceToNextRound();
      }
    }
  }

  static async #onStartNewRound() {
    await BattleTrackerApp.#advanceToNextRound();
  }

  static async #advanceToNextRound() {
    let newRoundNum = 1;
    let underdogText = "";
    await BattleTrackerApp.updateState((s) => {
      s.round = Math.min(s.maxRounds, s.round + 1);
      newRoundNum = s.round;
      s.turnInRound = 1;
      s.phaseIndex = 0;

      // Determine Underdog automatically based on trailing VP
      if (s.sides.attacker.vp < s.sides.defender.vp) s.underdog = "attacker";
      else if (s.sides.defender.vp < s.sides.attacker.vp) s.underdog = "defender";
      else s.underdog = "none";

      underdogText =
        s.underdog === "none"
          ? "雙方 VP 平手（無劣勢方）"
          : `${s.sides[s.underdog].label}（VP 落後）`;
    });

    await BattleTrackerApp.resetUnitsForSide("all", { resetRoundAbilities: true });

    await ChatMessage.create({
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-dark">
            <span class="phase-tag">新戰鬥輪次開始 Start of Battle Round</span>
            <h4>進入第 ${newRoundNum} / 4 戰鬥輪次！</h4>
          </header>
          <div class="aos-card-body">
            <ol style="margin:0;padding-left:18px;font-size:13px;">
              <li>請點擊<strong>「先攻擲骰 Priority Roll」</strong>決定本輪誰先手（平手由上一輪先手方獲勝）。</li>
              <li>本輪<strong>劣勢方 (Underdog)</strong>：<strong>${underdogText}</strong></li>
              <li>請點擊<strong>「抽取轉折卡 Draw Twist」</strong>揭示本輪界域規則。</li>
              <li>雙方可先自由棄掉不想要的戰術卡，再<strong>「補滿至 3 張戰術卡」</strong>。</li>
            </ol>
          </div>
        </div>
      `
    });
  }

  static async #onRollPriority() {
    const state = BattleTrackerApp.getState();
    const atkRoll = await new foundry.dice.Roll("1d6").evaluate();
    const defRoll = await new foundry.dice.Roll("1d6").evaluate();

    let winnerSide = "attacker";
    let tieNote = "";
    if (atkRoll.total > defRoll.total) {
      winnerSide = "attacker";
    } else if (defRoll.total > atkRoll.total) {
      winnerSide = "defender";
    } else {
      winnerSide = state.firstTurnSide || "attacker";
      tieNote = `（點數平手，依規則由上一輪先手方【${state.sides[winnerSide].label}】贏得先攻權！）`;
    }

    await ChatMessage.create({
      rolls: [atkRoll, defRoll],
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-gold">
            <span class="phase-tag">第 ${state.round} 輪 · 先攻擲骰 Priority Roll</span>
            <h4>贏家：【${state.sides[winnerSide].label}】</h4>
          </header>
          <div class="aos-card-body">
            <p>${state.sides.attacker.label}：<span class="die-pip hit">${atkRoll.total}</span> ｜ ${state.sides.defender.label}：<span class="die-pip hit">${defRoll.total}</span></p>
            ${tieNote ? `<p class="aos-rule-hint">${tieNote}</p>` : ""}
            <p class="aos-rule-hint">贏得先攻擲骰的一方可選擇自己先手或讓對手先手（請在戰局面板點選本輪先手方）。</p>
          </div>
        </div>
      `
    });

    await BattleTrackerApp.updateState((s) => {
      s.firstTurnSide = winnerSide;
      s.activeSide = winnerSide;
    });
  }

  static async #onAdjustVp(event, target) {
    const side = target.dataset.side;
    const delta = Number(target.dataset.delta || 0);
    await BattleTrackerApp.updateState((s) => {
      if (!s.sides[side]) return;
      s.sides[side].vp = Math.max(0, s.sides[side].vp + delta);
      if (s.sides.attacker.vp < s.sides.defender.vp) s.underdog = "attacker";
      else if (s.sides.defender.vp < s.sides.attacker.vp) s.underdog = "defender";
      else s.underdog = "none";
    });
  }

  /**
   * Automatically evaluate all Objective Markers on the active Scene and award Spearhead Primary VP (up to 3 VP):
   * - Control 1+ objectives: +1 VP
   * - Control 2+ objectives: +1 VP
   * - Control more objectives than opponent: +1 VP
   */
  static async #onScoreObjectives() {
    if (!canvas?.ready || !canvas.scene) {
      ui.notifications.warn("請先開啟具有目標點的戰場場景 (Scene)！");
      return;
    }

    const objTokens = canvas.tokens.placeables.filter((t) => t.actor?.type === "objective");
    if (!objTokens.length) {
      ui.notifications.warn("目前場景上沒有任何「戰場目標點 Objective Marker」Token！");
      return;
    }

    let atkControlled = 0;
    let defControlled = 0;
    const lines = [];

    for (const ot of objTokens) {
      const res = measureObjectiveControl(ot);
      let controller = ot.actor.system.controlledBy || "none";
      if (res.attackerScore > res.defenderScore) controller = "attacker";
      else if (res.defenderScore > res.attackerScore) controller = "defender";
      // Sticky control: if tied (including 0 vs 0), previous controller keeps it!

      if (game.user.isGM && controller !== ot.actor.system.controlledBy) {
        await ot.actor.update({ "system.controlledBy": controller });
      }
      if (controller === "attacker") atkControlled++;
      else if (controller === "defender") defControlled++;

      const tag =
        controller === "attacker"
          ? "🔵 進攻方"
          : controller === "defender"
            ? "🔴 防守方"
            : "⚪ 未控制";
      lines.push(
        `<li><strong>${ot.name}</strong>：進攻 ${res.attackerScore} vs 防守 ${res.defenderScore} ➔ <b>${tag}</b></li>`
      );
    }

    canvas.tokens.placeables.forEach((t) => t.refresh());

    const state = BattleTrackerApp.getState();
    const active = state.activeSide;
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
    });

    await ChatMessage.create({
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-purple">
            <span class="phase-tag">第 ${state.round} 輪 · 回合結束目標點計分 Primary Scoring</span>
            <h4>${state.sides[active].label} 獲得 +${vpGained} VP！</h4>
          </header>
          <div class="aos-card-body">
            <ul style="margin:0 0 8px;padding-left:18px;font-size:12px;">${lines.join("")}</ul>
            <p>控制目標數：<strong>進攻方 ${atkControlled}</strong> vs <strong>防守方 ${defControlled}</strong></p>
            <p class="aos-highlight-stat">${reasons.length ? reasons.join("、") : "未達成目標點計分條件 (+0 VP)"}</p>
          </div>
        </div>
      `
    });
  }

  static async #onSetRealm(event, target) {
    const realm = target.value || target.dataset.realm || "aqshy";
    await BattleTrackerApp.updateState((s) => {
      s.realm = realm;
      s.usedTwistIds = [];
      s.activeTwist = null;
    });
  }

  static async #onDrawTwist() {
    const state = BattleTrackerApp.getState();
    const twistDecks = DataPackManager.getActiveTwistDecks();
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
    });

    const realmName = state.realm === "ghyran" ? "戰場環境 B (Verdant)" : "戰場環境 A (Volcanic)";
    await ChatMessage.create({
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header ${state.realm === "ghyran" ? "phase-green" : "phase-orange"}">
            <span class="phase-tag">第 ${state.round} 輪轉折卡 Twist Card · ${realmName}</span>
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
    const side = this.viewingHandSide;
    let drawnCards = [];
    await BattleTrackerApp.updateState((s) => {
      const p = s.sides[side];
      let shuffled = shuffleArray(p.deck);
      while (p.hand.length < 3 && shuffled.length > 0) {
        const nextId = shuffled.pop();
        p.hand.push(nextId);
        drawnCards.push(getTacticCardById(nextId)?.tacticTitle ?? nextId);
      }
      p.deck = shuffled;
    });

    if (drawnCards.length > 0) {
      ui.notifications.info(`已抽取 ${drawnCards.length} 張先鋒軍戰術卡補滿手牌！`);
    } else {
      ui.notifications.info("手牌已滿 3 張或牌庫已抽完。");
    }
  }

  static async #onScoreTacticCard(event, target) {
    const cardId = target.dataset.cardId;
    const side = this.viewingHandSide;
    const card = getTacticCardById(cardId);
    if (!card) return;

    const state = BattleTrackerApp.getState();
    await BattleTrackerApp.updateState((s) => {
      const p = s.sides[side];
      p.hand = p.hand.filter((id) => id !== cardId);
      p.scored.push(cardId);
      p.vp += 1;
    });

    await ChatMessage.create({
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
    const cardId = target.dataset.cardId;
    const side = this.viewingHandSide;
    const card = getTacticCardById(cardId);
    if (!card) return;

    const state = BattleTrackerApp.getState();
    await BattleTrackerApp.updateState((s) => {
      const p = s.sides[side];
      p.hand = p.hand.filter((id) => id !== cardId);
      p.discard.push(cardId);
    });

    await ChatMessage.create({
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
    const cardId = target.dataset.cardId;
    const side = this.viewingHandSide;
    await BattleTrackerApp.updateState((s) => {
      const p = s.sides[side];
      p.hand = p.hand.filter((id) => id !== cardId);
      p.discard.push(cardId);
    });
  }

  static async #onEditSideNames() {
    const state = BattleTrackerApp.getState();
    await DialogV2.prompt({
      window: { title: "設定雙方名稱與陣營" },
      content: `
        <div class="aos-form-grid">
          <div class="form-group">
            <label>進攻方名稱 Attacker</label>
            <input type="text" name="atkLabel" value="${foundry.utils.escapeHTML(state.sides.attacker.label)}" />
          </div>
          <div class="form-group">
            <label>防守方名稱 Defender</label>
            <input type="text" name="defLabel" value="${foundry.utils.escapeHTML(state.sides.defender.label)}" />
          </div>
          <label style="display:flex;align-items:center;gap:6px;">
            <input type="checkbox" name="announcePhases" ${state.announcePhases ? "checked" : ""} />
            切換階段時發送聊天室提醒
          </label>
        </div>
      `,
      ok: {
        label: "儲存",
        callback: async (event, button) => {
          const f = button.form.elements;
          await BattleTrackerApp.updateState((s) => {
            s.sides.attacker.label = f.atkLabel.value.trim() || "進攻方 Attacker";
            s.sides.defender.label = f.defLabel.value.trim() || "防守方 Defender";
            s.announcePhases = f.announcePhases.checked;
          });
        }
      }
    });
  }

  static async #onResetBattle() {
    const confirmed = await DialogV2.confirm({
      window: { title: "重開新先鋒軍戰局 Reset Spearhead Battle" },
      content: "<p>確定要將戰鬥輪次歸回第 1 輪、清空雙方 VP 並洗回所有 12 張先鋒軍戰術卡與轉折卡嗎？</p>"
    });
    if (!confirmed) return;

    const current = BattleTrackerApp.getState();
    const fresh = createInitialBattleState({
      realm: current.realm,
      deployment: current.deployment,
      sides: {
        attacker: {
          ...createInitialBattleState().sides.attacker,
          label: current.sides.attacker.label
        },
        defender: {
          ...createInitialBattleState().sides.defender,
          label: current.sides.defender.label
        }
      }
    });
    await BattleTrackerApp.updateState((s) => Object.assign(s, fresh));
    await BattleTrackerApp.resetUnitsForSide("all", { resetRoundAbilities: true });
    ui.notifications.info("已重置先鋒軍戰局、洗勻雙方 12 張戰術牌庫並重置單位行動狀態！");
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
  }
}
