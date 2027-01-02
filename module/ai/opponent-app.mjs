/**
 * GM window for the computer opponent: shows the next step and its reason,
 * executes it only when the GM confirms, and can put a token back.
 */
import { SYSTEM_ID, TURN_PHASES } from "../constants.mjs";
import { TableManager } from "../apps/table-manager.mjs";
import { BattleTrackerApp } from "../apps/battle-tracker.mjs";
import { DataPackManager } from "../apps/datapack-manager.mjs";
import { TokenMoveLimiter } from "../canvas/move-limiter.mjs";
import { validateTokenPlacement } from "../canvas/deployment-validator.mjs";
import { planDeployment, planMove, squadTokens, aliveModels } from "./planner.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
const strip = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").trim();

export class OpponentApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "aos-opponent",
    window: { title: "電腦對手", icon: "fa-solid fa-robot", resizable: true },
    position: { width: 380, height: "auto", left: 120, top: 120 },
    actions: {
      next: OpponentApp.#onNext,
      confirm: OpponentApp.#onConfirm,
      skip: OpponentApp.#onSkip,
      undo: OpponentApp.#onUndo
    }
  };

  static #instance = null;

  static open() {
    if (!game.user.isGM) return ui.notifications.warn("電腦對手只能由 GM 操作。");
    OpponentApp.#instance ??= new OpponentApp();
    OpponentApp.#instance.render({ force: true });
    return OpponentApp.#instance;
  }

  folderId = "";
  sideOverride = "auto";
  plan = null;
  message = "選擇電腦要指揮的軍團，再按「下一步」。";
  history = [];
  /** Units handled this turn (or this deployment), and the objectives they took */
  #done = new Map();
  #turnKey = "";
  #preview = null;
  #busy = false;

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
    const tableId = TableManager.getTableIdForScene(scene.id);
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

  /** The next unit that needs a decision, as a plan; or a message saying why there is none. */
  #computePlan() {
    const ctx = this.#context();
    if (!ctx) return { message: "請先開啟戰場場景。" };
    if (!ctx.units.length) return { message: "請先選擇有單位的軍團資料夾。" };
    const { scene, state, phase, units, side } = ctx;

    const moving = phase.id === "movement" && state.activeSide === side;
    const key = moving ? `${scene.id}:${state.round}:${state.turnInRound}` : `${scene.id}:deploy:${side}`;
    if (key !== this.#turnKey) {
      this.#turnKey = key;
      this.#done.clear();
    }
    const claimed = () => new Set([...this.#done.values()].filter(Boolean));

    if (ctx.deploying) {
      for (const actor of units) {
        if (this.#done.has(actor.id) || actor.system.isReinforcements) continue;
        const docs = squadTokens(scene, actor.id);
        if (!aliveModels(actor, docs) || this.#isDeployed(ctx, actor, docs)) continue;
        const plan = planDeployment(scene, actor, docs, this.#label(actor, units), state.deployment, claimed(), side);
        return { plan, unitId: actor.id };
      }
      return { message: "部署完畢。增援單位（若有）請你自行處理。進入移動階段後再按「下一步」。" };
    }

    if (!moving) {
      return {
        message:
          state.activeSide !== side
            ? "現在是對手的回合。輪到電腦的移動階段再按「下一步」。"
            : `現在是「${phase.short}」。第一版只處理部署與移動，這個階段請你代為操作。`
      };
    }

    for (const actor of units) {
      if (this.#done.has(actor.id)) continue;
      const docs = squadTokens(scene, actor.id);
      if (!docs.length || docs.some((d) => d.actor.system.turnState?.moved)) continue;
      return { plan: planMove(scene, docs, this.#label(actor, units), claimed()), unitId: actor.id };
    }
    return { message: "本回合能移動的單位都處理完了。" };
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
        fresh.plan && fresh.unitId === shown.unitId && fresh.plan.type === shown.type &&
        JSON.stringify(fresh.plan.members) === JSON.stringify(shown.members);
      if (!same) {
        await this.next();
        ui.notifications.warn("場面有變動，已重新規劃。請再看一次後確認。");
        return;
      }
      await this.#execute(shown);
      this.#done.set(shown.unitId, shown.objectiveId);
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
    } else if (plan.type === "move") {
      const tokens = plan.members.map((m) => scene.tokens.get(m.tokenId));
      record.members = plan.members.map((m, i) => {
        const t = tokens[i].actor.system.turnState ?? {};
        return {
          tokenId: m.tokenId,
          from: m.from,
          turnState: {
            "system.turnState.moved": Boolean(t.moved),
            "system.turnState.moveCapMode": t.moveCapMode ?? "",
            "system.turnState.moveCapOverride": t.moveCapOverride ?? 0
          }
        };
      });
      // A run or charge already granted to this unit keeps its own allowance
      if (!tokens.some((t) => t.actor.system.turnState?.moveCapOverride)) await tokens[0].actor.performNormalMove();
      await Promise.all(
        plan.members.map((m, i) => tokens[i].move(m.waypoints, { ...bypass, autoRotate: false, showRuler: false }))
      );
      await this.#settle();
      for (const token of tokens) await token.actor.update({ "system.turnState.moved": true });
    }
    this.history.push(record);
  }

  async skip() {
    if (!this.plan) return;
    this.#done.set(this.plan.unitId, this.plan.objectiveId ?? null);
    this.plan = null;
    return this.next();
  }

  /** Put the last executed unit back where it was. */
  async undo() {
    await this.#settle();
    const record = this.history.pop();
    if (!record) return;
    const scene = game.scenes.get(record.sceneId);
    if (scene) {
      const present = record.members.filter((m) => scene.tokens.get(m.tokenId));
      const created = present.filter((m) => m.created).map((m) => m.tokenId);
      if (created.length) await scene.deleteEmbeddedDocuments("Token", created);
      const back = present.filter((m) => !m.created && m.from);
      if (back.length) {
        await scene.updateEmbeddedDocuments(
          "Token", back.map((m) => ({ _id: m.tokenId, ...m.from })), { aosBypassMoveLimit: true, animate: false }
        );
      }
      for (const m of present) if (m.turnState) await scene.tokens.get(m.tokenId).actor.update(m.turnState);
    }
    if (record.prevSide) {
      const actor = game.actors.get(record.unitId);
      if (actor) await actor.update({ "system.side": record.prevSide });
    }
    this.#done.delete(record.unitId);
    this.plan = null;
    this.#clearPreview();
    this.message = "已退回上一步。聊天紀錄保留。";
    return this.render();
  }

  #clearPreview() {
    if (this.#preview && !this.#preview.destroyed) this.#preview.destroy({ children: true });
    this.#preview = null;
  }

  #drawPreview() {
    this.#clearPreview();
    const plan = this.plan;
    if (!plan?.route) return;
    const g = new PIXI.Graphics();
    g.eventMode = "none";
    const [first, ...rest] = plan.route;
    const path = () => {
      g.moveTo(first.x, first.y);
      for (const p of rest) g.lineTo(p.x, p.y);
    };
    if (typeof g.lineStyle === "function" && typeof g.beginFill === "function") {
      g.lineStyle(8, 0x00e5ff, 0.9);
      path();
      for (const end of plan.ends) {
        g.beginFill(0x00e5ff, 0.25);
        g.drawCircle(end.x, end.y, plan.radius);
        g.endFill();
      }
    } else {
      path();
      g.stroke({ width: 8, color: 0x00e5ff, alpha: 0.9 });
      for (const end of plan.ends) {
        g.circle(end.x, end.y, plan.radius);
        g.fill({ color: 0x00e5ff, alpha: 0.25 });
        g.stroke({ width: 4, color: 0x00e5ff, alpha: 0.9 });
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
    const plan = this.plan;
    const verb = { deploy: "部署", move: "移動", hold: "不移動" }[plan?.type];
    const button = (action, label, disabled = false) =>
      `<button type="button" data-action="${action}" ${disabled ? "disabled" : ""}>${label}</button>`;
    const hints = this.#hints()
      .map((h) => `<li><strong>${esc(h.name)}</strong>${h.text ? `：${esc(h.text)}` : ""}</li>`)
      .join("");
    return `
      <div class="form-group"><label>電腦的軍團</label><select name="folder"><option value="">— 請選擇 —</option>${options}</select></div>
      <div class="form-group"><label>電腦陣營</label><select name="aiSide">${sideOptions}</select></div>
      ${plan ? `<p><strong>${esc(plan.name)}</strong>：${verb}</p><p data-reason>${esc(plan.reason)}</p>` : `<p data-message>${esc(this.message)}</p>`}
      <div style="display:flex;gap:6px;">
        ${plan ? button("confirm", plan.type === "hold" ? "確認不動" : "確認執行") + button("skip", "跳過") : button("next", "下一步")}
        ${button("undo", "退回上一步", !this.history.length)}
      </div>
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
      this.message = "按「下一步」讓電腦規劃。";
      this.render();
    });
    content.querySelector("select[name=aiSide]").addEventListener("change", (ev) => {
      this.sideOverride = ev.target.value || "auto";
      this.plan = null;
      this.#done.clear();
      this.#turnKey = "";
      this.#clearPreview();
      this.message = "已切換電腦陣營，按「下一步」重新規劃。";
      this.render();
    });
  }

  /** @override */
  _onClose(options) {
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
  static #onSkip() {
    return this.skip();
  }
  static #onUndo() {
    return this.undo();
  }
}
