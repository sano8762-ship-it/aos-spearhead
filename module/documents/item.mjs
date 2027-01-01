import { formatKeywordZh } from "../constants.mjs";
import { getKeywordDescription, highlightKeywordsInHtml } from "../utils/keyword-tooltips.mjs";
import {
  applyStatusMarker,
  detectStatusMarkersFromAbility,
  detectTokensFromAbility
} from "../utils/status-markers.mjs";
import { AttackFlow } from "../dice/attack-flow.mjs";

/**
 * Custom Item Document class for Spearhead Skirmish Wargame System (FVTT v14).
 */
export class AosItem extends foundry.documents.Item {
  /**
   * Trigger weapon attack dialog & dice automation.
   */
  async rollAttack(options = {}) {
    if (this.type !== "weapon") return;
    if (!this.actor) {
      ui.notifications.warn("此武器尚未裝備於任何戰爭卷軸單位上！");
      return;
    }
    return AttackFlow.promptAndRoll(this.actor, this, options);
  }

  /**
   * Trigger or post an Ability / Regiment Ability / Enhancement to Chat,
   * optionally rolling a casting/chanting/activation formula (e.g. 2d6 vs 7+).
   */
  async useAbility() {
    if (this.type !== "ability") return;

    if (this.system.oncePer !== "none" && this.system.used) {
      ui.notifications.warn(`【${this.name}】受限於「${this.system.oncePerLabel}」，目前已標記為已使用！`);
    }

    let rollSection = "";
    const rolls = [];
    const formula = this.system.rollFormula?.trim();
    if (formula) {
      const roll = await new foundry.dice.Roll(formula, this.actor?.getRollData() ?? {}).evaluate();
      rolls.push(roll);
      const target = Number(this.system.targetRoll) || 0;
      let statusBadge = "";
      if (target > 0) {
        const success = roll.total >= target;
        statusBadge = success
          ? `<span class="aos-badge green">成功 Success (${target}+)</span>`
          : `<span class="aos-badge red">失敗 Failed (需 ${target}+)</span>`;
      }
      rollSection = `
        <div class="aos-ability-roll">
          <span>檢定擲骰 (${formula})：<strong>${roll.total}</strong></span>
          ${statusBadge}
        </div>
      `;
    }

    if (this.system.oncePer !== "none" && !this.system.used) {
      await this.update({ "system.used": true });
    }

    const keywordsHTML = this.system.keywords?.length
      ? `<div class="aos-card-keywords">${this.system.keywords
          .map((k) => {
            const tip = getKeywordDescription(k);
            const tipAttr = tip
              ? ` data-kw-tip="${String(tip).replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}"`
              : "";
            return `<span${tipAttr}>${formatKeywordZh(k)}</span>`;
          })
          .join("")}</div>`
      : "";

    const detectedMarkers = detectStatusMarkersFromAbility(this);
    const detectedTokens = detectTokensFromAbility(this);
    const targetedActors = [...new Set(Array.from(game.user?.targets ?? []).map((t) => t.actor).filter(Boolean))];
    const appliedLines = [];
    if (detectedMarkers.length && targetedActors.length) {
      for (const m of detectedMarkers) {
        for (const tActor of targetedActors) {
          if (!tActor.isOwner) continue;
          const res = await applyStatusMarker(tActor, m.id, { sourceName: this.name, countDelta: 1 });
          if (res) appliedLines.push(`${tActor.name} ← 【${res.name}】`);
        }
      }
    }

    const appliedHtml = appliedLines.length
      ? `<div class="aos-marker-applied"><i class="fa-solid fa-check-circle"></i> 已附加狀態：${appliedLines.join("、")}</div>`
      : "";

    const escAttr = (v) => String(v || "").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const tokenButtonsHtml = detectedTokens
      .map(
        (t) => `
          <div class="aos-marker-row">
            <button type="button" class="aos-marker-btn spawn" data-aos-spawn-token="${t.id}" data-owner-actor-id="${this.actor?.id || ""}">
              <i class="fa-solid fa-location-dot"></i> 放置指示物單位卡：${t.name.replace(/^【指示物】\s*/, "")}
            </button>
          </div>`
      )
      .join("");

    const markerButtonsHtml =
      detectedMarkers.length || detectedTokens.length
        ? `<div class="aos-marker-actions">${tokenButtonsHtml}${detectedMarkers
            .map(
              (m) => `
          <div class="aos-marker-row">
            <button type="button" class="aos-marker-btn apply" data-aos-apply-marker="${m.id}" data-source-name="${escAttr(this.name)}">
              <i class="fa-solid fa-tag"></i> 上狀態：${m.name}
            </button>
            <button type="button" class="aos-marker-btn remove" data-aos-remove-marker="${m.id}">
              <i class="fa-solid fa-eraser"></i> 移除
            </button>
          </div>`
            )
            .join("")}</div>`
        : "";

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      rolls,
      content: `
        <div class="aos-chat-card aos-ability-card">
          <header class="aos-card-header" style="background:${this.system.colorHex};">
            <span class="phase-tag">${this.system.timingDetail || this.system.timingLabel} · ${this.system.categoryLabel}</span>
            <h4>${this.name}</h4>
          </header>
          <div class="aos-card-body">
            ${this.system.oncePerLabel ? `<p class="aos-once-tag">${this.system.oncePerLabel}</p>` : ""}
            ${rollSection}
            ${this.system.declare ? `<div class="aos-ability-block"><strong>宣告 Declare：</strong>${highlightKeywordsInHtml(this.system.declare)}</div>` : ""}
            <div class="aos-ability-block"><strong>效果 Effect：</strong>${highlightKeywordsInHtml(this.system.effect || "—")}</div>
            ${appliedHtml}
            ${markerButtonsHtml}
            ${keywordsHTML}
          </div>
        </div>
      `
    });
  }

  /**
   * Post a Tactic Card (either as Battle Tactic or Command) or Twist Card to Chat.
   */
  async postCardToChat(mode = "tactic") {
    if (this.type === "tacticCard") {
      const isCommand = mode === "command";
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        content: `
          <div class="aos-chat-card aos-tactic-chat-card">
            <header class="aos-card-header ${isCommand ? "phase-orange" : "phase-purple"}">
              <span class="phase-tag">${isCommand ? `戰術卡指揮技能 Command · ${this.system.commandTiming}` : `先鋒軍戰術達成 Battle Tactic (+${this.system.vpValue} VP)`}</span>
              <h4>#${this.system.cardNumber} — ${isCommand ? this.system.commandTitle : this.system.tacticTitle}</h4>
            </header>
            <div class="aos-card-body">
              ${isCommand ? this.system.commandText : this.system.tacticText}
            </div>
          </div>
        `
      });
    } else if (this.type === "twistCard") {
      const realmLabel = this.system.realm === "ghyran" ? "翡翠戰場 B (Verdant)" : "熔岩戰場 A (Volcanic)";
      await ChatMessage.create({
        content: `
          <div class="aos-chat-card aos-twist-chat-card">
            <header class="aos-card-header ${this.system.realm === "ghyran" ? "phase-green" : "phase-orange"}">
              <span class="phase-tag">界域轉折卡 Twist Card · ${realmLabel}</span>
              <h4>${this.name}</h4>
            </header>
            <div class="aos-card-body">
              ${this.system.effect}
              ${this.system.underdogBonus ? `<p class="aos-underdog-box"><strong>劣勢方加成 Underdog：</strong>${this.system.underdogBonus}</p>` : ""}
            </div>
          </div>
        `
      });
    }
  }
}
