/**
 * Core mechanics constants, miniature base size presets, turn phases,
 * and generic placeholder deck slots (clean mechanics-only edition).
 * External companion modules or local JSON packs can register custom forces & card decks.
 */

export const SYSTEM_ID = "aos-spearhead";

/** 1 inch = 25.4 millimeters */
export const MM_PER_INCH = 25.4;

/** Standard 30" × 22.4" skirmish wargame board dimensions in inches */
export const SPEARHEAD_BOARD = {
  widthInches: 30,
  heightInches: 22.4,
  pixelsPerInch: 100,
  objectiveBaseMm: 40,
  objectiveContestInches: 3,
  combatRangeInches: 3,
  coherencyInches: 0.5
};

/** Standard Miniature Base Sizes (Round & Oval in mm) */
export const BASE_PRESETS = {
  "25mm": { label: "25mm 圓形 (Round)", widthMm: 25, heightMm: 25, shape: "circle" },
  "28.5mm": { label: "28.5mm 圓形 (Round)", widthMm: 28.5, heightMm: 28.5, shape: "circle" },
  "32mm": { label: "32mm 圓形 (Round)", widthMm: 32, heightMm: 32, shape: "circle" },
  "40mm": { label: "40mm 圓形 (Round)", widthMm: 40, heightMm: 40, shape: "circle" },
  "50mm": { label: "50mm 圓形 (Round)", widthMm: 50, heightMm: 50, shape: "circle" },
  "60mm": { label: "60mm 圓形 (Round)", widthMm: 60, heightMm: 60, shape: "circle" },
  "80mm": { label: "80mm 圓形 (Round)", widthMm: 80, heightMm: 80, shape: "circle" },
  "100mm": { label: "100mm 圓形 (Round)", widthMm: 100, heightMm: 100, shape: "circle" },
  "130mm": { label: "130mm 圓形 (Round)", widthMm: 130, heightMm: 130, shape: "circle" },
  "160mm": { label: "160mm 圓形 (Round)", widthMm: 160, heightMm: 160, shape: "circle" },
  "60x35mm": { label: "60×35mm 橢圓騎兵 (Oval)", widthMm: 60, heightMm: 35, shape: "oval" },
  "75x42mm": { label: "75×42mm 橢圓騎兵 (Oval)", widthMm: 75, heightMm: 42, shape: "oval" },
  "90x52mm": { label: "90×52mm 橢圓重騎 (Oval)", widthMm: 90, heightMm: 52, shape: "oval" },
  "105x70mm": { label: "105×70mm 橢圓巨獸 (Oval)", widthMm: 105, heightMm: 70, shape: "oval" },
  "120x92mm": { label: "120×92mm 橢圓大型 (Oval)", widthMm: 120, heightMm: 92, shape: "oval" },
  "170x105mm": { label: "170×105mm 橢圓超大型 (Oval)", widthMm: 170, heightMm: 105, shape: "oval" },
  "custom": { label: "自訂尺寸 (Custom mm)", widthMm: 32, heightMm: 32, shape: "circle" }
};

/** 7 Turn Phases with color-coded badges */
export const TURN_PHASES = [
  { id: "startOfTurn", label: "回合開始 Start of Turn", short: "回合開始", color: "#2b2b2b", icon: "fa-solid fa-hourglass-start" },
  { id: "hero", label: "英雄階段 Hero Phase", short: "英雄 Hero", color: "#b8860b", icon: "fa-solid fa-crown" },
  { id: "movement", label: "移動階段 Movement Phase", short: "移動 Move", color: "#5a626a", icon: "fa-solid fa-person-running" },
  { id: "shooting", label: "射擊階段 Shooting Phase", short: "射擊 Shoot", color: "#1d4e89", icon: "fa-solid fa-bullseye" },
  { id: "charge", label: "衝鋒階段 Charge Phase", short: "衝鋒 Charge", color: "#c85a17", icon: "fa-solid fa-bolt" },
  { id: "combat", label: "近戰階段 Combat Phase", short: "近戰 Combat", color: "#8b1e1e", icon: "fa-solid fa-swords" },
  { id: "endOfTurn", label: "回合結束 End of Turn", short: "回合結束", color: "#5b2c6f", icon: "fa-solid fa-flag-checkered" }
];

