import {
  ABILITY_CATEGORIES,
  ABILITY_COLORS,
  ABILITY_TIMINGS,
  ONCE_PER_OPTIONS,
  SYSTEM_ID
} from "../constants.mjs";

const { ItemSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Foundry VTT v14 ItemSheetV2 implementation for Weapons, Abilities, Tactic Cards, and Twist Cards.
 */
export class AosItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["aos-spearhead", "sheet", "item"],
    position: {
      width: 560,
      height: 600
    },
    window: {
      resizable: true
    },
    form: {
      submitOnChange: true,
      closeOnSubmit: false
    },
    actions: {
      editImage: AosItemSheet.#onEditImage,
      postCard: AosItemSheet.#onPostCard
    }
  };

  static PARTS = {
    sheet: {
      template: `systems/${SYSTEM_ID}/templates/item/item-sheet.hbs`,
      scrollable: [".aos-item-body"]
    }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.document;
    const system = item.system;

    return {
      ...context,
      item,
      system,
      itemType: item.type,
      isWeapon: item.type === "weapon",
      isAbility: item.type === "ability",
      isTacticCard: item.type === "tacticCard",
      isTwistCard: item.type === "twistCard",
      weaponTypes: {
        melee: "近戰武器 Melee Weapon",
        ranged: "遠程武器 Ranged Weapon"
      },
      rollTargetChoices: {
        2: "2+",
        3: "3+",
        4: "4+",
        5: "5+",
        6: "6+"
      },
      abilityCategories: ABILITY_CATEGORIES,
      abilityTimings: ABILITY_TIMINGS,
      abilityColors: ABILITY_COLORS,
      oncePerOptions: ONCE_PER_OPTIONS,
      realmChoices: {
        aqshy: "熔岩戰場 A (Volcanic)",
        ghyran: "翡翠戰場 B (Verdant)"
      },
      keywordsString: Array.isArray(system.keywords) ? system.keywords.join(", ") : ""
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
    return submitData;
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

  static async #onPostCard(event, target) {
    const mode = target.dataset.mode || "tactic";
    if (this.document.type === "ability") {
      return this.document.useAbility();
    }
    return this.document.postCardToChat(mode);
  }
}
