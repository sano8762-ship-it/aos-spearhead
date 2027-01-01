import {
  ABILITY_CATEGORIES,
  ABILITY_COLORS,
  ABILITY_TIMINGS,
  BASE_PRESETS,
  STRIKE_ORDER_CHOICES,
  SYSTEM_ID
} from "../constants.mjs";
import { measureObjectiveControl } from "../canvas/measurement.mjs";
import { AttackFlow } from "../dice/attack-flow.mjs";
import { DataPackManager } from "../apps/datapack-manager.mjs";
import { RulesJournalManager } from "../apps/rules-journal.mjs";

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
      width: 860,
      height: 820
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
      viewImage: AosActorSheet.#onViewImage,
      editImage: AosActorSheet.#onEditImage,
      createItem: AosActorSheet.#onCreateItem,
      editItem: AosActorSheet.#onEditItem,
      deleteItem: AosActorSheet.#onDeleteItem,
      rollWeapon: AosActorSheet.#onRollWeapon,
      rollAllWeapons: AosActorSheet.#onRollAllWeapons,
      useAbility: AosActorSheet.#onUseAbility,
      toggleAbilityUsed: AosActorSheet.#onToggleAbilityUsed,
      coreAction: AosActorSheet.#onCoreAction,
      adjustHealth: AosActorSheet.#onAdjustHealth,
      reviveModel: AosActorSheet.#onReviveModel,
      promptMortal: AosActorSheet.#onPromptMortal,
      pickSpearheadLoadout: AosActorSheet.#onPickSpearheadLoadout,
      openForceJournal: AosActorSheet.#onOpenForceJournal,
      recalcMaxHealth: AosActorSheet.#onRecalcMaxHealth,
      syncBaseSize: AosActorSheet.#onSyncBaseSize,
      resetTurnState: AosActorSheet.#onResetTurnState,
      clearMoveCap: AosActorSheet.#onClearMoveCap,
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
      (a) =>
        a.system.category === "battleTrait" ||
        a.system.category === "regiment" ||
        a.system.category === "enhancement"
    );

    const forceDef =
      actor.type === "unit"
        ? DataPackManager.getForceDefinition(
            system.forceKey || system.spearheadName || system.faction
          )
        : null;

    const enrichedNotes = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
      system.notes || "",
      {
        secrets: actor.isOwner,
        relativeTo: actor
      }
    );

    const hpMax = Math.max(1, Number(system.health?.max ?? 1));
    const hpVal = Math.max(0, Math.min(hpMax, Number(system.health?.value ?? 0)));
    const healthPct = Math.round((hpVal / hpMax) * 100);
    const healthTone = healthPct > 60 ? "healthy" : healthPct > 30 ? "wounded" : "critical";

    return {
      ...context,
      actor,
      system,
      actorType: actor.type,
      isUnit: actor.type === "unit",
      isObjective: actor.type === "objective",
      isTerrain: actor.type === "terrain",
      activeTab: this.activeTab,
      healthPct,
      healthTone,
      rangedWeapons,
      meleeWeapons,
      abilities,
      warscrollAbilities,
      spearheadLoadout,
      hasForceLoadoutOptions: Boolean(
        forceDef && (forceDef.regimentOptions?.length || forceDef.enhancementOptions?.length)
      ),
      hasForceDef: Boolean(forceDef),
      basePresets: BASE_PRESETS,
      abilityTimings: ABILITY_TIMINGS,
      abilityColors: ABILITY_COLORS,
      abilityCategories: ABILITY_CATEGORIES,
      strikeOrderChoices: STRIKE_ORDER_CHOICES,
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

  static async #onViewImage(event, target) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    const attr = target?.dataset?.srcAttr || "img";
    const src = foundry.utils.getProperty(this.document, attr) || this.document.img;
    if (!src) return;
    const title = this.document.name || "單位圖片";
    const ImagePopoutCls = foundry.applications?.apps?.ImagePopout ?? globalThis.ImagePopout;
    if (ImagePopoutCls) {
      try {
        const pop = new ImagePopoutCls({
          src,
          window: { title },
          uuid: this.document.uuid,
          shareable: true
        });
        await pop.render({ force: true });
        return;
      } catch (_err) {
        // Fallback below for older constructor signatures
      }
      try {
        const legacy = new ImagePopoutCls(src, { title, shareable: true, uuid: this.document.uuid });
        legacy.render(true);
        return;
      } catch (_err2) {
        // Fallback below to DialogV2 lightbox
      }
    }
    const safeSrc = foundry.utils.escapeHTML(src);
    const safeTitle = foundry.utils.escapeHTML(title);
    await DialogV2.wait({
      window: { title: `${safeTitle} — 圖片預覽`, icon: "fa-solid fa-magnifying-glass-plus" },
      position: { width: 640 },
      content: `
        <div class="aos-portrait-lightbox">
          <img src="${safeSrc}" alt="${safeTitle}" />
        </div>
      `,
      buttons: [{ action: "close", label: "關閉", default: true }]
    });
  }

  static async #onEditImage(event, target) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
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
        img: isRanged
          ? "icons/weapons/bows/shortbow-recurve-yellow.webp"
          : "icons/weapons/swords/greatsword-crossguard-steel.webp",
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
          category === "battleTrait"
            ? "陣營戰鬥特質 Battle Trait"
            : category === "regiment"
              ? "先鋒編隊技能 Regiment Ability"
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

  static async #onRollAllWeapons(event, target) {
    const wType = target.dataset.weaponType || "melee";
    await AttackFlow.rollAllWeapons(this.document, wType);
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

  static async #onReviveModel() {
    await this.document.reviveModels(1);
  }

  static async #onPromptMortal() {
    await AttackFlow.promptMortalDamage(this.document);
  }

  static async #onOpenForceJournal() {
    const forceDef = DataPackManager.getForceDefinition(
      this.document.system.forceKey ||
        this.document.system.spearheadName ||
        this.document.system.faction
    );
    if (forceDef) {
      let j = game.journal?.find(
        (x) => x.flags?.[SYSTEM_ID]?.journalKey === `active-force-${forceDef.key}`
      );
      if (!j && game.user?.isGM) {
        j = await RulesJournalManager.createForceQuickJournal(forceDef);
      }
      if (j) {
        j.sheet?.render(true);
        return;
      }
    }
    await RulesJournalManager.ensureCoreRulebook({ openAfter: true });
  }

  /**
   * Pre-Battle 1-Click Picker for Regiment Ability (pick 1 of 2) and Enhancement (pick 1 of 4)!
   */
  static async #onPickSpearheadLoadout() {
    if (!this.isEditable) return;
    const forceDef = DataPackManager.getForceDefinition(
      this.document.system.forceKey ||
        this.document.system.spearheadName ||
        this.document.system.faction
    );
    if (!forceDef || (!forceDef.regimentOptions?.length && !forceDef.enhancementOptions?.length)) {
      ui.notifications.warn("目前未找到此單位對應的擴充資料包編隊／強化清單，您可直接點右上角手動新增技能卡！");
      return;
    }

    const curReg = this.document.system.regimentAbility || "";
    const curEnh = this.document.system.enhancement || "";

    const regHtml = (forceDef.regimentOptions || [])
      .map(
        (r, i) => `
        <label class="aos-section-card aos-loadout-opt" style="display:flex;gap:8px;padding:8px 10px;cursor:pointer;margin-bottom:6px;background:#fbf8f1;color:#1f1c18;">
          <input type="radio" name="regIdx" value="${i}" ${r.name === curReg || (!curReg && i === 0) ? "checked" : ""} style="margin-top:4px;flex-shrink:0;" />
          <div style="font-size:12.5px;color:#1f1c18;">
            <strong style="color:#1f1c18;">${foundry.utils.escapeHTML(r.name)}</strong>
            <span class="w-tag" style="background:#e9d8b4;color:#2c2112;border:1px solid #cbb17d;">${foundry.utils.escapeHTML(r.timingLabel || r.timing || "被動")}</span>
            <div style="margin-top:3px;color:#3f3a32;">${r.effect}</div>
          </div>
        </label>`
      )
      .join("");

    const enhHtml = (forceDef.enhancementOptions || [])
      .map(
        (e, i) => `
        <label class="aos-section-card aos-loadout-opt" style="display:flex;gap:8px;padding:8px 10px;cursor:pointer;margin-bottom:6px;background:#fbf8f1;color:#1f1c18;">
          <input type="radio" name="enhIdx" value="${i}" ${e.name === curEnh || (!curEnh && i === 0) ? "checked" : ""} style="margin-top:4px;flex-shrink:0;" />
          <div style="font-size:12.5px;color:#1f1c18;">
            <strong style="color:#1f1c18;">${foundry.utils.escapeHTML(e.name)}</strong>
            <span class="w-tag" style="background:#e9d8b4;color:#2c2112;border:1px solid #cbb17d;">${foundry.utils.escapeHTML(e.timingLabel || e.timing || "被動")}</span>
            <div style="margin-top:3px;color:#3f3a32;">${e.effect}</div>
          </div>
        </label>`
      )
      .join("");

    return DialogV2.wait({
      window: {
        title: `戰前選配 — ${forceDef.folderName}`,
        icon: "fa-solid fa-medal"
      },
      position: { width: 620 },
      content: `
        <div style="max-height:520px;overflow-y:auto;padding-right:4px;">
          <p class="aos-rule-hint">依官方戰前準備步驟 2：挑選 <strong>1 項編隊技能 (2 選 1)</strong> 與 <strong>1 項將領強化 (4 選 1)</strong>，確認後將自動掛載完整規則卡片至本單位並發送開戰宣告至聊天室！</p>
          <h4 style="margin:8px 0 4px;color:#7c5a1a;">一、選擇本場編隊技能 Regiment Ability (2 選 1)</h4>
          ${regHtml}
          <h4 style="margin:10px 0 4px;color:#5b2c6f;">二、選擇本場將領強化 Enhancement (4 選 1)</h4>
          ${enhHtml}
        </div>
      `,
      buttons: [
        {
          action: "apply",
          label: "套用選配並宣告至聊天室",
          icon: "fa-solid fa-check",
          default: true,
          callback: async (event, button) => {
            const regIdx = Number(button.form.elements.regIdx?.value ?? 0);
            const enhIdx = Number(button.form.elements.enhIdx?.value ?? 0);
            const pickedReg = forceDef.regimentOptions?.[regIdx] ?? null;
            const pickedEnh = forceDef.enhancementOptions?.[enhIdx] ?? null;

            // Remove old regiment & enhancement items (keep battleTraits & warscroll items!)
            const toDelete = this.document.items
              .filter(
                (i) =>
                  i.type === "ability" &&
                  (i.system.category === "regiment" || i.system.category === "enhancement")
              )
              .map((i) => i.id);
            if (toDelete.length) {
              await this.document.deleteEmbeddedDocuments("Item", toDelete);
            }

            const toCreate = [];
            if (pickedReg) toCreate.push(DataPackManager.buildEmbeddedAbilityItem(pickedReg, "regiment"));
            if (pickedEnh) toCreate.push(DataPackManager.buildEmbeddedAbilityItem(pickedEnh, "enhancement"));
            if (toCreate.length) {
              await this.document.createEmbeddedDocuments("Item", toCreate);
            }

            // Ensure battleTraits are also attached if missing on General
            const hasBattleTrait = this.document.items.some(
              (i) => i.type === "ability" && i.system.category === "battleTrait"
            );
            if (!hasBattleTrait && this.document.system.isGeneral && forceDef.battleTraits?.length) {
              await this.document.createEmbeddedDocuments(
                "Item",
                forceDef.battleTraits.map((bt) => DataPackManager.buildEmbeddedAbilityItem(bt, "battleTrait"))
              );
            }

            await this.document.update({
              "system.regimentAbility": pickedReg?.name || "",
              "system.enhancement": pickedEnh?.name || ""
            });

            await ChatMessage.create({
              speaker: ChatMessage.getSpeaker({ actor: this.document }),
              content: `
                <div class="aos-chat-card">
                  <header class="aos-card-header phase-gold">
                    <span class="phase-tag">戰前軍團配置宣告 Pre-Battle Loadout</span>
                    <h4>${this.document.name}（${foundry.utils.escapeHTML(forceDef.faction)}）</h4>
                  </header>
                  <div class="aos-card-body">
                    ${pickedReg ? `<div style="margin-bottom:6px;"><strong>🛡️ 編隊技能：${foundry.utils.escapeHTML(pickedReg.name)}</strong><br/>${pickedReg.effect}</div>` : ""}
                    ${pickedEnh ? `<div><strong>👑 將領強化：${foundry.utils.escapeHTML(pickedEnh.name)}</strong><br/>${pickedEnh.effect}</div>` : ""}
                  </div>
                </div>
              `
            });
          }
        },
        { action: "cancel", label: "取消" }
      ]
    });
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

  static async #onClearMoveCap() {
    await this.document.clearMoveCapOverride();
    ui.notifications.info(`已將【${this.document.name}】單次拖曳上限恢復為基礎移動力 ${this.document.system.move}"！`);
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