export const ABILITY_TIMINGS = {
  passive: { label: "被動技能 Passive", defaultColor: "green" },
  deployment: { label: "部署階段 Deployment Phase", defaultColor: "black" },
  startOfRound: { label: "戰鬥輪次開始 Start of Battle Round", defaultColor: "black" },
  startOfTurn: { label: "回合開始 Start of Turn", defaultColor: "black" },
  hero: { label: "英雄階段 Hero Phase", defaultColor: "yellow" },
  movement: { label: "移動階段 Movement Phase", defaultColor: "grey" },
  shooting: { label: "射擊階段 Shooting Phase", defaultColor: "blue" },
  charge: { label: "衝鋒階段 Charge Phase", defaultColor: "orange" },
  combat: { label: "近戰階段 Combat Phase", defaultColor: "red" },
  endOfTurn: { label: "回合結束 End of Turn", defaultColor: "purple" },
  reaction: { label: "反應技能 Reaction", defaultColor: "green" }
};

export const ABILITY_COLORS = {
  black: { label: "黑色 (回合開始/部署 Black)", hex: "#262626" },
  yellow: { label: "金黃 (英雄階段 Hero)", hex: "#b5850b" },
  grey: { label: "鐵灰 (移動階段 Movement)", hex: "#5a636a" },
  blue: { label: "深藍 (射擊階段 Shooting)", hex: "#1b4d89" },
  orange: { label: "熾橘 (衝鋒階段 Charge)", hex: "#c75b12" },
  red: { label: "血紅 (近戰階段 Combat)", hex: "#8e1b1b" },
  purple: { label: "暗紫 (回合結束 End of Turn)", hex: "#5c2d72" },
  green: { label: "翠綠 (被動/防禦/反應 Passive)", hex: "#21683b" }
};

export const ABILITY_CATEGORIES = {
  passive: "單位被動 (Unit Passive)",
  activated: "單位主動技能 (Activated Ability)",
  regiment: "編隊技能 (Regiment Ability)",
  enhancement: "將領強化 (Enhancement)",
  core: "核心技能 (Core Ability)"
};

export const ONCE_PER_OPTIONS = {
  none: "無限制 (Unlimited)",
  phase: "每階段限一次 (Once Per Phase)",
  turn: "每回合限一次 (Once Per Turn)",
  round: "每戰鬥輪次限一次 (Once Per Battle Round)",
  battle: "每場戰鬥限一次 (Once Per Battle)"
};

/**
 * Generic copyright-clean placeholder Twist Decks.
 * Automatically overridden when a user loads a custom Data Pack module or JSON deck!
 */
export const DEFAULT_TWIST_DECKS = {
  aqshy: Array.from({ length: 6 }, (_, i) => ({
    id: `realm-a-${i + 1}`,
    name: `戰場環境轉折卡 A-#${i + 1} (Twist #${i + 1})`,
    realm: "aqshy",
    summary: "請對照實體轉折卡效果，或透過「資料包管理器」載入自用牌組資料包。"
  })),
  ghyran: Array.from({ length: 6 }, (_, i) => ({
    id: `realm-b-${i + 1}`,
    name: `戰場環境轉折卡 B-#${i + 1} (Twist #${i + 1})`,
    realm: "ghyran",
    summary: "請對照實體轉折卡效果，或透過「資料包管理器」載入自用牌組資料包。"
  }))
};

/**
 * Generic copyright-clean placeholder 12-Card Tactic/Command Deck.
 * Automatically overridden when a user loads a custom Data Pack module or JSON deck!
 */
export const DEFAULT_TACTIC_DECK = Array.from({ length: 12 }, (_, i) => ({
  id: `bt-${String(i + 1).padStart(2, "0")}`,
  number: i + 1,
  tacticTitle: `戰術計分卡 #${i + 1} (Battle Tactic #${i + 1})`,
  tacticText: "回合結束達成實體卡號對應之戰術條件時，點擊下方按鈕計分 (+1 VP)；或載入自用牌組資料包顯示完整文字。",
  commandTitle: `卡牌指揮技能 #${i + 1} (Command #${i + 1})`,
  commandTiming: "依實體卡牌指定階段",
  commandText: "棄置此手牌以發動下半部一次性指揮效果。"
}));
