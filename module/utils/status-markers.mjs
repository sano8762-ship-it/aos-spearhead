import { SYSTEM_ID } from "../constants.mjs";

/**
 * Built-in Spearhead status effects / tokens registered into CONFIG.statusEffects.
 * Uses only Foundry VTT core icons/svg/* assets.
 */
export const SPEARHEAD_STATUS_EFFECTS = [
  {
    id: "aos-grudge-mark",
    name: "怨恨標記 (Grudge Mark)",
    img: "icons/svg/aura.svg",
    stackable: true,
    defaultTarget: "friendly",
    patterns: [/怨恨標記|怨恨印記|grudge\s*marks?/i]
  },
  {
    id: "aos-grudged",
    name: "被記恨 (Grudged)",
    img: "icons/svg/skull.svg",
    stackable: false,
    defaultTarget: "enemy",
    patterns: [/被記恨的單位|怨恨目標|grudged\s*unit/i]
  },
  {
    id: "aos-strike-first",
    name: "先攻 (Strike-first)",
    img: "icons/svg/upgrade.svg",
    stackable: false,
    defaultTarget: "friendly",
    patterns: [/獲得先攻|擁有先攻|strike[- ]?first/i]
  },
  {
    id: "aos-strike-last",
    name: "後攻 (Strike-last)",
    img: "icons/svg/downgrade.svg",
    stackable: false,
    defaultTarget: "enemy",
    patterns: [/獲得後攻|擁有後攻|strike[- ]?last/i]
  },
  {
    id: "aos-quarry",
    name: "獵物 (Quarry)",
    img: "icons/svg/eye.svg",
    stackable: false,
    defaultTarget: "enemy",
    patterns: [/成為獵物|敵方獵物|the\s*quarry|\bquarry\b/i]
  },
  {
    id: "aos-blot-toad",
    name: "斑點蟾蜍 (Blot Toad)",
    img: "icons/svg/poison.svg",
    stackable: false,
    defaultTarget: "enemy",
    patterns: [/斑點蟾蜍|blot\s*toad/i]
  },
  {
    id: "aos-trap-token",
    name: "陷阱標記 (Trap Token)",
    img: "icons/svg/trap.svg",
    stackable: false,
    defaultTarget: "enemy",
    patterns: [/陷阱標記|trap\s*token/i]
  },
  {
    id: "aos-relic-envoy",
    name: "聖物使者 (Relic Envoy)",
    img: "icons/svg/sun.svg",
    stackable: false,
    defaultTarget: "friendly",
    patterns: [/聖物使者|聖物信使|relic\s*envoy/i]
  },
  {
    id: "aos-blackpowder-squire",
    name: "黑火藥侍從 (Blackpowder Squire)",
    img: "icons/svg/explosion.svg",
    stackable: false,
    defaultTarget: "friendly",
    patterns: [/黑火藥侍從|blackpowder\s*squire/i]
  },
  {
    id: "aos-gong-carrier",
    name: "戰鑼手 (Gong Carrier)",
    img: "icons/svg/sound.svg",
    stackable: false,
    defaultTarget: "friendly",
    patterns: [/gong\s*carrier|敲響戰鑼/i]
  },
  {
    id: "aos-ward-5",
    name: "守護 5+ (Ward 5+)",
    img: "icons/svg/shield.svg",
    stackable: false,
    defaultTarget: "friendly",
    patterns: [/獲得守護\s*\(?5\+\)?|ward\s*\(?5\+\)?/i]
  },
  {
    id: "aos-disease",
    name: "瘟疫／疾病 (Diseased)",
    img: "icons/svg/biohazard.svg",
    stackable: false,
    defaultTarget: "enemy",
    patterns: [/疾病標記|瘟疫標記|受感染|diseased/i]
  },
  {
    id: "aos-marked",
    name: "已標記 (Marked)",
    img: "icons/svg/target.svg",
    stackable: true,
    defaultTarget: "any",
    patterns: [/給予.*標記|交給目標.*標記|標記.*單位|\bmarker\b|\btoken\b/i]
  }
];

export const STATUS_BY_ID = new Map(SPEARHEAD_STATUS_EFFECTS.map((s) => [s.id, s]));

/**
 * Register Spearhead status markers into Foundry VTT CONFIG.statusEffects.
 */
export function registerSpearheadStatusEffects() {
  if (!Array.isArray(CONFIG.statusEffects)) CONFIG.statusEffects = [];
  const existingIds = new Set(CONFIG.statusEffects.map((e) => e.id));
  for (const eff of SPEARHEAD_STATUS_EFFECTS) {
    if (!existingIds.has(eff.id)) {
      CONFIG.statusEffects.unshift({
        id: eff.id,
        name: eff.name,
        img: eff.img
      });
      existingIds.add(eff.id);
    }
  }
}

/**
 * Detect status markers that an ability card can apply.
 * Returns array of matching entries from SPEARHEAD_STATUS_EFFECTS (deduplicated).
 */
export function detectStatusMarkersFromAbility(item) {
  if (!item || item.type !== "ability") return [];
  const raw = [
    item.name || "",
    item.system?.declare || "",
    item.system?.effect || ""
  ]
    .join(" ")
    .replace(/<[^>]+>/g, " ");

  const matched = [];
  const seen = new Set();

  for (const eff of SPEARHEAD_STATUS_EFFECTS) {
    // Only use generic "aos-marked" fallback if no specific marker already matched
    if (eff.id === "aos-marked" && matched.length > 0) continue;
    if (eff.patterns.some((re) => re.test(raw))) {
      if (!seen.has(eff.id)) {
        seen.add(eff.id);
        matched.push(eff);
      }
    }
  }
  return matched;
}

