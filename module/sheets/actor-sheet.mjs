import {
  ABILITY_CATEGORIES,
  ABILITY_COLORS,
  ABILITY_TIMINGS,
  BASE_PRESETS,
  SYSTEM_ID
} from "../constants.mjs";
import { measureObjectiveControl } from "../canvas/measurement.mjs";

const { ActorSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

/**
 * Foundry VTT v14 ActorSheetV2 implementation for AoS 4e Spearhead Units, Objectives, and Terrain.
 */
export class AosActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  activeTab = "warscroll";

  static DEFAULT_OPTIONS = {
    classes: ["aos-spearhead", "sheet", "actor"],
    position: {
      width: 780,
      height: 760
    },
    window: {
      resizable: true
    },
    form: {
      submitOnChange: true,
      closeOnSubmit: false
    },
    actions: {
      switchTab: AosActorSheet.#onSwitchTab,
      editImage: AosActorSheet.#onEditImage,
      createItem: AosActorSheet.#onCreateItem,
      editItem: AosActorSheet.#onEditItem,
      deleteItem: AosActorSheet.#onDeleteItem,
      rollWeapon: AosActorSheet.#onRollWeapon,
      useAbility: AosActorSheet.#onUseAbility,
      toggleAbilityUsed: AosActorSheet.#onToggleAbilityUsed,
      coreAction: AosActorSheet.#onCoreAction,
      adjustHealth: AosActorSheet.#onAdjustHealth,
      recalcMaxHealth: AosActorSheet.#onRecalcMaxHealth,
      syncBaseSize: AosActorSheet.#onSyncBaseSize,
      resetTurnState: AosActorSheet.#onResetTurnState,
      exportWarscrollJson: AosActorSheet.#onExportJson,
      importWarscrollJson: AosActorSheet.#onImportJson,
      checkObjectiveControl: AosActorSheet.#onCheckObjectiveControl
    }
  };

  static PARTS = {
    sheet: {
      template: `systems/${SYSTEM_ID}/templates/actor/actor-sheet.hbs`,
      scrollable: [".aos-sheet-body"]
    }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.document;
    const system = actor.system;

    const items = Array.from(actor.items).sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const rangedWeapons = items.filter((i) => i.type === "weapon" && i.system.weaponType === "ranged");
    const meleeWeapons = items.filter((i) => i.type === "weapon" && i.system.weaponType === "melee");
    const abilities = items.filter((i) => i.type === "ability");

    const warscrollAbilities = abilities.filter(
      (a) => a.system.category === "passive" || a.system.category === "activated" || a.system.category === "core"
    );
    const spearheadLoadout = abilities.filter(
      (a) => a.system.category === "regiment" || a.system.category === "enhancement"
    );

    const enrichedNotes = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
      system.notes || "",
      {
        secrets: actor.isOwner,
        relativeTo: actor
      }
    );

    return {
      ...context,
      actor,
      system,
      actorType: actor.type,
      isUnit: actor.type === "unit",
      isObjective: actor.type === "objective",
      isTerrain: actor.type === "terrain",
      activeTab: this.activeTab,
      rangedWeapons,
      meleeWeapons,
      abilities,
      warscrollAbilities,
      spearheadLoadout,
      basePresets: BASE_PRESETS,
      abilityTimings: ABILITY_TIMINGS,
      abilityColors: ABILITY_COLORS,
      abilityCategories: ABILITY_CATEGORIES,
      keywordsString: Array.isArray(system.keywords) ? system.keywords.join(", ") : "",
      enrichedNotes,
      saveChoices: {
        2: "2+",
        3: "3+",
        4: "4+",
        5: "5+",
        6: "6+",
        7: "- (無豁免)"
      },
      wardChoices: {
        0: "- (無守護)",
        6: "6+",
        5: "5+",
        4: "4+",
        3: "3+",
        2: "2+"
      },
      sideChoices: {
        attacker: "進攻方 Attacker",
        defender: "防守方 Defender",
        neutral: "中立 Neutral"
      }
    };
  }

  /** @override */
  _processFormData(event, form, formData) {
    const submitData = super._processFormData(event, form, formData);
    if (typeof submitData.keywordsInput === "string") {
      submitData.system ??= {};
      submitData.system.keywords = submitData.keywordsInput
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      delete submitData.keywordsInput;
    }
    // Keep REINFORCEMENTS keyword synced with checkbox if unit
    if (this.document.type === "unit" && submitData.system) {
      const kw = new Set(submitData.system.keywords ?? this.document.system.keywords ?? []);
      const isReinf = submitData.system.isReinforcements ?? this.document.system.isReinforcements;
      if (isReinf) kw.add("REINFORCEMENTS");
      else kw.delete("REINFORCEMENTS");
      submitData.system.keywords = Array.from(kw);
    }
    return submitData;
  }

  static #onSwitchTab(event, target) {
    const tab = target.dataset.tab;
    if (!tab) return;
    this.activeTab = tab;
    for (const btn of this.element.querySelectorAll("[data-action='switchTab']")) {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    }
    for (const panel of this.element.querySelectorAll(".aos-tab-panel")) {
      panel.classList.toggle("active", panel.dataset.tabPanel === tab);
    }
  }

  static async #onEditImage(event, target) {
    if (!this.isEditable) return;
    const attr = target.dataset.edit || "img";
    const current = foundry.utils.getProperty(this.document, attr);
    const fp = new foundry.applications.apps.FilePicker.implementation({
      type: "image",
      current,
      callback: (path) => this.document.update({ [attr]: path })
    });
    return fp.browse();
  }

  static async #onCreateItem(event, target) {
    if (!this.isEditable) return;
    const type = target.dataset.itemType || "weapon";
    const subtype = target.dataset.subtype || "";

    let itemData = { name: "新項目 New Item", type, system: {} };
    if (type === "weapon") {
      const isRanged = subtype === "ranged";
      itemData = {
        name: isRanged ? "新遠程武器 Ranged Weapon" : "新近戰武器 Melee Weapon",
        type: "weapon",
        img: isRanged ? "icons/weapons/bows/shortbow-recurve-yellow.webp" : "icons/weapons/swords/greatsword-crossguard-steel.webp",
        system: {
          weaponType: isRanged ? "ranged" : "melee",
          range: isRanged ? 12 : 3,
          attacks: "2",
          hit: 4,
          wound: 4,
          rend: 0,
          damage: "1",
          equippedModels: this.document.system.models?.max ?? 1
        }
      };
    } else if (type === "ability") {
      const category = subtype || "activated";
      const isPassive = category === "passive";
      itemData = {
        name:
          category === "regiment"
            ? "先鋒軍團技能 Regiment Ability"
            : category === "enhancement"
              ? "將領強化 Enhancement"
              : isPassive
                ? "被動技能 Passive Ability"
                : "戰爭卷軸技能 Warscroll Ability",
        type: "ability",
        img: "icons/magic/symbols/runes-star-pentagon-orange.webp",
        system: {
          category,
          timing: isPassive ? "passive" : "hero",
          colorCode: isPassive ? "green" : "yellow",
          effect: "<p>在此輸入技能效果...</p>"
        }
      };
    }

    const created = await this.document.createEmbeddedDocuments("Item", [itemData]);
    created[0]?.sheet?.render({ force: true });
  }

  static #onEditItem(event, target) {
    const itemId = target.closest("[data-item-id]")?.dataset.itemId;
    const item = this.document.items.get(itemId);
    item?.sheet?.render({ force: true });
  }

  static async #onDeleteItem(event, target) {
    if (!this.isEditable) return;
    const itemId = target.closest("[data-item-id]")?.dataset.itemId;
    const item = this.document.items.get(itemId);
    if (!item) return;
    const confirmed = await DialogV2.confirm({
      window: { title: `刪除 ${item.name}` },
      content: `<p>確定要從【${this.document.name}】移除「<strong>${item.name}</strong>」嗎？</p>`
    });
    if (confirmed) await item.delete();
  }

  static async #onRollWeapon(event, target) {
    const itemId = target.closest("[data-item-id]")?.dataset.itemId;
    const item = this.document.items.get(itemId);
    await item?.rollAttack();
  }

  static async #onUseAbility(event, target) {
    const itemId = target.closest("[data-item-id]")?.dataset.itemId;
    const item = this.document.items.get(itemId);
    await item?.useAbility();
  }

  static async #onToggleAbilityUsed(event, target) {
    const itemId = target.closest("[data-item-id]")?.dataset.itemId;
    const item = this.document.items.get(itemId);
    if (!item) return;
    await item.update({ "system.used": !item.system.used });
  }

  static async #onCoreAction(event, target) {
    const action = target.dataset.core;
    switch (action) {
      case "move":
        return this.document.performNormalMove();
      case "run":
        return this.document.performRun();
      case "retreat":
        return this.document.performRetreat();
      case "charge":
        return this.document.performCharge();
      case "fight":
        return this.document.performFight();
      case "reinforce":
        return this.document.callForReinforcements();
    }
  }

  static async #onAdjustHealth(event, target) {
    const delta = Number(target.dataset.delta || 0);
    if (delta < 0) {
      await this.document.applyDamage(Math.abs(delta));
    } else if (delta > 0) {
      const revive = event.shiftKey;
      await this.document.healDamage(delta, { reviveModels: revive });
    }
  }

  static async #onRecalcMaxHealth() {
    if (this.document.type !== "unit") return;
    const maxModels = Math.max(1, this.document.system.models.max);
    const wpm = Math.max(1, this.document.system.woundsPerModel);
    const total = maxModels * wpm;
    await this.document.update({
      "system.models.value": maxModels,
      "system.health.max": total,
      "system.health.value": total
    });
    ui.notifications.info(`已重算滿編生命池：${maxModels} 模型 × ${wpm} 生命 = ${total} 點生命`);
  }

  static async #onSyncBaseSize() {
    await this.document.syncTokenDimensions({ updatePlaced: true, notify: true });
  }

  static async #onResetTurnState() {
    await this.document.resetTurnState({ resetRoundAbilities: false });
    ui.notifications.info(`已重置【${this.document.name}】本回合行動與技能狀態。`);
  }

  static async #onExportJson() {
    const payload = {
      name: this.document.name,
      type: this.document.type,
      system: this.document.system.toObject(),
      items: this.document.items.map((i) => ({
        name: i.name,
        type: i.type,
        img: i.img,
        system: i.system.toObject()
      }))
    };
    const jsonText = JSON.stringify(payload, null, 2);
    await DialogV2.prompt({
      window: { title: `匯出戰爭卷軸 JSON — ${this.document.name}` },
      content: `
        <p>可複製以下 JSON 備份或分享給其他玩家匯入：</p>
        <textarea rows="14" style="width:100%;font-family:monospace;font-size:12px;" readonly>${foundry.utils.escapeHTML(jsonText)}</textarea>
      `,
      ok: { label: "複製到剪貼簿並關閉", callback: () => game.clipboard.copyPlainText(jsonText) }
    });
  }

  static async #onImportJson() {
    if (!this.isEditable) return;
    await DialogV2.prompt({
      window: { title: `匯入戰爭卷軸 JSON — ${this.document.name}` },
      content: `
        <p>貼上本系統匯出的戰爭卷軸 JSON（將會更新此單位屬性並附加武器/技能）：</p>
        <textarea name="jsonPayload" rows="12" style="width:100%;font-family:monospace;font-size:12px;" placeholder='{"name":"Vanguard Guard","system":{...},"items":[...]}'></textarea>
        <label style="display:flex;align-items:center;gap:6px;margin-top:6px;">
          <input type="checkbox" name="replaceItems" checked /> 先清空現有武器與技能再匯入
        </label>
      `,
      ok: {
        label: "執行匯入",
        callback: async (event, button) => {
          const raw = button.form.elements.jsonPayload.value.trim();
          const replaceItems = button.form.elements.replaceItems.checked;
          if (!raw) return;
          try {
            const parsed = JSON.parse(raw);
            const updateObj = {};
            if (parsed.name) updateObj.name = parsed.name;
            if (parsed.system) updateObj.system = parsed.system;
            await this.document.update(updateObj);

            if (Array.isArray(parsed.items)) {
              if (replaceItems && this.document.items.size > 0) {
                await this.document.deleteEmbeddedDocuments(
                  "Item",
                  this.document.items.map((i) => i.id)
                );
              }
              await this.document.createEmbeddedDocuments("Item", parsed.items);
            }
            await this.document.syncTokenDimensions({ updatePlaced: true, notify: false });
            ui.notifications.info(`成功匯入戰爭卷軸【${this.document.name}】！`);
          } catch (err) {
            console.error(err);
            ui.notifications.error(`JSON 解析失敗：${err.message}`);
          }
        }
      }
    });
  }

  static async #onCheckObjectiveControl() {
    if (this.document.type !== "objective") return;
    if (!canvas?.ready || !canvas.scene) {
      ui.notifications.warn("請先開啟戰場場景 (Scene) 才能偵測場上目標點範圍內的單位！");
      return;
    }
    const tokenDoc = this.token ?? canvas.scene.tokens.find((t) => t.actorId === this.document.id);
    if (!tokenDoc?.object) {
      ui.notifications.warn("在目前場景上找不到此目標點的 Token！");
      return;
    }
    const result = measureObjectiveControl(tokenDoc.object);
    let nextController = this.document.system.controlledBy;
    if (result.attackerScore > result.defenderScore) nextController = "attacker";
    else if (result.defenderScore > result.attackerScore) nextController = "defender";

    await this.document.update({ "system.controlledBy": nextController });
    canvas.tokens.placeables.forEach((t) => t.refresh());

    const labelMap = {
      attacker: "進攻方 Attacker",
      defender: "防守方 Defender",
      none: "無人控制 Uncontrolled"
    };
    await ChatMessage.create({
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-purple">
            <span class="phase-tag">目標點爭奪判定 Objective Control (3")</span>
            <h4>${this.document.name}</h4>
          </header>
          <div class="aos-card-body">
            <p><strong>進攻方總控制分：</strong>${result.attackerScore} ${result.attackerUnits.length ? `(${result.attackerUnits.join(", ")})` : ""}</p>
            <p><strong>防守方總控制分：</strong>${result.defenderScore} ${result.defenderUnits.length ? `(${result.defenderUnits.join(", ")})` : ""}</p>
            <p class="aos-highlight-stat">目前控制權：<strong>${labelMap[nextController]}</strong></p>
          </div>
        </div>
      `
    });
  }
}
