import { BASE_PRESETS, MM_PER_INCH } from "../constants.mjs";

const {
  ArrayField,
  BooleanField,
  HTMLField,
  NumberField,
  SchemaField,
  StringField
} = foundry.data.fields;

/**
 * DataModel for an AoS 4e Spearhead Unit (Warscroll).
 * Supports both single-model tokens (monsters/heroes/individual troopers) and unit-wide tracking.
 */
export class UnitDataModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      faction: new StringField({ initial: "" }),
      spearheadName: new StringField({ initial: "" }),
      role: new StringField({ initial: "infantry" }),
      move: new NumberField({ required: true, initial: 5, min: 0, integer: false }),
      woundsPerModel: new NumberField({ required: true, initial: 2, min: 1, integer: true }),
      models: new SchemaField({
        value: new NumberField({ required: true, initial: 1, min: 0, integer: true }),
        max: new NumberField({ required: true, initial: 1, min: 1, integer: true })
      }),
      health: new SchemaField({
        value: new NumberField({ required: true, initial: 2, min: 0, integer: true }),
        max: new NumberField({ required: true, initial: 2, min: 1, integer: true })
      }),
      save: new NumberField({ required: true, initial: 4, min: 2, max: 7, integer: true }),
      control: new NumberField({ required: true, initial: 1, min: 0, integer: true }),
      ward: new NumberField({ required: true, initial: 0, min: 0, max: 6, integer: true }),
      isGeneral: new BooleanField({ initial: false }),
      isReinforcements: new BooleanField({ initial: false }),
      reinforcementUsed: new BooleanField({ initial: false }),
      regimentAbility: new StringField({ initial: "" }),
      enhancement: new StringField({ initial: "" }),
      forceKey: new StringField({ initial: "" }),
      side: new StringField({
        initial: "attacker",
        choices: ["attacker", "defender", "neutral"]
      }),
      turnState: new SchemaField({
        moved: new BooleanField({ initial: false }),
        ran: new BooleanField({ initial: false }),
        retreated: new BooleanField({ initial: false }),
        shot: new BooleanField({ initial: false }),
        charged: new BooleanField({ initial: false }),
        fought: new BooleanField({ initial: false }),
        strikeOrder: new StringField({
          initial: "normal",
          choices: ["normal", "first", "last"]
        }),
        controlBonus: new NumberField({ initial: 0, integer: true }),
        moveCapOverride: new NumberField({ initial: 0, min: 0, integer: false }),
        moveCapMode: new StringField({ initial: "" })
      }),
      base: new SchemaField({
        preset: new StringField({ initial: "32mm", choices: Object.keys(BASE_PRESETS) }),
        widthMm: new NumberField({ required: true, initial: 32, min: 10 }),
        heightMm: new NumberField({ required: true, initial: 32, min: 10 }),
        shape: new StringField({ initial: "circle", choices: ["circle", "oval"] }),
        showCombatRange: new BooleanField({ initial: false }),
        showCoherency: new BooleanField({ initial: false }),
        tokenRepresentsUnit: new BooleanField({ initial: true })
      }),
      keywords: new ArrayField(new StringField({ blank: false }), { initial: ["INFANTRY"] }),
      notes: new HTMLField({ initial: "" })
    };
  }

  prepareDerivedData() {
    // Sync mm dimensions if using a standard miniature base preset
    const preset = BASE_PRESETS[this.base.preset];
    if (preset && this.base.preset !== "custom") {
      this.base.widthMm = preset.widthMm;
      this.base.heightMm = preset.heightMm;
      this.base.shape = preset.shape;
    }

    // Derived base size in inches (1" = 25.4mm)
    this.baseWidthInches = Number((this.base.widthMm / MM_PER_INCH).toFixed(3));
    this.baseHeightInches = Number((this.base.heightMm / MM_PER_INCH).toFixed(3));

    // Derived display labels
    this.saveDisplay = this.save >= 7 ? "-" : `${this.save}+`;
    this.wardDisplay = !this.ward || this.ward < 2 ? "-" : `${this.ward}+`;

    // Derived single-drag Move Cap summary
    const capMode = this.turnState.moveCapMode || "";
    const capVal = Number(this.turnState.moveCapOverride || 0);
    this.hasMoveCapOverride = capVal > 0 || capMode === "freeDeploy";
    if (capMode === "freeDeploy") {
      this.activeMoveCapLabel = "增援自由部署 (1次不限距)";
    } else if (capVal > 0) {
      const prefix =
        capMode === "run"
          ? "奔跑"
          : capMode === "charge"
            ? "衝鋒"
            : capMode === "pileIn"
              ? "推進"
              : "上限";
      this.activeMoveCapLabel = `${prefix} ${Number(capVal.toFixed(2))}"`;
    } else {
      this.activeMoveCapLabel = `${this.move}"`;
    }

    // Derived total Control Score of living models
    const activeModels = Math.max(0, this.models.value);
    this.totalControlScore = activeModels > 0
      ? Math.max(0, activeModels * this.control + (this.turnState.controlBonus || 0))
      : 0;

    // Derived wound tracking summary
    this.expectedMaxHealth = Math.max(1, this.models.max * this.woundsPerModel);
    this.hasKeywordHero = this.keywords.some((k) => k.toUpperCase() === "HERO");
    this.hasKeywordFly = this.keywords.some((k) => k.toUpperCase() === "FLY");
  }
}

/**
 * DataModel for a Spearhead 6" diameter (3" radius) printed Objective Circle.
 */
export class ObjectiveDataModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      objectiveNumber: new NumberField({ required: true, initial: 1, min: 1, max: 10, integer: true }),
      realm: new StringField({ initial: "aqshy", choices: ["aqshy", "ghyran"] }),
      controlledBy: new StringField({
        initial: "none",
        choices: ["none", "attacker", "defender"]
      }),
      stickyControl: new BooleanField({ initial: true }),
      baseMm: new NumberField({ required: true, initial: 152.4, min: 25 }),
      contestRangeInches: new NumberField({ required: true, initial: 0, min: 0 }),
      notes: new HTMLField({ initial: "" })
    };
  }

  prepareDerivedData() {
    this.baseInches = Number((this.baseMm / MM_PER_INCH).toFixed(3));
    this.totalDiameterInches = Number((this.baseInches + this.contestRangeInches * 2).toFixed(3));
  }
}

/**
 * DataModel for a Spearhead Terrain Feature (Large or Small).
 */
export class TerrainDataModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      sizeCategory: new StringField({ initial: "large", choices: ["small", "large"] }),
      ownerSide: new StringField({ initial: "neutral", choices: ["attacker", "defender", "neutral"] }),
      cover: new BooleanField({ initial: true }),
      obscuring: new BooleanField({ initial: true }),
      unstable: new BooleanField({ initial: true }),
      widthInches: new NumberField({ required: true, initial: 6, min: 1 }),
      heightInches: new NumberField({ required: true, initial: 3.5, min: 1 }),
      notes: new HTMLField({ initial: "" })
    };
  }

  prepareDerivedData() {
    const traits = [];
    if (this.cover) traits.push("掩體 Cover (-1 Hit)");
    if (this.obscuring) traits.push("遮蔽 Obscuring");
    if (this.unstable) traits.push("不穩 Unstable (>1\")");
    this.traitsSummary = traits.join(" · ") || "一般地形";
  }
}