function getBaseLabel(def) {
  return def.name.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

/**
 * Apply (or stack) a Spearhead status marker ActiveEffect on an Actor.
 */
export async function applyStatusMarker(actor, statusId, { sourceName = "", countDelta = 1 } = {}) {
  const def = STATUS_BY_ID.get(statusId);
  if (!actor || !def) return null;

  const existing = actor.effects.find((ef) => ef.statuses?.has(statusId));
  const base = getBaseLabel(def);

  if (existing) {
    if (def.stackable) {
      const prev = Number(existing.getFlag(SYSTEM_ID, "markerCount")) || 1;
      const next = Math.max(1, prev + countDelta);
      await existing.update({
        name: next > 1 ? `${base} ×${next}` : def.name,
        [`flags.${SYSTEM_ID}.markerCount`]: next,
        [`flags.${SYSTEM_ID}.sourceName`]: sourceName || existing.getFlag(SYSTEM_ID, "sourceName") || ""
      });
      return { actor, name: next > 1 ? `${base} ×${next}` : def.name, count: next, created: false };
    }
    return { actor, name: existing.name, count: 1, created: false, alreadyActive: true };
  }

  const count = Math.max(1, countDelta);
  const label = def.stackable && count > 1 ? `${base} ×${count}` : def.name;
  await actor.createEmbeddedDocuments("ActiveEffect", [
    {
      name: label,
      img: def.img,
      statuses: [statusId],
      description: sourceName ? `來源技能：${sourceName}` : def.name,
      flags: {
        [SYSTEM_ID]: {
          isSpearheadMarker: true,
          markerId: statusId,
          markerCount: count,
          sourceName
        }
      }
    }
  ]);
  return { actor, name: label, count, created: true };
}

/**
 * Decrement or remove a Spearhead status marker ActiveEffect from an Actor.
 */
export async function removeStatusMarker(actor, statusId, { decrementOnly = true } = {}) {
  if (!actor) return null;
  const existing = actor.effects.find((ef) => ef.statuses?.has(statusId));
  if (!existing) return null;

  const def = STATUS_BY_ID.get(statusId);
  const prev = Number(existing.getFlag(SYSTEM_ID, "markerCount")) || 1;
  if (decrementOnly && def?.stackable && prev > 1) {
    const next = prev - 1;
    const base = getBaseLabel(def);
    await existing.update({
      name: next > 1 ? `${base} ×${next}` : def.name,
      [`flags.${SYSTEM_ID}.markerCount`]: next
    });
    return { actor, name: next > 1 ? `${base} ×${next}` : def.name, count: next, removed: false };
  }

  const oldName = existing.name;
  await existing.delete();
  return { actor, name: oldName, count: 0, removed: true };
}

/**
 * Resolve target actors from current user targets, falling back to controlled tokens.
 */
export function resolveTargetActors() {
  const targeted = Array.from(game.user?.targets ?? [])
    .map((t) => t.actor)
    .filter(Boolean);
  if (targeted.length > 0) return { actors: [...new Set(targeted)], mode: "target" };

  const controlled = Array.from(canvas?.tokens?.controlled ?? [])
    .map((t) => t.actor)
    .filter(Boolean);
  if (controlled.length > 0) return { actors: [...new Set(controlled)], mode: "selected" };

  return { actors: [], mode: "none" };
}

/**
 * Bind click handlers for [data-aos-apply-marker] and [data-aos-remove-marker] inside chat cards.
 */
export function bindChatListeners(_message, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;

  root.querySelectorAll("[data-aos-apply-marker]").forEach((btn) => {
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      const statusId = btn.dataset.aosApplyMarker;
      const sourceName = btn.dataset.sourceName || "";
      const def = STATUS_BY_ID.get(statusId);
      if (!def) return;

      const { actors } = resolveTargetActors();
      if (!actors.length) {
        ui.notifications.warn("請先在畫布上「標記目標 (T)」或「選取」至少一個單位 Token，再點擊上狀態！");
        return;
      }

      const applied = [];
      for (const actor of actors) {
        if (!actor.isOwner) {
          ui.notifications.warn(`你沒有權限修改【${actor.name}】的狀態。`);
          continue;
        }
        const res = await applyStatusMarker(actor, statusId, { sourceName, countDelta: 1 });
        if (res) applied.push(`${actor.name}（${res.name}）`);
      }
      if (applied.length) {
        ui.notifications.info(`已附加狀態：${applied.join("、")}`);
      }
    });
  });

  root.querySelectorAll("[data-aos-remove-marker]").forEach((btn) => {
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      const statusId = btn.dataset.aosRemoveMarker;
      const { actors } = resolveTargetActors();
      if (!actors.length) {
        ui.notifications.warn("請先在畫布上「標記目標 (T)」或「選取」至少一個單位 Token，再點擊移除狀態！");
        return;
      }

      const removed = [];
      for (const actor of actors) {
        if (!actor.isOwner) {
          ui.notifications.warn(`你沒有權限修改【${actor.name}】的狀態。`);
          continue;
        }
        const res = await removeStatusMarker(actor, statusId, { decrementOnly: true });
        if (res) {
          removed.push(res.removed ? `${actor.name}（已移除）` : `${actor.name}（${res.name}）`);
        }
      }
      if (removed.length) {
        ui.notifications.info(`狀態更新：${removed.join("、")}`);
      } else {
        ui.notifications.warn("所選單位目前沒有該狀態。");
      }
    });
  });
}

export const StatusMarkers = {
  SPEARHEAD_STATUS_EFFECTS,
  STATUS_BY_ID,
  registerSpearheadStatusEffects,
  detectStatusMarkersFromAbility,
  applyStatusMarker,
  removeStatusMarker,
  resolveTargetActors,
  bindChatListeners
};
