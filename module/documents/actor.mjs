import { BASE_PRESETS, MM_PER_INCH, SYSTEM_ID } from "../constants.mjs";
import { DEPLOYMENT_RULES, detectSpecialRulesForActor } from "../canvas/deployment-validator.mjs";

/**
 * Custom Actor Document class for Spearhead Skirmish Wargame System (FVTT v14).
 */
export class AosActor extends foundry.documents.Actor {
  /** @override */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;

    const prototypeToken = {};

    if (this.type === "unit") {
      const presetKey = data.system?.base?.preset ?? "32mm";
      const preset = BASE_PRESETS[presetKey] ?? BASE_PRESETS["32mm"];
      const widthMm = data.system?.base?.widthMm ?? preset.widthMm;
      const heightMm = data.system?.base?.heightMm ?? preset.heightMm;
      const wIn = Number((widthMm / MM_PER_INCH).toFixed(3));
      const hIn = Number((heightMm / MM_PER_INCH).toFixed(3));

      Object.assign(prototypeToken, {
        width: wIn,
        height: hIn,
        actorLink: false,
        lockRotation: false,
        displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
        displayBars: CONST.TOKEN_DISPLAY_MODES.OWNER_HOVER,
        bar1: { attribute: "health" },
        bar2: { attribute: "models" },
        disposition: data.system?.side === "defender"
          ? CONST.TOKEN_DISPOSITIONS.HOSTILE
          : CONST.TOKEN_DISPOSITIONS.FRIENDLY
      });
    } else if (this.type === "objective") {
      const baseMm = data.system?.baseMm ?? 40;
      const sizeIn = Number((baseMm / MM_PER_INCH).toFixed(3));
      const objTex = `systems/${SYSTEM_ID}/assets/icons/objective-marker.webp`;
      const curTokSrc = data.prototypeToken?.texture?.src;
      Object.assign(prototypeToken, {
        width: sizeIn,
        height: sizeIn,
        actorLink: false,
        lockRotation: true,
        texture: {
          src: !curTokSrc || curTokSrc === "icons/svg/mystery-man.svg" ? objTex : curTokSrc
        },
        displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS,
        displayBars: CONST.TOKEN_DISPLAY_MODES.NONE,
        disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL
      });
      if (!data.img || data.img === "icons/svg/mystery-man.svg") {
        this.updateSource({ img: objTex });
      }
    } else if (this.type === "terrain") {
      const sizeCat = data.system?.sizeCategory ?? "large";
      const terrainTex =
        sizeCat === "small"
          ? `systems/${SYSTEM_ID}/assets/terrain/terrain-small.webp`
          : `systems/${SYSTEM_ID}/assets/terrain/terrain-large.webp`;
      const curTokSrc = data.prototypeToken?.texture?.src;
      Object.assign(prototypeToken, {
        width: data.system?.widthInches ?? 6,
        height: data.system?.heightInches ?? 3.5,
        actorLink: false,
        lockRotation: false,
        texture: {
          src: !curTokSrc || curTokSrc === "icons/svg/mystery-man.svg" ? terrainTex : curTokSrc
        },
        displayName: CONST.TOKEN_DISPLAY_MODES.HOVER,
        displayBars: CONST.TOKEN_DISPLAY_MODES.NONE,
        disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL
      });
      if (!data.img || data.img === "icons/svg/mystery-man.svg") {
        this.updateSource({ img: terrainTex });
      }
    }

