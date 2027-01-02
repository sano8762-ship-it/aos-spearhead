/**
 * Pluggable Tactical AI Profile Registry (clean, generic archetype logic).
 *
 * Keeps the public system repo free of third-party IP while allowing specific
 * Spearhead regiments (loaded from private data packs) to use tailored tactical
 * doctrines via `forceKey` registration or automatic composition/trait detection.
 */
import { DataPackManager } from "../apps/datapack-manager.mjs";

const registry = new Map();

const hasRanged = (actor) =>
  (actor?.items || []).some((i) => i.type === "weapon" && i.system?.weaponType === "ranged");

const isHero = (actor) =>
  (actor?.system?.keywords || []).some((k) => /HERO|英雄/i.test(k));

const maxModelsOf = (actor) =>
  Math.max(1, Number(actor?.system?.models?.max ?? actor?.system?.models?.value ?? 1));

const maxHpOf = (actor) =>
  Math.max(1, Number(actor?.system?.health?.max ?? actor?.system?.health?.value ?? 1));

const isHordeScreen = (actor) => maxModelsOf(actor) >= 8 && !hasRanged(actor);
const isBruiser = (actor) => !isHero(actor) && !hasRanged(actor) && maxModelsOf(actor) >= 2 && maxModelsOf(actor) < 8 && maxHpOf(actor) >= 8;
const isRangedSniper = (actor) => hasRanged(actor);

/**
 * Default balanced Spearhead tactical AI profile.
 */
export const BALANCED_PROFILE = {
  id: "balanced",
  name: "通用均衡 AI",
  description: "前排先部署、遠程優先掩蔽、均衡搶點與保守衝鋒判定。",
  sortForDeployment(units) {
    const score = (actor) => {
      let rank = 0;
      if (hasRanged(actor)) rank += 200;
      if (isHero(actor) && maxModelsOf(actor) === 1) rank += 120;
      rank -= Math.min(80, maxHpOf(actor) * 2);
      rank -= Math.min(40, maxModelsOf(actor) * 3);
      return rank;
    };
    return [...units].sort((a, b) => score(a) - score(b));
  },
  coverBonusInches(actor) {
    return hasRanged(actor) ? 1.5 : 0;
  },
  maxChargeRoll(actor) {
    return isHero(actor) && maxModelsOf(actor) === 1 ? 10 : 12;
  },
  prioritizeHeroTargets(actor) {
    return false;
  },
  ambushCornerRule: null,
  objectiveHoldMargin: 0,
  reminderText(ctx) {
    return "";
  }
};

/**
 * Specialized Horde-Swarm + Ambush + Sniper Tactical AI Profile
 * (Automatically activates for swarm regiments featuring high-model screens,
 * corner ambush battle traits, and backline ranged/caster support.)
 */
