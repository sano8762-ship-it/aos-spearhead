/**
 * GM window for the computer opponent: shows the next step and its reason,
 * executes it only when the GM confirms, and can put tokens/states back.
 * Supports a full Spearhead match: deployment, hero abilities, reinforcements,
 * movement, shooting, charging (strict 2D6), combat (pile-in + melee attacks),
 * objective scoring, and turn/phase progression.
 */
import { SYSTEM_ID, TURN_PHASES } from "../constants.mjs";
import { TableManager } from "../apps/table-manager.mjs";
import { BattleTrackerApp } from "../apps/battle-tracker.mjs";
import { DataPackManager } from "../apps/datapack-manager.mjs";
import { TokenMoveLimiter } from "../canvas/move-limiter.mjs";
import { validateTokenPlacement } from "../canvas/deployment-validator.mjs";
import { AttackFlow } from "../dice/attack-flow.mjs";
import { getPixelsPerInch } from "../canvas/measurement.mjs";
import { show3DDice } from "../utils/integrations.mjs";
import {
  planDeployment,
  sortForDeployment,
  planMove,
  extendRouteForRun,
  planHeroAbility,
  planReinforcement,
  planCornerAmbush,
  planShoot,
  planCharge,
  findChargeLanding,
  planFight,
  squadTokens,
  aliveModels
} from "./planner.mjs";
import { listFactionAIProfiles, resolveFactionAIProfile } from "./faction-profiles.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
const strip = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").trim();

const STRIKE_RANK = { first: 0, normal: 1, last: 2 };

