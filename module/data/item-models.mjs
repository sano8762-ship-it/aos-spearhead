import { ABILITY_CATEGORIES, ABILITY_COLORS, ABILITY_TIMINGS, ONCE_PER_OPTIONS } from "../constants.mjs";

const {
  ArrayField,
  BooleanField,
  HTMLField,
  NumberField,
  SchemaField,
  StringField
} = foundry.data.fields;

/**
 * DataModel for Melee & Ranged Weapons on an AoS 4e Warscroll.
 */
export class WeaponDataModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      weaponType: new StringField({
        required: true,
        initial: "melee",
        choices: ["melee", "ranged"]
      }),
      range: new NumberField({ required: true, initial: 3, min: 1 }),
      attacks: new StringField({ required: true, initial: "2" }),
      hit: new NumberField({ required: true, initial: 4, min: 2, max: 6, integer: true }),
      wound: new NumberField({ required: true, initial: 4, min: 2, max: 6, integer: true }),
      rend: new NumberField({ required: true, initial: 0, min: 0, max: 6, integer: true }),
      damage: new StringField({ required: true, initial: "1" }),
      equippedModels: new NumberField({ required: true, initial: 1, min: 0, integer: true }),
      hasChampionBonus: new BooleanField({ initial: false }),
      abilities: new SchemaField({
        crit2Hits: new BooleanField({ initial: false }),
        critAutoWound: new BooleanField({ initial: false }),
        critMortal: new BooleanField({ initial: false }),
        chargePlusDamage: new BooleanField({ initial: false }),
        companion: new BooleanField({ initial: false }),
        shootInCombat: new BooleanField({ initial: false }),
        antiKeyword: new StringField({ initial: "" }),
        customAbility: new StringField({ initial: "" })
      }),
      description: new HTMLField({ initial: "" })
    };
  }

  prepareDerivedData() {
    this.hitDisplay = `${this.hit}+`;
    this.woundDisplay = `${this.wound}+`;
    this.rendDisplay = this.rend > 0 ? `${this.rend}` : "-";
    this.rangeDisplay = this.weaponType === "melee" ? `${this.range}" (近戰)` : `${this.range}"`;

    const tags = [];
    if (this.abilities.critMortal) tags.push("暴擊(致命傷) Crit (Mortal)");
    if (this.abilities.critAutoWound) tags.push("暴擊(自動造傷) Crit (Auto-wound)");
    if (this.abilities.crit2Hits) tags.push("暴擊(2命中) Crit (2 Hits)");
    if (this.abilities.chargePlusDamage) tags.push("衝鋒(+1傷害) Charge (+1 Damage)");
    if (this.abilities.antiKeyword?.trim()) {
      tags.push(`反制-${this.abilities.antiKeyword.trim().toUpperCase()} (+1穿甲) Anti-${this.abilities.antiKeyword.trim()}`);
    }
    if (this.abilities.companion) tags.push("夥伴武器 Companion");
    if (this.abilities.shootInCombat) tags.push("近戰射擊 Shoot in Combat");
    if (this.abilities.customAbility?.trim()) {
      const custom = this.abilities.customAbility.trim();
      const lower = custom.toLowerCase();
      const isDup =
        (this.abilities.critMortal && /^crit\s*\(mortals?\)$/i.test(custom)) ||
        (this.abilities.critAutoWound && /^crit\s*\(auto[- ]?wounds?\)$/i.test(custom)) ||
        (this.abilities.crit2Hits && /^crit\s*\(2\s*hits?\)$/i.test(custom)) ||
        (this.abilities.chargePlusDamage && /^charge\s*\(\+1\s*damage\)$/i.test(custom)) ||
        (this.abilities.companion && lower === "companion") ||
        (this.abilities.shootInCombat && lower === "shoot in combat") ||
        (this.abilities.antiKeyword?.trim() && lower.startsWith("anti-"));
      if (!isDup) tags.push(custom);
    }
    this.abilityTags = tags;
  }
}

/**
 * DataModel for Warscroll Abilities, Regiment Abilities, and Enhancements.
 */
export class AbilityDataModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      category: new StringField({
        initial: "activated",
        choices: Object.keys(ABILITY_CATEGORIES)
      }),
      timing: new StringField({
        initial: "hero",
        choices: Object.keys(ABILITY_TIMINGS)
      }),
      timingDetail: new StringField({ initial: "" }),
      colorCode: new StringField({
        initial: "yellow",
        choices: Object.keys(ABILITY_COLORS)
      }),
      oncePer: new StringField({
        initial: "none",
        choices: Object.keys(ONCE_PER_OPTIONS)
      }),
      used: new BooleanField({ initial: false }),
      rollFormula: new StringField({ initial: "" }),
      targetRoll: new NumberField({ initial: 0, min: 0, max: 18, integer: true }),
      declare: new HTMLField({ initial: "" }),
      effect: new HTMLField({ initial: "" }),
      keywords: new ArrayField(new StringField({ blank: false }), { initial: [] })
    };
  }

  prepareDerivedData() {
    this.timingLabel = ABILITY_TIMINGS[this.timing]?.label ?? this.timing;
    this.categoryLabel = ABILITY_CATEGORIES[this.category] ?? this.category;
    this.colorHex = ABILITY_COLORS[this.colorCode]?.hex ?? "#262626";
    this.oncePerLabel = this.oncePer !== "none" ? ONCE_PER_OPTIONS[this.oncePer] : "";
  }
}

/**
 * DataModel for Spearhead Dual-Use Battle Tactic / Command Cards.
 */
export class TacticCardDataModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      cardNumber: new NumberField({ initial: 1, min: 1, integer: true }),
      vpValue: new NumberField({ initial: 1, min: 1, integer: true }),
      tacticTitle: new StringField({ initial: "" }),
      tacticText: new HTMLField({ initial: "" }),
      commandTitle: new StringField({ initial: "" }),
      commandTiming: new StringField({ initial: "" }),
      commandText: new HTMLField({ initial: "" })
    };
  }
}

/**
 * DataModel for Spearhead Realm Twist Cards.
 */
export class TwistCardDataModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      realm: new StringField({ initial: "aqshy", choices: ["aqshy", "ghyran"] }),
      underdogBonus: new StringField({ initial: "" }),
      effect: new HTMLField({ initial: "" })
    };
  }
}