export const SWARM_AMBUSH_PROFILE = {
  id: "swarm_ambush",
  name: "鼠潮伏擊特化 AI（Horde & Ambush）",
  description: "海量前排卡點掩護、遠程狙擊手強佔掩蔽專打英雄、支援單位後置保護、角落伏擊（距邊 6\" / 距敵 >9\"）提醒與積極肉盾衝鋒。",
  sortForDeployment(units) {
    const score = (actor) => {
      if (isHordeScreen(actor)) return -200 - maxModelsOf(actor); // 1) Swarm meatshields first!
      if (isBruiser(actor)) return -50 - maxHpOf(actor);           // 2) Heavy melee hammer
      if (isHero(actor) && !hasRanged(actor)) return 40;           // 3) Melee commander behind screens
      if (isRangedSniper(actor) && !isHero(actor)) return 140;     // 4) Non-hero ranged
      if (isRangedSniper(actor) && isHero(actor)) return 180;      // 5) Sniper hero safely in backline
      return 220;                                                  // 6) Fragile support caster last
    };
    return [...units].sort((a, b) => score(a) - score(b));
  },
  coverBonusInches(actor) {
    if (isRangedSniper(actor)) return 3.0; // Strongly prefer Cover for snipers
    if (isHero(actor)) return 1.5;
    return 0;
  },
  maxChargeRoll(actor) {
    if (isHordeScreen(actor)) return 11; // Swarm screens happily attempt long charges to tie up elites
    if (isRangedSniper(actor) || (isHero(actor) && maxHpOf(actor) <= 6)) return 7; // Protect fragile heroes/snipers
    return 9; // Bruisers wait for reasonable 9- or better charges
  },
  prioritizeHeroTargets(actor) {
    return isRangedSniper(actor); // Snipers assassinate enemy Heroes first!
  },
  ambushCornerRule: {
    maxCornerIn: 6,
    minEnemyIn: 9,
    lastRound: 3
  },
  objectiveHoldMargin: 2, // Swarm units stick firmly on contested objectives
  reminderText(ctx) {
    if (!ctx) return "";
    const round = Number(ctx.state?.round ?? 1);
    if (ctx.deploying) {
      return "鼠潮戰術：前排單位優先卡點並替後排射手／法師擋線；可留 1 隊預備單位於地下隧道伺機角落伏擊。";
    }
    if (ctx.phase?.id === "movement" && round <= 3) {
      return round === 3
        ? "⚠️ 第 3 輪伏擊期限：若仍有角落伏擊預備單位，必須在本輪結束前部署（距邊 6\" 內、距敵 > 9\"），否則視同摧毀！"
        : "伏擊提示：預備單位可在移動階段於任一戰場角落 6\" 內、距敵 > 9\" 突襲敵方後排目標點。";
    }
    if (ctx.phase?.id === "shooting") {
      return "射擊戰術：遠程狙擊優先鎖定敵方 HERO 或低血量目標。";
    }
    if (ctx.phase?.id === "charge") {
      return "衝鋒戰術：高模型肉盾積極卡住敵方主力；脆弱射手／英雄避開高風險遠距離衝鋒。";
    }
    return "";
  }
};

registry.set(BALANCED_PROFILE.id, BALANCED_PROFILE);
registry.set(SWARM_AMBUSH_PROFILE.id, SWARM_AMBUSH_PROFILE);

/** Optional explicit forceKey -> profileId mapping (can also be extended by external modules). */
const forceKeyOverrides = new Map();

export function registerFactionAIProfile(profile, forceKeys = []) {
  if (!profile?.id) return;
  registry.set(profile.id, profile);
  for (const fk of forceKeys) forceKeyOverrides.set(fk, profile.id);
}

export function listFactionAIProfiles() {
  return Array.from(registry.values());
}

export function getFactionAIProfileById(id) {
  return registry.get(id) || BALANCED_PROFILE;
}

/**
 * Automatically detect the best tactical AI profile for a given list of unit actors.
 * Uses only generic battle-trait timing/geometry heuristics and unit roles (no copyrighted text).
 */
export function resolveFactionAIProfile(units = [], overrideId = "auto") {
  if (overrideId && overrideId !== "auto" && registry.has(overrideId)) {
    return registry.get(overrideId);
  }
  if (!units.length) return BALANCED_PROFILE;

  const forceKey = units[0]?.system?.forceKey || "";
  if (forceKey && forceKeyOverrides.has(forceKey)) {
    return getFactionAIProfileById(forceKeyOverrides.get(forceKey));
  }

  // Heuristic check: corner ambush trait (9" enemy clearance + 6" corner/edge) OR heavy horde + ranged hero
  const force = forceKey ? DataPackManager.registeredForces?.get?.(forceKey) : null;
  const traitText = (force?.battleTraits || [])
    .map((t) => `${t.name || ""} ${t.effect || ""}`)
    .join(" ")
    .toLowerCase();
  const hasCornerAmbushTrait =
    /(corner|角落|tunnel|隧道|ambush|伏擊|gnawhole|噬洞)/.test(traitText) &&
    /9\s*["吋]/.test(traitText);

  const swarmCount = units.filter(isHordeScreen).length;
  const totalModels = units.reduce((sum, u) => sum + maxModelsOf(u), 0);
  const hasSniper = units.some(isRangedSniper);

  if (hasCornerAmbushTrait || (swarmCount >= 2 && totalModels >= 24 && hasSniper)) {
    return SWARM_AMBUSH_PROFILE;
  }

  return BALANCED_PROFILE;
}