export class OpponentApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "aos-opponent",
    window: { title: "電腦對手", icon: "fa-solid fa-robot", resizable: true },
    position: { width: 410, height: "auto", left: 120, top: 120 },
    actions: {
      next: OpponentApp.#onNext,
      confirm: OpponentApp.#onConfirm,
      runPhase: OpponentApp.#onRunPhase,
      autoTurn: OpponentApp.#onAutoTurn,
      stopAuto: OpponentApp.#onStopAuto,
      skip: OpponentApp.#onSkip,
      undo: OpponentApp.#onUndo,
      nextPhase: OpponentApp.#onNextPhase,
      endTurn: OpponentApp.#onEndTurn,
      score: OpponentApp.#onScore,
      startRound: OpponentApp.#onStartRound
    }
  };

  static #instance = null;
  static #hookBound = false;

  static #bindSyncHook() {
    if (OpponentApp.#hookBound) return;
    OpponentApp.#hookBound = true;
    Hooks.on("updateSetting", (setting) => {
      const key = setting?.key || "";
      if (key !== `${SYSTEM_ID}.battleStatesByTable` && key !== `${SYSTEM_ID}.battleState`) return;
      const app = OpponentApp.#instance;
      if (!app || !app.rendered || app.#busy) return;
      app.plan = null;
      app.#clearPreview();
      app.next();
    });
  }

  static open() {
    if (!game.user.isGM) return ui.notifications.warn("電腦對手只能由 GM 操作。");
    OpponentApp.#bindSyncHook();
    OpponentApp.#instance ??= new OpponentApp();
    OpponentApp.#instance.render({ force: true });
    return OpponentApp.#instance;
  }

  folderId = "";
  sideOverride = "auto";
  profileOverride = "auto";
  stepDelayMs = 1200;
  plan = null;
  message = "選擇電腦要指揮的軍團，再按「下一步」。";
  history = [];
  /** Units / abilities handled in the current phase, and objectives claimed */
  #done = new Map();
  #turnKey = "";
  #preview = null;
  #busy = false;
  #stopRequested = false;

  /** Actor folders that hold unit actors. */
  static forceFolders() {
    return game.folders.filter(
      (f) => f.type === "Actor" && game.actors.some((a) => a.folder?.id === f.id && a.type === "unit" && !a.getFlag(SYSTEM_ID, "isBattlefieldToken"))
    );
  }

  #units() {
    return game.actors.filter(
      (a) => a.folder?.id === this.folderId && a.type === "unit" && !a.getFlag(SYSTEM_ID, "isBattlefieldToken")
    );
  }

  /** Automatically place the AI on the opposite side of the player's placed units (defaults to defender). */
  #resolveSide(scene, units) {
    if (this.sideOverride === "defender" || this.sideOverride === "attacker") {
      return this.sideOverride;
    }
    const aiActorIds = new Set(units.map((u) => u.id));
    let playerAtk = 0;
    let playerDef = 0;
    for (const tok of scene?.tokens || []) {
      const a = tok.actor;
      if (!a || a.type !== "unit" || a.getFlag(SYSTEM_ID, "isBattlefieldToken")) continue;
      if (aiActorIds.has(a.id)) continue;
      if (a.system?.side === "defender") playerDef++;
      else playerAtk++;
    }
    if (playerAtk > playerDef) return "defender";
    if (playerDef > playerAtk) return "attacker";
    return "defender";
  }

  #context() {
    const scene = canvas.scene;
    if (!canvas.ready || !scene) return null;
    const tableId =
      TableManager.getTableIdForScene(scene.id) ||
      BattleTrackerApp.instance?.getActiveTableId?.() ||
      TableManager.getUserTableId?.() ||
      "table-1";
    const state = BattleTrackerApp.getState(tableId);
    const phase = TURN_PHASES[state.phaseIndex ?? 0];
    const units = this.#units();
    const side = this.#resolveSide(scene, units);
    const deploying = TokenMoveLimiter.isDeploymentPhase(scene);
    return { scene, tableId, state, phase, units, side, deploying };
  }

  /** Units of the same name are told apart by group number. */
  #label(actor, units) {
    const same = units.filter((a) => a.name === actor.name);
    return same.length > 1 ? `${actor.name}（第 ${same.indexOf(actor) + 1} 組）` : actor.name;
  }

  /** Every living model is on the board and legally placed on the AI's resolved side. */
  #isDeployed(ctx, actor, docs) {
    if (!docs.length || docs.length < aliveModels(actor, docs)) return false;
    const otherDocs = Array.from(ctx.scene.tokens);
    return docs.every((token) =>
      validateTokenPlacement({
        tokenDoc: token, destX: token.x, destY: token.y, ruleId: "deploy_phase",
        deploymentMode: ctx.state.deployment, otherDocs, sideOverride: ctx.side
      }).ok
    );
  }

  /** The next unit/action that needs a decision, as a plan; or a message saying why there is none. */
  #computePlan() {
    const ctx = this.#context();
    if (!ctx) return { message: "請先開啟戰場場景。" };
    if (!ctx.units.length) return { message: "請先選擇有單位的軍團資料夾。" };
    const { scene, state, phase, units, side } = ctx;

    const key = ctx.deploying
      ? `${scene.id}:deploy:${side}`
      : `${scene.id}:${state.round}:${state.turnInRound}:${phase.id}:${side}`;
    if (key !== this.#turnKey) {
      this.#turnKey = key;
      this.#done.clear();
    }
    const claimed = () => new Set([...this.#done.values()].filter(Boolean));
    const isMyTurn = state.activeSide === side;
    const labelOf = (a) => this.#label(a, units);
    const profile = resolveFactionAIProfile(units, this.profileOverride);

    // 1. Deployment Phase (role-ordered per active tactical AI profile)
    if (ctx.deploying) {
      for (const actor of sortForDeployment(units, profile)) {
        if (this.#done.has(actor.id)) continue;
        const docs = squadTokens(scene, actor.id);
        if (!aliveModels(actor, docs) || this.#isDeployed(ctx, actor, docs)) continue;
        const plan = planDeployment(scene, actor, docs, labelOf(actor), state.deployment, claimed(), side, profile);
        return { plan, unitId: actor.id };
      }
      return { message: "部署完畢。進入第 1 輪後，可由下方按鈕推進回合。" };
    }

    // 2. Combat Phase allows alternating activations on BOTH players' turns
    if (phase.id === "combat") {
      const sorted = [...units].sort((a, b) => {
        const ra = STRIKE_RANK[a.system?.turnState?.strikeOrder || "normal"] ?? 1;
        const rb = STRIKE_RANK[b.system?.turnState?.strikeOrder || "normal"] ?? 1;
        return ra - rb;
      });
      for (const actor of sorted) {
        if (this.#done.has(actor.id)) continue;
        const docs = squadTokens(scene, actor.id);
        if (!docs.length) continue;
        const plan = planFight(scene, docs, labelOf(actor), side);
        if (plan) return { plan, unitId: plan.unitId };
      }
      return {
        message: "本階段沒有可接戰的電腦單位了（若玩家仍有接戰單位請交替執行；都完成後可按「下一階段」）。"
      };
    }

    // 3. All other phases are active-player only
    if (!isMyTurn) {
      return {
        message: `現在是對手的「${phase.short}」。輪到電腦的回合或進入近戰階段再按「下一步」。`
      };
    }

    if (phase.id === "startOfTurn") {
      return {
        message:
          state.turnInRound === 1
            ? "輪次開始：可先按下方「輪次開場擲骰／抽牌」，完成後按「下一階段」。"
            : "回合開始：確認開場效果後按「下一階段」進入英雄階段。"
      };
    }

    if (phase.id === "hero") {
      const plan = planHeroAbility(scene, units, side, new Set(this.#done.keys()), labelOf);
      if (plan) return { plan, unitId: plan.unitId };
      return { message: "英雄階段沒有更多可自動發動的技能。可按「下一階段」進入移動階段。" };
    }

    if (phase.id === "movement") {
      // Check destroyed reinforcement units first
      for (const actor of units) {
        if (this.#done.has(actor.id)) continue;
        const rPlan = planReinforcement(scene, actor, labelOf(actor), state.deployment, side);
        if (rPlan) return { plan: rPlan, unitId: rPlan.unitId };
      }
      // Specialized profile: check corner ambush reserves (e.g., tunnel reserve units, Rounds 1–3)
      if (profile.ambushCornerRule && Number(state.round ?? 1) <= (profile.ambushCornerRule.lastRound ?? 3)) {
        for (const actor of units) {
          if (this.#done.has(actor.id)) continue;
          const aPlan = planCornerAmbush(scene, actor, labelOf(actor), side, profile.ambushCornerRule);
          if (aPlan) return { plan: aPlan, unitId: aPlan.unitId };
        }
      }
      // Then normal moves for living unmoved units
      for (const actor of units) {
        if (this.#done.has(actor.id)) continue;
        const docs = squadTokens(scene, actor.id);
        if (!docs.length || docs.some((d) => d.actor.system.turnState?.moved)) continue;
        return { plan: planMove(scene, docs, labelOf(actor), claimed(), profile), unitId: actor.id };
      }
      return { message: "本回合能部署增援與移動的單位都處理完了。可按「下一階段」進入射擊階段。" };
    }

    if (phase.id === "shooting") {
      for (const actor of units) {
        if (this.#done.has(actor.id)) continue;
        const docs = squadTokens(scene, actor.id);
        if (!docs.length) continue;
        const plan = planShoot(scene, docs, labelOf(actor), side, profile);
        if (plan) return { plan, unitId: plan.unitId };
      }
      return { message: "本回合沒有可射擊的電腦單位了。可按「下一階段」進入衝鋒階段。" };
    }

    if (phase.id === "charge") {
      for (const actor of units) {
        if (this.#done.has(actor.id)) continue;
        const docs = squadTokens(scene, actor.id);
        if (!docs.length) continue;
        const plan = planCharge(scene, docs, labelOf(actor), side, profile);
        if (plan) return { plan, unitId: plan.unitId };
      }
      return { message: "本回合沒有可衝鋒的電腦單位了。可按「下一階段」進入近戰階段。" };
    }

    if (phase.id === "endOfTurn") {
      return { message: "回合結束：請按下方「結算計分」，再按「結束回合」交棒給對手。" };
    }

    return { message: `現在是「${phase.short}」。請按「下一階段」繼續。` };
  }

  /** A token's x/y only reach the new position once its animation ends: plan from settled positions. */
  async #settle() {
    await Promise.all(canvas.tokens.placeables.map((t) => t.movementAnimationPromise));
  }

  async next() {
    await this.#settle();
    const result = this.#computePlan();
    this.plan = result.plan ? { ...result.plan, unitId: result.unitId } : null;
    this.message = result.message ?? "";
    this.#drawPreview();
    return this.render();
  }

  async confirm() {
    const shown = this.plan;
    if (!shown || this.#busy) return;
    this.#busy = true;
    try {
      await this.#settle();
      // The board may have changed since the plan was shown: never execute a stale one
      const fresh = this.#computePlan();
      const same =
        fresh.plan &&
        fresh.unitId === shown.unitId &&
        fresh.plan.type === shown.type &&
        JSON.stringify(fresh.plan.members ?? null) === JSON.stringify(shown.members ?? null) &&
        fresh.plan.targetTokenId === shown.targetTokenId &&
        fresh.plan.itemId === shown.itemId;
      if (!same) {
        await this.next();
        ui.notifications.warn("場面有變動，已重新規劃。請再看一次後確認。");
        return;
      }
      await this.#execute(shown);
      this.#done.set(shown.unitId, shown.objectiveId ?? null);
      this.plan = null;
      await this.next();
    } finally {
      this.#busy = false;
    }
  }

  async #execute(plan) {
    const scene = canvas.scene;
    const bypass = { aosBypassMoveLimit: true };
    const record = { type: plan.type, unitId: plan.unitId, sceneId: scene.id, members: [] };

    if (plan.type === "deploy") {
      const actor = game.actors.get(plan.actorId);
      if (actor && plan.side && actor.system.side !== plan.side) {
        record.prevSide = actor.system.side;
        await actor.update({ "system.side": plan.side });
      }
      const moved = plan.members.filter((m) => m.tokenId);
      if (moved.length) {
        await scene.updateEmbeddedDocuments(
          "Token", moved.map((m) => ({ _id: m.tokenId, ...m.position })), { ...bypass, animate: false }
        );
        record.members.push(...moved.map((m) => ({ tokenId: m.tokenId, from: m.from })));
      }
      const numbered = plan.members.length > 1;
      const added = [];
      for (const [i, m] of plan.members.entries()) {
        if (m.tokenId) continue;
        const data = { ...m.position };
        if (numbered) data.name = `${plan.name} #${i + 1}`;
        added.push((await actor.getTokenDocument(data, { parent: scene })).toObject());
      }
      if (added.length) {
        const created = await scene.createEmbeddedDocuments("Token", added);
        record.members.push(...created.map((t) => ({ tokenId: t.id, created: true })));
      }
    } else if (plan.type === "reinforce") {
      const actor = game.actors.get(plan.actorId);
      if (!actor) return;
      const maxModels = Math.max(1, Number(actor.system.models?.max ?? 1));
      const maxHealth = Math.max(
        Number(actor.system.health?.max ?? 1),
        maxModels * Math.max(1, Number(actor.system.woundsPerModel ?? 1))
      );
      record.actorId = actor.id;
      record.prevReinforceState = {
        "system.side": actor.system.side,
        "system.models.value": actor.system.models?.value ?? 0,
        "system.health.value": actor.system.health?.value ?? 0,
        "system.reinforcementUsed": Boolean(actor.system.reinforcementUsed)
      };
      await actor.update({
        "system.side": plan.side,
        "system.models.value": maxModels,
        "system.health.max": maxHealth,
        "system.health.value": maxHealth,
        "system.reinforcementUsed": true,
        "system.turnState": {
          moved: false,
          ran: false,
          retreated: false,
          shot: false,
          charged: false,
          fought: false,
          strikeOrder: "normal",
          controlBonus: 0,
          moveCapOverride: 0,
          moveCapMode: "freeDeploy"
        }
      });
      const numbered = plan.members.length > 1;
      const added = [];
      for (const [i, m] of plan.members.entries()) {
        const data = { ...m.position };
        if (numbered) data.name = `${plan.name} #${i + 1}`;
        added.push((await actor.getTokenDocument(data, { parent: scene })).toObject());
      }
      if (added.length) {
        const created = await scene.createEmbeddedDocuments("Token", added);
        record.members.push(...created.map((t) => ({ tokenId: t.id, created: true })));
      }
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content: `
          <div class="aos-chat-card aos-action-card">
            <header class="aos-card-header phase-grey">
              <span class="phase-tag">電腦對手 · 呼叫增援 Call for Reinforcements</span>
              <h4>${esc(plan.name)} 重返戰場！</h4>
            </header>
            <div class="aos-card-body"><p>${esc(plan.reason)}</p></div>
          </div>`
      });
    } else if (plan.type === "ability") {
      const actor = game.actors.get(plan.actorId);
      const item = actor?.items.get(plan.itemId);
      if (item) {
        record.actorId = actor.id;
        record.itemId = item.id;
        record.prevItemUsed = Boolean(item.system?.used);
        await item.useAbility();
      }
    } else if (plan.type === "move") {
      const tokens = plan.members.map((m) => scene.tokens.get(m.tokenId));
      record.members = plan.members.map((m, i) => {
        const t = tokens[i].actor.system.turnState ?? {};
        return {
          tokenId: m.tokenId,
          from: m.from,
          turnState: {
            "system.turnState.moved": Boolean(t.moved),
            "system.turnState.ran": Boolean(t.ran),
            "system.turnState.moveCapMode": t.moveCapMode ?? "",
            "system.turnState.moveCapOverride": t.moveCapOverride ?? 0
          }
        };
      });
      let moveMembers = plan.members;
      let didRun = false;
      if (plan.suggestRun && plan.fullPath?.length) {
        const runRoll = await new foundry.dice.Roll("1d6").evaluate();
        await show3DDice(runRoll);
        const totalIn = (plan.baseMoveInches || 0) + runRoll.total;
        const extended = extendRouteForRun(tokens, plan.startPoint, plan.fullPath, plan.offsets, totalIn, getPixelsPerInch(scene));
        if (extended?.members?.length) {
          moveMembers = extended.members;
          didRun = true;
          await tokens[0].actor.update({
            "system.turnState.ran": true,
            "system.turnState.moveCapMode": "run",
            "system.turnState.moveCapOverride": totalIn
          });
          await ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor: tokens[0].actor }),
            rolls: [runRoll],
            content: `
              <div class="aos-chat-card aos-action-card">
                <header class="aos-card-header phase-grey">
                  <span class="phase-tag">電腦對手 · 奔跑 Run</span>
                  <h4>${esc(plan.name)} 奔跑 +${runRoll.total}"（上限 ${totalIn}"）</h4>
                </header>
                <div class="aos-card-body"><p>本回合已奔跑，依先鋒規則本回合不可射擊或衝鋒。</p></div>
              </div>`
          });
        }
      }
      if (!didRun && !tokens.some((t) => t.actor.system.turnState?.moveCapOverride)) {
        await tokens[0].actor.performNormalMove();
      }
      await Promise.all(
        moveMembers.map((m, i) => tokens[i].move(m.waypoints, { ...bypass, autoRotate: false, showRuler: false }))
      );
      await this.#settle();
      for (const token of tokens) {
        await token.actor.update(
          didRun
            ? { "system.turnState.moved": true, "system.turnState.ran": true }
            : { "system.turnState.moved": true }
        );
      }
    } else if (plan.type === "shoot") {
      const actor = game.actors.get(plan.actorId);
      const targetDoc = scene.tokens.get(plan.targetTokenId);
      const targetPlaceable = canvas.tokens.get(plan.targetTokenId) ?? targetDoc;
      if (!actor || !targetDoc?.actor) return;
      const t = actor.system.turnState ?? {};
      record.actorId = actor.id;
      record.prevTurnState = { "system.turnState.shot": Boolean(t.shot) };
      for (const wid of plan.weaponIds) {
        const weapon = actor.items.get(wid);
        if (!weapon) continue;
        await AttackFlow.executeAttack({
          attackerActor: actor,
          weaponItem: weapon,
          targetToken: targetPlaceable,
          targetActor: targetDoc.actor,
          attackingModels: Math.max(1, plan.attackingModels || 1),
          extraAttacks: 0,
          championBonus: false,
          customHitMod: 0,
          allOutAttack: false,
          targetInCover: Boolean(plan.targetInCover),
          guardedHero: false,
          onlySixesHit: false,
          failOn1To3: false,
          customWoundMod: 0,
          extraRend: 0,
          antiTriggered: false,
          extraDamage: 0,
          attackerCharged: false,
          critChoice: ""
        });
      }
    } else if (plan.type === "charge") {
      const actor = game.actors.get(plan.actorId);
      const docs = squadTokens(scene, plan.actorId);
      const targetDoc = scene.tokens.get(plan.targetTokenId);
      if (!actor || !docs.length || !targetDoc) return;
      const t = actor.system.turnState ?? {};
      record.actorId = actor.id;
      record.members = docs.map((d) => ({
        tokenId: d.id,
        from: { x: d.x, y: d.y },
        turnState: {
          "system.turnState.charged": Boolean(t.charged),
          "system.turnState.moveCapMode": t.moveCapMode ?? "",
          "system.turnState.moveCapOverride": t.moveCapOverride ?? 0
        }
      }));
      const roll = await new foundry.dice.Roll("2d6").evaluate();
      await show3DDice(roll);
      const total = roll.total;
      const success = total >= plan.neededRoll;

      let outcomeNote = "";
      if (success) {
        const landing = findChargeLanding(scene, docs, targetDoc, total, plan.side);
        if (landing) {
          await Promise.all(
            landing.members.map((m, i) => docs[i].move(m.waypoints, { ...bypass, autoRotate: false, showRuler: false }))
          );
          await this.#settle();
          outcomeNote = `衝鋒<strong>成功</strong>！已移動至距離「${esc(targetDoc.name)}」0.5" 內。`;
        } else {
          outcomeNote = `擲出 <strong>${total}"</strong>（足夠衝鋒），但目標周圍空位過窄，請 GM 手動微調模型至 0.5" 內。`;
        }
      } else {
        outcomeNote = `衝鋒<strong>失敗</strong>（需要 ${plan.neededRoll}+，擲出 ${total}）！依先鋒嚴格規則原地不動。`;
      }
      await actor.update({
        "system.turnState.charged": true,
        "system.turnState.moveCapOverride": success ? total : 0,
        "system.turnState.moveCapMode": success ? "charge" : ""
      });
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        rolls: [roll],
        content: `
          <div class="aos-chat-card aos-action-card">
            <header class="aos-card-header phase-orange">
              <span class="phase-tag">電腦對手 · 衝鋒階段 Charge Phase</span>
              <h4>${esc(plan.name)} ➔ ${esc(targetDoc.name)}（${total}"）</h4>
            </header>
            <div class="aos-card-body"><p>${outcomeNote}</p></div>
          </div>`
      });
    } else if (plan.type === "fight") {
      const actor = game.actors.get(plan.actorId);
      const targetDoc = scene.tokens.get(plan.targetTokenId);
      const targetPlaceable = canvas.tokens.get(plan.targetTokenId) ?? targetDoc;
      if (!actor || !targetDoc?.actor) return;
      const t = actor.system.turnState ?? {};
      record.actorId = actor.id;
      record.prevTurnState = {
        "system.turnState.fought": Boolean(t.fought),
        "system.turnState.moveCapMode": t.moveCapMode ?? "",
        "system.turnState.moveCapOverride": t.moveCapOverride ?? 0
      };
      if (plan.pileInMembers?.length) {
        const docs = plan.pileInMembers.map((m) => scene.tokens.get(m.tokenId));
        record.members = plan.pileInMembers.map((m) => ({ tokenId: m.tokenId, from: m.from }));
        await Promise.all(
          plan.pileInMembers.map((m, i) => docs[i].move(m.waypoints, { ...bypass, autoRotate: false, showRuler: false }))
        );
        await this.#settle();
      }
      await actor.update({
        "system.turnState.fought": true,
        "system.turnState.moveCapOverride": 3,
        "system.turnState.moveCapMode": "pileIn"
      });
      for (const wid of plan.weaponIds) {
        const weapon = actor.items.get(wid);
        if (!weapon) continue;
        await AttackFlow.executeAttack({
          attackerActor: actor,
          weaponItem: weapon,
          targetToken: targetPlaceable,
          targetActor: targetDoc.actor,
          attackingModels: Math.max(1, plan.attackingModels || 1),
          extraAttacks: 0,
          championBonus: false,
          customHitMod: 0,
          allOutAttack: false,
          targetInCover: false,
          guardedHero: false,
          onlySixesHit: false,
          failOn1To3: false,
          customWoundMod: 0,
          extraRend: 0,
          antiTriggered: false,
          extraDamage: 0,
          attackerCharged: Boolean(plan.attackerCharged),
          critChoice: ""
        });
      }
    }
    this.history.push(record);
  }

  #pause(ms) {
    return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
  }

  async #showStepPreview(plan) {
    this.plan = plan;
    this.#drawPreview();
    if (plan.targetTokenId) {
      const targetToken = canvas.tokens?.get?.(plan.targetTokenId);
      targetToken?.setTarget?.(true, { releaseOthers: true, groupSelection: false });
    }
    this.render();
    const isCombatAction = plan.type === "shoot" || plan.type === "charge" || plan.type === "fight";
    const waitMs = isCombatAction ? Math.round(this.stepDelayMs * 1.45) : this.stepDelayMs;
    if (waitMs > 0) await this.#pause(waitMs);
  }

  /**
   * Execute every remaining planned action in the current phase (except combat,
   * which alternates activations with the human player).
   */
  async runPhase() {
    if (this.#busy) return;
    const ctx = this.#context();
    if (!ctx) return;
    if (!ctx.deploying && ctx.phase.id === "combat") {
      ui.notifications.info("近戰階段需與玩家交替啟動，請逐一確認。");
      return;
    }
    this.#busy = true;
    this.#stopRequested = false;
    let steps = 0;
    try {
      while (steps < 30 && !this.#stopRequested) {
        await this.#settle();
        const fresh = this.#computePlan();
        if (!fresh.plan) {
          this.plan = null;
          this.message = steps > 0
            ? `已自動執行本階段 ${steps} 個動作。${fresh.message || ""}`
            : (fresh.message || "本階段沒有可執行的動作。");
          break;
        }
        const plan = { ...fresh.plan, unitId: fresh.unitId };
        await this.#showStepPreview(plan);
        if (this.#stopRequested) {
          this.message = `已手動停止（已完成 ${steps} 個動作）。`;
          break;
        }
        await this.#execute(plan);
        this.#done.set(plan.unitId, plan.objectiveId ?? null);
        this.plan = null;
        steps++;
      }
      this.#clearPreview();
    } finally {
      this.#busy = false;
      this.#stopRequested = false;
      this.render();
    }
  }

  /**
   * One-click full AI turn: executes startOfTurn -> hero -> movement -> shooting -> charge
   * and stops cleanly at Combat (where alternating activations begin with the player).
   */
  async autoTurn() {
    if (this.#busy) return;
    const init = this.#context();
    if (!init || init.deploying) {
      return this.runPhase();
    }
    if (init.state.activeSide !== init.side) {
      ui.notifications.warn("目前不是電腦的回合！請確認「電腦陣營」與對戰追蹤面板的行動方一致。");
      return;
    }
    const autoOrder = new Set(["startOfTurn", "hero", "movement", "shooting", "charge"]);
    this.#busy = true;
    this.#stopRequested = false;
    let totalSteps = 0;
    try {
      for (let guard = 0; guard < 40 && !this.#stopRequested; guard++) {
        const ctx = this.#context();
        if (!ctx || ctx.deploying || ctx.state.activeSide !== ctx.side) break;
        if (!autoOrder.has(ctx.phase.id)) {
          this.message = ctx.phase.id === "combat"
            ? `已自動完成前段（共執行 ${totalSteps} 個動作）並進入近戰階段！請與玩家交替啟動近戰。`
            : `已自動完成本回合（共執行 ${totalSteps} 個動作）。`;
          break;
        }
        await this.#settle();
        const fresh = this.#computePlan();
        if (fresh.plan) {
          const plan = { ...fresh.plan, unitId: fresh.unitId };
          await this.#showStepPreview(plan);
          if (this.#stopRequested) {
            this.message = `已手動停止（已完成 ${totalSteps} 個動作）。`;
            break;
          }
          await this.#execute(plan);
          this.#done.set(plan.unitId, plan.objectiveId ?? null);
          totalSteps++;
        } else {
          this.plan = null;
          this.#clearPreview();
          this.message = `切換階段：${ctx.phase.short} 結束…`;
          this.render();
          if (this.stepDelayMs > 0) await this.#pause(Math.round(this.stepDelayMs * 0.5));
          if (this.#stopRequested) break;
          await BattleTrackerApp.nextPhase(ctx.tableId);
        }
      }
      this.plan = null;
      this.#clearPreview();
    } finally {
      this.#busy = false;
      this.#stopRequested = false;
      this.render();
    }
  }

  async skip() {
    if (!this.plan) return;
    this.#done.set(this.plan.unitId, this.plan.objectiveId ?? null);
    this.plan = null;
    return this.next();
  }

  /** Put the last executed unit/state back where it was. */
  async undo() {
    await this.#settle();
    const record = this.history.pop();
    if (!record) return;
    const scene = game.scenes.get(record.sceneId);
    if (scene) {
      const present = (record.members || []).filter((m) => scene.tokens.get(m.tokenId));
      const created = present.filter((m) => m.created).map((m) => m.tokenId);
      if (created.length) await scene.deleteEmbeddedDocuments("Token", created);
      const back = present.filter((m) => !m.created && m.from);
      if (back.length) {
        await scene.updateEmbeddedDocuments(
          "Token", back.map((m) => ({ _id: m.tokenId, ...m.from })), { aosBypassMoveLimit: true, animate: false }
        );
      }
      for (const m of present) {
        if (m.turnState) await scene.tokens.get(m.tokenId)?.actor?.update(m.turnState);
      }
    }
    if (record.prevSide) {
      const actor = game.actors.get(record.unitId);
      if (actor) await actor.update({ "system.side": record.prevSide });
    }
    if (record.prevReinforceState && record.actorId) {
      const actor = game.actors.get(record.actorId);
      if (actor) await actor.update(record.prevReinforceState);
    }
    if (record.prevTurnState && record.actorId) {
      const actor = game.actors.get(record.actorId);
      if (actor) await actor.update(record.prevTurnState);
    }
    if (record.itemId && record.actorId && typeof record.prevItemUsed === "boolean") {
      const item = game.actors.get(record.actorId)?.items.get(record.itemId);
      if (item) await item.update({ "system.used": record.prevItemUsed });
    }
    this.#done.delete(record.unitId);
    this.plan = null;
    this.#clearPreview();
    this.message = "已退回上一步。聊天紀錄與已擲骰結果保留。";
    return this.render();
  }

  async #advancePhase() {
    const ctx = this.#context();
    if (!ctx) return;
    await BattleTrackerApp.nextPhase(ctx.tableId);
    return this.next();
  }

  async #finishTurn() {
    const ctx = this.#context();
    if (!ctx) return;
    await BattleTrackerApp.endTurn(ctx.tableId);
    return this.next();
  }

  async #scoreNow() {
    const ctx = this.#context();
    if (!ctx) return;
    const res = await BattleTrackerApp.scoreObjectives(ctx.tableId);
    if (res) {
      this.message = `已結算計分：+${res.vpGained} VP（進攻 ${res.atkControlled} vs 防守 ${res.defControlled}）。`;
    }
    return this.render();
  }

  async #startRoundNow() {
    const ctx = this.#context();
    if (!ctx) return;
    await BattleTrackerApp.runStartOfRoundSequence(ctx.tableId);
    this.message = "已完成輪次開場擲骰與抽牌！可按「下一階段」繼續。";
    return this.render();
  }

  #clearPreview() {
    if (this.#preview && !this.#preview.destroyed) this.#preview.destroy({ children: true });
    this.#preview = null;
  }

  #drawPreview() {
    this.#clearPreview();
    const plan = this.plan;
    if (!plan?.route?.length) return;
    const colorMap = {
      deploy: 0x00e5ff,
      reinforce: 0x22c55e,
      move: 0x00e5ff,
      shoot: 0x38bdf8,
      charge: 0xf97316,
      fight: 0xef4444
    };
    const color = colorMap[plan.type] ?? 0x00e5ff;
    const g = new PIXI.Graphics();
    g.eventMode = "none";
    const [first, ...rest] = plan.route;
    const path = () => {
      g.moveTo(first.x, first.y);
      for (const p of rest) g.lineTo(p.x, p.y);
    };
    const isAttackOrCharge = plan.type === "shoot" || plan.type === "charge" || plan.type === "fight";
    const last = rest.at(-1);
    const prev = rest.length >= 2 ? rest.at(-2) : first;
    const drawArrowhead = () => {
      if (!isAttackOrCharge || !last) return;
      const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
      const len = 36;
      const wing = 0.45;
      const lx = last.x - len * Math.cos(ang - wing);
      const ly = last.y - len * Math.sin(ang - wing);
      const rx = last.x - len * Math.cos(ang + wing);
      const ry = last.y - len * Math.sin(ang + wing);
      g.moveTo(last.x, last.y);
      g.lineTo(lx, ly);
      g.lineTo(rx, ry);
      g.closePath();
    };
    if (typeof g.lineStyle === "function" && typeof g.beginFill === "function") {
      if (rest.length) {
        g.lineStyle(isAttackOrCharge ? 10 : 8, color, 0.95);
        path();
      }
      if (isAttackOrCharge) {
        g.beginFill(color, 0.35);
        g.lineStyle(6, color, 0.95);
        g.drawCircle(first.x, first.y, Math.max(24, plan.radius * 0.7));
        g.endFill();
        g.beginFill(color, 0.95);
        drawArrowhead();
        g.endFill();
      }
      for (const end of plan.ends ?? []) {
        g.lineStyle(isAttackOrCharge ? 6 : 4, color, 0.95);
        g.beginFill(color, isAttackOrCharge ? 0.3 : 0.25);
        g.drawCircle(end.x, end.y, plan.radius);
        g.endFill();
      }
    } else {
      if (rest.length) {
        path();
        g.stroke({ width: isAttackOrCharge ? 10 : 8, color, alpha: 0.95 });
      }
      if (isAttackOrCharge) {
        g.circle(first.x, first.y, Math.max(24, plan.radius * 0.7));
        g.fill({ color, alpha: 0.35 });
        g.stroke({ width: 6, color, alpha: 0.95 });
        drawArrowhead();
        g.fill({ color, alpha: 0.95 });
      }
      for (const end of plan.ends ?? []) {
        g.circle(end.x, end.y, plan.radius);
        g.fill({ color, alpha: isAttackOrCharge ? 0.3 : 0.25 });
        g.stroke({ width: isAttackOrCharge ? 6 : 4, color, alpha: 0.95 });
      }
    }
    this.#preview = canvas.interface.addChild(g);
  }

  /** Abilities and tactic cards that may apply now. Shown only; the GM decides. */
  #hints() {
    const ctx = this.#context();
    if (!ctx?.units.length) return [];
    const timing = ctx.deploying ? "deployment" : ctx.phase.id;
    const out = [];
    const force = DataPackManager.registeredForces.get(ctx.units[0].system.forceKey);
    for (const rule of [...(force?.battleTraits ?? []), ...(force?.regimentOptions ?? []), ...(force?.enhancementOptions ?? [])]) {
      if (rule.timing === timing) out.push({ name: rule.name, text: strip(rule.effect) });
    }
    for (const actor of ctx.units) {
      for (const item of actor.items) {
        if (item.type === "ability" && item.system.timing === timing) {
          out.push({ name: `${this.#label(actor, ctx.units)}：${item.name}`, text: strip(item.system.effect) });
        }
      }
    }
    const deck = DataPackManager.getActiveTacticDeck(ctx.state.battlepackId);
    for (const id of ctx.state.sides[ctx.side].hand ?? []) {
      const card = deck.find((c) => c.id === id);
      if (card) out.push({ name: `手牌：${card.name ?? card.title ?? id}`, text: "" });
    }
    return out;
  }

  /** @override */
  async _renderHTML() {
    const options = OpponentApp.forceFolders()
      .map((f) => `<option value="${f.id}" ${f.id === this.folderId ? "selected" : ""}>${esc(f.name)}</option>`)
      .join("");
    const ctx = this.#context();
    const resolvedLabel = ctx?.side === "attacker" ? "進攻方（右／右下）" : "防守方（左／左上）";
    const sideOptions = [
      ["auto", `自動（玩家對面 → ${resolvedLabel}）`],
      ["defender", "防守方 Defender（左側／左上）"],
      ["attacker", "進攻方 Attacker（右側／右下）"]
    ]
      .map(([v, lbl]) => `<option value="${v}" ${v === this.sideOverride ? "selected" : ""}>${lbl}</option>`)
      .join("");
    const activeProfile = resolveFactionAIProfile(ctx?.units || [], this.profileOverride);
    const profileOptions = [
      `<option value="auto" ${this.profileOverride === "auto" ? "selected" : ""}>自動偵測（目前：${esc(activeProfile.name)}）</option>`,
      ...listFactionAIProfiles().map(
        (p) => `<option value="${esc(p.id)}" ${this.profileOverride === p.id ? "selected" : ""}>${esc(p.name)}</option>`
      )
    ].join("");
    const profileTip = activeProfile.reminderText?.(ctx) || "";
    const activeSideZh = ctx?.state?.activeSide === "attacker" ? "進攻方" : "防守方";
    const aiSideZh = ctx?.side === "attacker" ? "進攻方" : "防守方";
    const isAiTurn = ctx && ctx.state.activeSide === ctx.side;
    const phaseBanner = ctx
      ? `<div style="font-size:12px;opacity:.92;margin-bottom:6px;line-height:1.4;">
           第 <strong>${ctx.state.round}</strong> 輪 · 回合 ${ctx.state.turnInRound} ·
           <strong>${ctx.deploying ? "部署階段" : esc(ctx.phase.short)}</strong>
           ${isAiTurn
             ? `<span style="color:#4ade80;font-weight:700;">（電腦回合）</span>`
             : `<span style="opacity:.75;">（玩家回合）</span>`}
           <div style="font-size:11px;opacity:.72;">行動方：${activeSideZh} ｜ 電腦：${aiSideZh} ｜ 桌次：${esc(ctx.tableId)}</div>
         </div>`
      : "";
    const plan = this.plan;
    const verb = {
      deploy: "部署",
      reinforce: "增援",
      ability: "發動技能",
      move: "移動",
      hold: "不移動",
      shoot: "射擊",
      charge: "衝鋒",
      fight: "近戰"
    }[plan?.type];
    const button = (action, label, disabled = false) =>
      `<button type="button" data-action="${action}" ${disabled ? "disabled" : ""}>${label}</button>`;
    const hints = this.#hints()
      .map((h) => `<li><strong>${esc(h.name)}</strong>${h.text ? `：${esc(h.text)}` : ""}</li>`)
      .join("");
    const canRunPhase = !this.#busy && ctx && (ctx.deploying || (isAiTurn && ["hero", "movement", "shooting", "charge"].includes(ctx.phase.id)));
    const canAutoTurn = !this.#busy && ctx && !ctx.deploying && isAiTurn && ["startOfTurn", "hero", "movement", "shooting", "charge"].includes(ctx.phase.id);
    const speedOptions = [
      [2000, "慢速（2.0s / 步，攻擊 2.9s）"],
      [1200, "標準（1.2s / 步，攻擊 1.7s）"],
      [450, "快速（0.45s / 步，攻擊 0.65s）"]
    ]
      .map(([v, lbl]) => `<option value="${v}" ${Number(this.stepDelayMs) === v ? "selected" : ""}>${lbl}</option>`)
      .join("");
    const quickBar = ctx && !ctx.deploying
      ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(128,128,128,.35);">
           ${ctx.phase.id === "startOfTurn" && ctx.state.turnInRound === 1 ? button("startRound", "輪次開場擲骰／抽牌", this.#busy) : ""}
           ${ctx.phase.id === "endOfTurn" ? button("score", "結算計分", this.#busy) : ""}
           ${button("nextPhase", "下一階段", this.#busy)}
           ${button("endTurn", "結束回合", this.#busy)}
         </div>`
      : "";
    return `
      ${phaseBanner}
      <div class="form-group"><label>電腦的軍團</label><select name="folder"><option value="">— 請選擇 —</option>${options}</select></div>
      <div class="form-group"><label>電腦陣營</label><select name="aiSide">${sideOptions}</select></div>
      <div class="form-group"><label>戰術 AI</label><select name="aiProfile">${profileOptions}</select></div>
      <div class="form-group"><label>演出速度</label><select name="aiSpeed">${speedOptions}</select></div>
      ${profileTip ? `<p style="font-size:12px;margin:4px 0 8px;padding:6px 8px;border-left:3px solid #f59e0b;background:rgba(245,158,11,.12);">${esc(profileTip)}</p>` : ""}
      ${plan
        ? `<div style="${this.#busy ? "padding:6px 8px;border-left:3px solid #38bdf8;background:rgba(56,189,248,.14);margin-bottom:6px;" : ""}">
             <p style="margin:0 0 4px;"><strong>${this.#busy ? "▶ 正在執行：" : ""}${esc(plan.name)}</strong>：${verb}</p>
             <p data-reason style="margin:0;">${esc(plan.reason)}</p>
           </div>`
        : `<p data-message>${esc(this.message)}</p>`}
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${this.#busy
          ? button("stopAuto", "■ 停止")
          : `${plan ? button("confirm", plan.type === "hold" ? "確認不動" : "確認執行") + button("skip", "跳過") : button("next", "下一步")}
             ${canRunPhase ? button("runPhase", "一鍵執行本階段", !ctx.units.length) : ""}
             ${canAutoTurn ? button("autoTurn", "▶ 自動執行電腦回合", !ctx.units.length) : ""}
             ${button("undo", "退回上一步", !this.history.length)}`}
      </div>
      ${quickBar}
      ${hints ? `<details style="margin-top:8px;max-height:220px;overflow:auto;"><summary>這個時機可能用得上（由你決定）</summary><ul>${hints}</ul></details>` : ""}`;
  }

  /** @override */
  _replaceHTML(result, content) {
    content.innerHTML = result;
    content.querySelector("select[name=folder]").addEventListener("change", (ev) => {
      this.folderId = ev.target.value;
      this.plan = null;
      this.history = [];
      this.#done.clear();
      this.#turnKey = "";
      this.#clearPreview();
      this.next();
    });
    content.querySelector("select[name=aiSide]").addEventListener("change", (ev) => {
      this.sideOverride = ev.target.value || "auto";
      this.plan = null;
      this.#done.clear();
      this.#turnKey = "";
      this.#clearPreview();
      this.next();
    });
    content.querySelector("select[name=aiProfile]").addEventListener("change", (ev) => {
      this.profileOverride = ev.target.value || "auto";
      this.plan = null;
      this.#done.clear();
      this.#turnKey = "";
      this.#clearPreview();
      this.next();
    });
    content.querySelector("select[name=aiSpeed]").addEventListener("change", (ev) => {
      this.stepDelayMs = Number(ev.target.value) || 1200;
    });
  }

  /** @override */
  _onClose(options) {
    this.#stopRequested = true;
    super._onClose(options);
    this.plan = null;
    this.#clearPreview();
  }

  static #onNext() {
    return this.next();
  }
  static #onConfirm() {
    return this.confirm();
  }
  static #onRunPhase() {
    return this.runPhase();
  }
  static #onAutoTurn() {
    return this.autoTurn();
  }
  static #onStopAuto() {
    this.#stopRequested = true;
    this.message = "正在停止…";
    return this.render();
  }
  static #onSkip() {
    return this.skip();
  }
  static #onUndo() {
    return this.undo();
  }
  static #onNextPhase() {
    return this.#advancePhase();
  }
  static #onEndTurn() {
    return this.#finishTurn();
  }
  static #onScore() {
    return this.#scoreNow();
  }
  static #onStartRound() {
    return this.#startRoundNow();
  }
}