    this.updateSource({ prototypeToken });
  }

  /** @override */
  getRollData() {
    return {
      ...this.system,
      name: this.name,
      type: this.type,
      flags: this.flags
    };
  }

  /**
   * Synchronize prototypeToken and active canvas tokens to match physical base dimensions in inches.
   */
  async syncTokenDimensions({ updatePlaced = true, notify = true } = {}) {
    let width = 1;
    let height = 1;

    if (this.type === "unit") {
      width = Number((this.system.base.widthMm / MM_PER_INCH).toFixed(3));
      height = Number((this.system.base.heightMm / MM_PER_INCH).toFixed(3));
    } else if (this.type === "objective") {
      const d = Number((this.system.baseMm / MM_PER_INCH).toFixed(3));
      width = d;
      height = d;
    } else if (this.type === "terrain") {
      width = Number(this.system.widthInches) || 4;
      height = Number(this.system.heightInches) || 3;
    }

    await this.update({
      "prototypeToken.width": width,
      "prototypeToken.height": height
    });

    let updatedCount = 0;
    if (updatePlaced && canvas?.ready && canvas.scene) {
      const matchingTokens = canvas.scene.tokens.filter((t) => t.actorId === this.id);
      if (matchingTokens.length > 0) {
        const updates = matchingTokens.map((t) => ({
          _id: t.id,
          width,
          height
        }));
        await canvas.scene.updateEmbeddedDocuments("Token", updates);
        updatedCount = updates.length;
      }
    }

    if (notify) {
      ui.notifications.info(
        `已同步【${this.name}】底盤尺寸：${width}" × ${height}"（場上更新 ${updatedCount} 個 Token）`
      );
    }
    return { width, height, updatedCount };
  }

  /**
   * Core Ability: Normal Move (一般移動)
   */
  async performNormalMove() {
    if (this.type !== "unit") return;
    await this.update({
      "system.turnState.moved": true,
      "system.turnState.moveCapOverride": 0,
      "system.turnState.moveCapMode": "move"
    });
    const move = this.system.move;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `
        <div class="aos-chat-card aos-action-card">
          <header class="aos-card-header phase-grey">
            <span class="phase-tag">移動階段 Movement</span>
            <h4>一般移動 Normal Move — ${this.name}</h4>
          </header>
          <div class="aos-card-body">
            <p><strong>移動距離（畫布拖曳上限已鎖定）：</strong>最多 <strong>${move}"</strong></p>
            <p class="aos-rule-hint">規則提醒：發起時不可處於近戰中，且移動過程中任何時刻皆不可進入敵方 3" 近戰範圍 (Combat Range)；結束時須維持 0.5" 凝聚力 (Coherency)。</p>
          </div>
        </div>
      `
    });
  }

  /**
   * Core Ability: Run (奔跑 Move + D6", or At the Double +6")
   */
  async performRun({ autoSix = false } = {}) {
    if (this.type !== "unit") return;
    const move = this.system.move;
    let bonus = 6;
    let rollHTML = `<span class="aos-badge gold">神速疾行 At the Double (+6")</span>`;

    if (!autoSix) {
      const roll = await new foundry.dice.Roll("1d6").evaluate();
      bonus = roll.total;
      rollHTML = `奔跑擲骰 D6 = <strong>${bonus}"</strong>`;
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: this }),
        flavor: `【奔跑 Run】${this.name} — 基礎移動 ${move}" + D6`
      });
    }

    const totalMove = Number((move + bonus).toFixed(2));
    await this.update({
      "system.turnState.moved": true,
      "system.turnState.ran": true,
      "system.turnState.moveCapOverride": totalMove,
      "system.turnState.moveCapMode": "run"
    });

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `
        <div class="aos-chat-card aos-action-card">
          <header class="aos-card-header phase-grey">
            <span class="phase-tag">移動階段 Movement · CORE, MOVE</span>
            <h4>奔跑 Run — ${this.name}</h4>
          </header>
          <div class="aos-card-body">
            <p>${rollHTML}</p>
            <p class="aos-highlight-stat">總移動上限（畫布拖曳虛影已自動擴展）：<strong>${totalMove}"</strong>（${move}" + ${bonus}"）</p>
            <p class="aos-rule-hint">規則提醒：不可進入敵方 3" 近戰範圍；本回合<strong>不可射擊或衝鋒</strong>（除非具備特殊技能）。</p>
          </div>
        </div>
      `
    });
  }

  /**
   * Core Ability: Retreat (撤退 Move", inflicts D3 Mortal Damage)
   */
  async performRetreat({ noMortal = false } = {}) {
    if (this.type !== "unit") return;
    const move = this.system.move;
    let mortal = 0;

    if (!noMortal) {
      const roll = await new foundry.dice.Roll("1d3").evaluate();
      mortal = roll.total;
    }

    await this.update({
      "system.turnState.moved": true,
      "system.turnState.retreated": true,
      "system.turnState.moveCapOverride": 0,
      "system.turnState.moveCapMode": "retreat"
    });

    const ward = this.system.ward;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      flags: {
        [SYSTEM_ID]: {
          cardType: "mortalPool",
          targetActorUuid: this.token?.uuid ?? this.uuid,
          pendingDamage: mortal,
          ward,
          resolved: mortal === 0
        }
      },
      content: `
        <div class="aos-chat-card aos-action-card">
          <header class="aos-card-header phase-grey">
            <span class="phase-tag">移動階段 Movement · CORE, MOVE</span>
            <h4>撤退 Retreat — ${this.name}</h4>
          </header>
          <div class="aos-card-body">
            <p><strong>撤退移動上限（畫布拖曳上限已鎖定）：</strong>最多 <strong>${move}"</strong>（可穿越敵方近戰範圍，但結束時必須離開所有敵方 3" 近戰範圍）。</p>
            ${
              mortal > 0
                ? `<p class="aos-damage-alert">遭受撤退反噬：<strong>${mortal} 點致命傷 (Mortal Damage)</strong>！</p>
                   <div class="aos-chat-actions">
                     ${
                       ward >= 2
                         ? `<button type="button" class="aos-chat-btn" data-aos-action="rollMortalWard">
                              <i class="fa-solid fa-shield-heart"></i> 擲守護豁免 Ward (${ward}+) 並套用
                            </button>`
                         : ""
                     }
                     <button type="button" class="aos-chat-btn danger" data-aos-action="applyPoolDamage">
                       <i class="fa-solid fa-heart-crack"></i> 直接套用 ${mortal} 點傷害
                     </button>
                   </div>`
                : `<p class="aos-rule-hint">本次撤退無致命傷。</p>`
            }
            <p class="aos-rule-hint">規則提醒：撤退後本回合<strong>不可射擊或衝鋒</strong>。</p>
          </div>
        </div>
      `
    });
  }

  /**
   * Core Ability: Charge (衝鋒 2D6")
   */
  async performCharge() {
    if (this.type !== "unit") return;
    if (this.system.turnState.ran || this.system.turnState.retreated) {
      ui.notifications.warn(`注意：【${this.name}】本回合已執行奔跑或撤退，依核心規則通常不可宣告衝鋒！`);
    }

    const roll = await new foundry.dice.Roll("2d6").evaluate();
    const d1 = roll.dice[0]?.results?.[0]?.result ?? 0;
    const d2 = roll.dice[0]?.results?.[1]?.result ?? 0;

    await this.update({
      "system.turnState.charged": true,
      "system.turnState.moveCapOverride": roll.total,
      "system.turnState.moveCapMode": "charge"
    });

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      rolls: [roll],
      content: `
        <div class="aos-chat-card aos-action-card">
          <header class="aos-card-header phase-orange">
            <span class="phase-tag">衝鋒階段 Charge Phase · CORE, MOVE, CHARGE</span>
            <h4>衝鋒 Charge — ${this.name}</h4>
          </header>
          <div class="aos-card-body">
            <div class="aos-dice-summary">
              <span class="die-pip">${d1}</span> + <span class="die-pip">${d2}</span>
              = <strong class="charge-total">${roll.total}"</strong>
            </div>
            <p class="aos-rule-hint">畫布拖曳上限已設為 <strong>${roll.total}"</strong>（極限虛影附帶綠色 <strong>0.5"</strong> 接敵判定圈）：必須在<strong>至少 1 支可見敵方單位的 0.5" 內</strong>結束移動才算衝鋒成功！</p>
          </div>
        </div>
      `
    });
  }

  /**
   * Core Ability: Fight reminder (推進 3" 並近戰)
   */
  async performFight() {
    if (this.type !== "unit") return;
    await this.update({
      "system.turnState.fought": true,
      "system.turnState.moveCapOverride": 3,
      "system.turnState.moveCapMode": "pileIn"
    });
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `
        <div class="aos-chat-card aos-action-card">
          <header class="aos-card-header phase-red">
            <span class="phase-tag">近戰階段 Combat Phase · CORE, ATTACK, FIGHT</span>
            <h4>近戰搏鬥 Fight — ${this.name}</h4>
          </header>
          <div class="aos-card-body">
            <p>1. 選擇 1 支與本單位處於近戰的敵方目標進行最多 <strong>3" 推進移動 (Pile-in，畫布拖曳上限已設為 3")</strong>（每個模型結束推進時，距離該目標不得比推進前更遠，且須維持原有接戰關係）。</p>
            <p>2. 請在角色卡點擊<strong>近戰武器 (Melee Weapon)</strong> 或「全部近戰連擊」執行攻擊擲骰！${
              this.system.turnState.charged ? `<br><span class="aos-badge orange">本回合已衝鋒 Charged</span>` : ""
            }</p>
          </div>
        </div>
      `
    });
  }

  /**
   * Spearhead Core Ability: Call for Reinforcements (呼叫增援)
   */
  async callForReinforcements() {
    if (this.type !== "unit") return;
    if (!this.system.isReinforcements) {
      ui.notifications.warn(`【${this.name}】不具備「增援 Reinforcements」關鍵字！`);
      return;
    }
    if (this.system.reinforcementUsed) {
      ui.notifications.warn(`【${this.name}】本場戰鬥已經使用過一次呼叫增援，替代單位不可再次增援！`);
      return;
    }

    const maxModels = this.system.models.max;
    const maxHealth = Math.max(this.system.health.max, maxModels * this.system.woundsPerModel);

    // Detect any special reinforcement / redeploy rules on this unit or its army folder
    const specialRules = detectSpecialRulesForActor(this);
    let chosenRule = DEPLOYMENT_RULES.standard_reinforce;
    if (specialRules.length > 0 && foundry.applications?.api?.DialogV2) {
      const opts = [DEPLOYMENT_RULES.standard_reinforce, ...specialRules];
      const optionsHtml = opts
        .map(
          (r, i) => `
          <label class="aos-loadout-opt" style="display:flex;gap:8px;padding:7px 9px;border-radius:6px;border:1px solid #d6c8aa;margin-bottom:5px;cursor:pointer;background:#fbf8f1;color:#1f1c18;">
            <input type="radio" name="deployRuleId" value="${r.id}" ${i === 0 ? "checked" : ""} style="margin-top:3px;flex-shrink:0;" />
            <div style="font-size:12.5px;color:#1f1c18;"><strong style="color:#1f1c18;">${r.label}</strong></div>
          </label>`
        )
        .join("");
      const picked = await foundry.applications.api.DialogV2.wait({
        window: { title: `選擇增援規則 — ${this.name}`, icon: "fa-solid fa-people-group" },
        position: { width: 520 },
        content: `<div style="max-height:360px;overflow-y:auto;"><p style="margin-top:0;font-size:12.5px;">偵測到此軍團擁有<strong>特殊增援／重新部署規則</strong>，請選擇本次要套用的放置限制（放置時系統會自動驗證是否合規）：</p>${optionsHtml}</div>`,
        buttons: [
          {
            action: "ok",
            label: "套用並呼叫增援",
            icon: "fa-solid fa-check",
            default: true,
            callback: (_ev, btn) => btn.form?.elements?.deployRuleId?.value || "standard_reinforce"
          },
          { action: "cancel", label: "取消", icon: "fa-solid fa-xmark", callback: () => null }
        ]
      });
      if (!picked) return;
      chosenRule = DEPLOYMENT_RULES[picked] || DEPLOYMENT_RULES.standard_reinforce;
    }

    await this.update({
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
      },
      [`flags.${SYSTEM_ID}.deployRule`]: chosenRule.id
    });

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `
        <div class="aos-chat-card aos-action-card">
          <header class="aos-card-header phase-grey">
            <span class="phase-tag">你的移動階段 Your Movement Phase · Spearhead</span>
            <h4>呼叫增援 Call for Reinforcements — ${this.name}</h4>
          </header>
          <div class="aos-card-body">
            <p>已將<strong>滿編替代單位</strong>（<strong>${maxModels}</strong> 個模型 / <strong>${maxHealth}</strong> 點總生命）投入戰場！（下次拖曳此單位將自動啟用<strong>合規位置驗證</strong>）</p>
            <p class="aos-rule-hint">本次套用規則：<strong>${chosenRule.label}</strong>（違規位置會自動擋回；按住 <code>Alt</code> 可強制擺放）。此替代單位陣亡後不可再次被增援。</p>
          </div>
        </div>
      `
    });
  }

  /**
   * Apply damage to this unit, updating total health and alive models count automatically.
   */
  async applyDamage(amount) {
    if (this.type !== "unit") return null;
    const dmg = Math.max(0, Math.floor(Number(amount) || 0));
    const prevHealth = this.system.health.value;
    const prevModels = this.system.models.value;
    const wpm = Math.max(1, this.system.woundsPerModel);

    const newHealth = Math.max(0, prevHealth - dmg);
    let newModels = prevModels;
    if (this.system.base.tokenRepresentsUnit) {
      newModels = newHealth <= 0 ? 0 : Math.min(this.system.models.max, Math.ceil(newHealth / wpm));
    } else if (newHealth <= 0) {
      newModels = Math.max(0, prevModels - 1);
    }

    await this.update({
      "system.health.value": newHealth,
      "system.models.value": newModels
    });

    return {
      damageApplied: prevHealth - newHealth,
      previousHealth: prevHealth,
      newHealth,
      slainModels: Math.max(0, prevModels - newModels),
      remainingModels: newModels,
      destroyed: newHealth <= 0
    };
  }

  /**
   * Heal damage (and optionally revive slain models).
   */
  async healDamage(amount, { reviveModels = false } = {}) {
    if (this.type !== "unit") return null;
    const heal = Math.max(0, Math.floor(Number(amount) || 0));
    const wpm = Math.max(1, this.system.woundsPerModel);
    const maxCap = reviveModels
      ? this.system.health.max
      : Math.min(this.system.health.max, Math.max(1, this.system.models.value) * wpm);

    const newHealth = Math.min(maxCap, this.system.health.value + heal);
    const newModels = this.system.base.tokenRepresentsUnit
      ? Math.min(this.system.models.max, Math.ceil(newHealth / wpm))
      : this.system.models.value;

    await this.update({
      "system.health.value": newHealth,
      "system.models.value": newModels
    });
    return { newHealth, newModels };
  }

  /**
   * Return N slain models to the unit (e.g. Fall Back and Rally, Re-form the Line!, Banner/Chalice abilities).
   */
  async reviveModels(count = 1) {
    if (this.type !== "unit") return null;
    const addCount = Math.max(1, Math.floor(Number(count) || 1));
    const curModels = this.system.models.value;
    const maxModels = this.system.models.max;
    if (curModels >= maxModels) {
      ui.notifications.info(`【${this.name}】目前已是滿編模型數 (${curModels}/${maxModels})！`);
      return null;
    }
    const wpm = Math.max(1, this.system.woundsPerModel);
    const newModels = Math.min(maxModels, curModels + addCount);
    const actualRevived = newModels - curModels;
    const newHealth = Math.min(this.system.health.max, this.system.health.value + actualRevived * wpm);
    await this.update({
      "system.models.value": newModels,
      "system.health.value": newHealth
    });
    ui.notifications.info(`【${this.name}】復活了 ${actualRevived} 名模型（目前 ${newModels}/${maxModels} 模型，總生命 ${newHealth}/${this.system.health.max}）！`);
    return { newModels, newHealth, actualRevived };
  }

  async clearMoveCapOverride() {
    if (this.type !== "unit") return;
    await this.update({
      "system.turnState.moveCapOverride": 0,
      "system.turnState.moveCapMode": ""
    });
  }

  /**
   * Reset per-turn action flags and once-per-turn abilities.
   */
  async resetTurnState({ resetRoundAbilities = false } = {}) {
    if (this.type !== "unit") return;
    await this.update({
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
        moveCapMode: ""
      }
    });

    const abilityUpdates = [];
    for (const item of this.items) {
      if (item.type !== "ability" || !item.system.used) continue;
      const once = item.system.oncePer;
      if (once === "phase" || once === "turn" || (resetRoundAbilities && once === "round")) {
        abilityUpdates.push({ _id: item.id, "system.used": false });
      }
    }
    if (abilityUpdates.length > 0) {
      await this.updateEmbeddedDocuments("Item", abilityUpdates);
    }
  }
}
