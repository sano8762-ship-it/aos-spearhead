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
import { planDeployment, planMove, isUnitToken } from "./planner.mjs";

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

  #context() {
    const scene = canvas.scene;
    if (!canvas.ready || !scene) return null;
    const tableId = TableManager.getTableIdForScene(scene.id);
    const state = BattleTrackerApp.getState(tableId);
    const phase = TURN_PHASES[state.phaseIndex ?? 0];
    const units = this.#units();
    const side = units[0]?.system.side === "defender" ? "defender" : "attacker";
    const deploying = TokenMoveLimiter.isDeploymentPhase(scene);
    return { scene, tableId, state, phase, units, side, deploying };
  }

  #tokenOf(scene, actor) {
    return scene.tokens.find((t) => t.actorId === actor.id) ?? null;
  }

  #isDeployed(ctx, actor, token) {
    if (!token) return false;
    return validateTokenPlacement({
      tokenDoc: token, destX: token.x, destY: token.y, ruleId: "deploy_phase",
      deploymentMode: ctx.state.deployment, otherDocs: Array.from(ctx.scene.tokens)
    }).ok;
  }

  /** The next unit that needs a decision, as a plan; or a message saying why there is none. */
  #computePlan() {
    const ctx = this.#context();
    if (!ctx) return { message: "請先開啟戰場場景。" };
    if (!ctx.units.length) return { message: "請先選擇有單位的軍團資料夾。" };
    const { scene, state, phase, units, side } = ctx;

    const moving = phase.id === "movement" && state.activeSide === side;
    const key = moving ? `${scene.id}:${state.round}:${state.turnInRound}` : `${scene.id}:deploy`;
    if (key !== this.#turnKey) {
      this.#turnKey = key;
      this.#done.clear();
    }
    const claimed = () => new Set([...this.#done.values()].filter(Boolean));

    if (ctx.deploying) {
      for (const actor of units) {
        if (this.#done.has(actor.id) || actor.system.isReinforcements) continue;
        const token = this.#tokenOf(scene, actor);
        if (this.#isDeployed(ctx, actor, token)) continue;
        return { plan: planDeployment(scene, actor, token, state.deployment, claimed()), unitId: actor.id };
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
      const token = this.#tokenOf(scene, actor);
      if (!token || !isUnitToken(token) || token.actor.system.turnState?.moved) continue;
      return { plan: planMove(scene, token, claimed()), unitId: actor.id };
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
        JSON.stringify(fresh.plan.waypoints ?? fresh.plan.position) === JSON.stringify(shown.waypoints ?? shown.position);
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
    const record = { type: plan.type, unitId: plan.unitId, sceneId: scene.id, tokenId: plan.tokenId, from: plan.from };

    if (plan.type === "deploy") {
      if (plan.tokenId) {
        await scene.updateEmbeddedDocuments("Token", [{ _id: plan.tokenId, ...plan.position }], { ...bypass, animate: false });
      } else {
        const proto = await game.actors.get(plan.actorId).getTokenDocument(plan.position, { parent: scene });
        const [created] = await scene.createEmbeddedDocuments("Token", [proto.toObject()]);
        record.tokenId = created.id;
        record.created = true;
      }
    } else if (plan.type === "move") {
      const token = scene.tokens.get(plan.tokenId);
      const t = token.actor.system.turnState ?? {};
      record.turnState = {
        "system.turnState.moved": Boolean(t.moved),
        "system.turnState.moveCapMode": t.moveCapMode ?? "",
        "system.turnState.moveCapOverride": t.moveCapOverride ?? 0
      };
      // A run or charge already granted to this unit keeps its own allowance
      if (!t.moveCapOverride) await token.actor.performNormalMove();
      await token.move(plan.waypoints, { ...bypass, autoRotate: false, showRuler: false });
      await this.#settle();
      await token.actor.update({ "system.turnState.moved": true });
    }
    this.history.push(record);
  }

  async skip() {
    if (!this.plan) return;
    this.#done.set(this.plan.unitId, this.plan.objectiveId ?? null);
    this.plan = null;
    return this.next();
  }

  /** Put the last executed token back where it was. */
  async undo() {
    await this.#settle();
    const record = this.history.pop();
    if (!record) return;
    const scene = game.scenes.get(record.sceneId);
    const token = scene?.tokens.get(record.tokenId);
    if (token) {
      if (record.created) await scene.deleteEmbeddedDocuments("Token", [token.id]);
      else if (record.from) {
        await scene.updateEmbeddedDocuments("Token", [{ _id: token.id, ...record.from }], { aosBypassMoveLimit: true, animate: false });
      }
      if (record.turnState) await token.actor.update(record.turnState);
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
    const end = plan.route.at(-1);
    const path = () => {
      g.moveTo(first.x, first.y);
      for (const p of rest) g.lineTo(p.x, p.y);
    };
    if (typeof g.lineStyle === "function" && typeof g.beginFill === "function") {
      g.lineStyle(8, 0x00e5ff, 0.9);
      path();
      g.beginFill(0x00e5ff, 0.25);
      g.drawCircle(end.x, end.y, plan.radius);
      g.endFill();
    } else {
      path();
      g.stroke({ width: 8, color: 0x00e5ff, alpha: 0.9 });
      g.circle(end.x, end.y, plan.radius);
      g.fill({ color: 0x00e5ff, alpha: 0.25 });
      g.stroke({ width: 8, color: 0x00e5ff, alpha: 0.9 });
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
          out.push({ name: `${actor.name}：${item.name}`, text: strip(item.system.effect) });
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
    const plan = this.plan;
    const verb = { deploy: "部署", move: "移動", hold: "不移動" }[plan?.type];
    const button = (action, label, disabled = false) =>
      `<button type="button" data-action="${action}" ${disabled ? "disabled" : ""}>${label}</button>`;
    const hints = this.#hints()
      .map((h) => `<li><strong>${esc(h.name)}</strong>${h.text ? `：${esc(h.text)}` : ""}</li>`)
      .join("");
    return `
      <div class="form-group"><label>電腦的軍團</label><select name="folder"><option value="">— 請選擇 —</option>${options}</select></div>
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
