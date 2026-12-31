/**
 * Core mechanics constants, miniature base size presets, turn phases,
 * and generic placeholder deck slots (clean mechanics-only edition).
 * External companion modules or local JSON packs can register custom forces, battlepacks & card decks.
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

/** 7 Turn Phases with color-coded badges and quick phase reminders */
export const TURN_PHASES = [
  {
    id: "startOfTurn",
    label: "回合開始 Start of Turn",
    short: "回合開始",
    color: "#2b2b2b",
    icon: "fa-solid fa-hourglass-start",
    reminder: "結算標示為「回合開始（黑色）」的技能，系統已自動快照本回合初始目標點控制狀態。"
  },
  {
    id: "hero",
    label: "英雄階段 Hero Phase",
    short: "英雄 Hero",
    color: "#b8860b",
    icon: "fa-solid fa-crown",
    reminder: "發動「英雄階段（金黃）」技能、法術或祈禱（先鋒模式無解咒且無反噬），或打出英雄階段卡牌指揮。"
  },
  {
    id: "movement",
    label: "移動階段 Movement Phase",
    short: "移動 Move",
    color: "#5a626a",
    icon: "fa-solid fa-person-running",
    reminder: "非近戰單位可一般移動或奔跑(+D6\"，禁射擊/衝鋒)；近戰中單位可撤退(受 D3 致命傷，禁射擊/衝鋒)；已全滅增援單位可於友方領土且邊緣 6\" 內呼叫增援。"
  },
  {
    id: "shooting",
    label: "射擊階段 Shooting Phase",
    short: "射擊 Shoot",
    color: "#1d4e89",
    icon: "fa-solid fa-bullseye",
    reminder: "未奔跑/撤退且不在近戰中的單位可對射程內可見敵軍射擊（具 Shoot in Combat 者可射擊與其近戰之敵軍）。"
  },
  {
    id: "charge",
    label: "衝鋒階段 Charge Phase",
    short: "衝鋒 Charge",
    color: "#c85a17",
    icon: "fa-solid fa-bolt",
    reminder: "未奔跑/撤退且不在近戰中的單位擲 2D6\"，必須結束於可見敵軍 0.5\" 內才算衝鋒成功。"
  },
  {
    id: "combat",
    label: "近戰階段 Combat Phase",
    short: "近戰 Combat",
    color: "#8b1e1e",
    icon: "fa-solid fa-swords",
    reminder: "依「先攻 Strike-First ➔ 一般 ➔ 後攻 Strike-Last」順序，由當前行動方開始雙方交替挑選 1 支單位推進 3\" (Pile-in) 並揮砍所有近戰武器。"
  },
  {
    id: "endOfTurn",
    label: "回合結束 End of Turn",
    short: "回合結束",
    color: "#5b2c6f",
    icon: "fa-solid fa-flag-checkered",
    reminder: "結算「回合結束（暗紫）」技能 ➔ 判定目標點控制權 ➔ 點擊「自動結算目標計分」(+1/+1/+1 VP) 並結算達成的手牌戰術 (+1 VP)。"
  }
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
  battleTrait: "陣營戰鬥特質 (Battle Trait)",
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

export const STRIKE_ORDER_CHOICES = {
  normal: "一般順序 (Normal)",
  first: "⚡ 先攻 (Strike-First)",
  last: "🐢 後攻 (Strike-Last)"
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

/**
 * Default Battlepack definition (overridden/extended by companion packs with multiple seasonal battlepacks).
 */
export const DEFAULT_BATTLEPACKS = {
  standard: {
    id: "standard",
    label: "標準先鋒對戰包 (Standard Pack)",
    realms: [
      { id: "aqshy", label: "🔥 熔岩戰場 A (Volcanic)", theme: "orange", mapTheme: "aqshy" },
      { id: "ghyran", label: "🌿 翡翠戰場 B (Verdant)", theme: "green", mapTheme: "ghyran" }
    ],
    objectiveNames: {
      1: "目標點 #1 (西北祭壇 A)",
      2: "目標點 #2 (東北祭壇 B)",
      3: "目標點 #3 (中央中樞祭壇 C)",
      4: "目標點 #4 (西南祭壇 D)",
      5: "目標點 #5 (東南祭壇 E)"
    },
    tacticDeck: DEFAULT_TACTIC_DECK
  }
};

/**
 * Generic copyright-clean Traditional Chinese labels for tabletop wargame keywords.
 * Companion data packs may register additional faction-specific labels via registerKeywordTranslations().
 */
export const KEYWORD_ZH_MAP = {
  // Roles & Types
  HERO: "英雄",
  INFANTRY: "步兵",
  CAVALRY: "騎兵",
  MONSTER: "巨獸",
  "WAR MACHINE": "戰爭機器",
  FLY: "飛行",
  REINFORCEMENTS: "增援",
  CHAMPION: "隊長",
  MUSICIAN: "樂手",
  "STANDARD BEARER": "旗手",
  WIZARD: "巫師",
  PRIEST: "祭司",
  UNIQUE: "唯一",
  WARMASTER: "戰帥",
  BEAST: "野獸",
  SWARM: "蟲群",
  DAEMON: "惡魔",
  HUMAN: "人類",
  DUARDIN: "矮人",
  AELF: "精靈",
  VAMPIRE: "吸血鬼",
  GARGANT: "巨人",
  SKYVESSEL: "飛艇",
  GHOLEM: "魔像",
  // Grand Alliances (generic fantasy categories)
  ORDER: "秩序",
  CHAOS: "渾沌",
  DEATH: "死亡",
  DESTRUCTION: "毀滅",
  // Common Ability & Weapon Keywords
  CORE: "核心",
  MOVE: "移動",
  RUN: "奔跑",
  RETREAT: "撤退",
  CHARGE: "衝鋒",
  SHOOT: "射擊",
  FIGHT: "近戰",
  SPELL: "法術",
  PRAYER: "祈禱",
  RAMPAGE: "暴走",
  REACTION: "反應",
  PASSIVE: "被動",
  DEPLOY: "部署",
  WARD: "守護",
  COMPANION: "夥伴",
  "SHOOT IN COMBAT": "近戰射擊",
  "ANTI-INFANTRY": "反步兵",
  "ANTI-CAVALRY": "反騎兵",
  "ANTI-HERO": "反英雄",
  "ANTI-MONSTER": "反巨獸",
  "ANTI-CHARGE": "反衝鋒",
  "ANTI-FLY": "反飛行"
};

export const EXTRA_KEYWORD_ZH_MAP = {};

export function registerKeywordTranslations(map = {}) {
  for (const [k, v] of Object.entries(map || {})) {
    const key = String(k || "").trim().toUpperCase();
    const val = String(v || "").trim();
    if (key && val) EXTRA_KEYWORD_ZH_MAP[key] = val;
  }
}

export function formatKeywordZh(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  // If already contains CJK characters, return as-is
  if (/[\u4e00-\u9fff]/.test(s)) return s;
  const upper = s.toUpperCase();
  if (EXTRA_KEYWORD_ZH_MAP[upper]) return EXTRA_KEYWORD_ZH_MAP[upper];
  if (KEYWORD_ZH_MAP[upper]) return KEYWORD_ZH_MAP[upper];
  // Handle "WARD (5+)" or "WIZARD (1)" patterns
  const m = upper.match(/^([A-Z \-]+?)\s*\((.+)\)$/);
  if (m) {
    const base = EXTRA_KEYWORD_ZH_MAP[m[1].trim()] || KEYWORD_ZH_MAP[m[1].trim()];
    if (base) return `${base} (${m[2].trim()})`;
  }
  return s;
}

