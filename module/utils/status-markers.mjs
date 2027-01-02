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
 * Physical battlefield token/indicator Actor cards that can be placed onto the Scene.
 * Clicking the spawn button creates/reuses a real Actor unit card (in the same folder)
 * and drops a Token onto the active Scene so players can drag and measure from it.
 */
export const BATTLEFIELD_TOKENS = [
  {
    id: "token-blot-toad",
    name: "【指示物】斑點蟾蜍 Blot Toad",
    img: `systems/${SYSTEM_ID}/assets/tokens/token-blot-toad.webp`,
    baseMm: 25,
    summary:
      "<p><strong>指示物規則（Blot Toad Token）：</strong>友方與敵方模型均可穿過本標記，但不能在其上結束移動；除使用指定本標記的技能外，無法成為攻擊或技能目標。</p><ul><li><strong>蟾蜍惡臭 (Toad Stink)：</strong>敵方單位位於本標記 <strong>1\"</strong> 內時，控制分數 -3。</li><li><strong>蟾蜍狂怒 (Toad Rage)：</strong>撕裂翼龍騎士位於本標記 <strong>3\"</strong> 內時，顎部攻擊穿甲 +1、攻擊次數 +1。</li><li><strong>末日印記 (Marked for Doom)：</strong>敵方位於本標記 <strong>3\"</strong> 內時，靈蜥星見者傷害擲骰 +1。</li></ul>",
    patterns: [/blot\s*toad|斑點蟾蜍|斑蟾|毒蟾/i]
  },
  {
    id: "token-gong-carrier",
    name: "【指示物】戰鑼手 Gong Carrier",
    img: `systems/${SYSTEM_ID}/assets/tokens/token-gong-carrier.webp`,
    baseMm: 25,
    summary:
      "<p><strong>指示物規則（Gong Carrier Token）：</strong>煉獄步兵團的戰鑼手標記。使用「敲響戰鑼 (Strike the Gongs)」時可將本標記從戰場移除，並使 D3 個陣亡模型返回單位。</p>",
    patterns: [/gong\s*carrier|敲響戰鑼/i]
  },
  {
    id: "token-trap",
    name: "【指示物】陷阱標記 Trap Token",
    img: `systems/${SYSTEM_ID}/assets/tokens/token-trap.webp`,
    baseMm: 25,
    summary:
      "<p><strong>指示物規則（Trap Token）：</strong>交給位於將領 12\" 內的敵方單位。每當該目標被選中使用移動或衝鋒能力時擲 1D6：若為 4+，該能力無效並移除本標記。</p>",
    patterns: [/trap\s*token|陷阱標記|陰險陷阱/i]
  },
  {
    id: "token-gnoblar",
    name: "【指示物】小地精／霜牙貓 Gnoblar / Frost Sabre",
    img: `systems/${SYSTEM_ID}/assets/tokens/token-gnoblar.webp`,
    baseMm: 25,
    summary:
      "<p><strong>指示物規則（Gnoblar / Frost Sabre Token）：</strong>只要捕人者仍有任何小地精或霜牙貓標記在戰場上，單位即獲得守護 (5+)。每次守護成功時移除 1 個標記。</p>",
    patterns: [/gnoblar.*標記|frost\s*sabre.*標記|保持價值|staying\s*useful/i]
  },
  {
    id: "token-relic-envoy",
    name: "【指示物】聖物使者 Relic Envoy",
    img: `systems/${SYSTEM_ID}/assets/tokens/token-relic-envoy.webp`,
    baseMm: 25,
    summary:
      "<p><strong>指示物規則（Relic Envoy Token）：</strong>持有本標記的友方單位近戰造傷擲骰 +1。若自由公會元帥被摧毀，將本標記從戰場上移除。</p>",
    patterns: [/relic\s*envoy|聖物使者|聖物信使/i]
  },
  {
    id: "token-blackpowder-squire",
    name: "【指示物】黑火藥侍從 Blackpowder Squire",
    img: `systems/${SYSTEM_ID}/assets/tokens/token-blackpowder-squire.webp`,
    baseMm: 25,
    summary:
      "<p><strong>指示物規則（Blackpowder Squire Token）：</strong>持有本標記時，該單位的遠程武器獲得近戰射擊 (Shoot in Combat)。</p>",
    patterns: [/blackpowder\s*squire|黑火藥侍從/i]
  },
  {
    id: "token-venomite-swarm",
    name: "【指示物】毒蟎蟲群 Venomite Swarm",
    img: `systems/${SYSTEM_ID}/assets/tokens/token-venomite-swarm.webp`,
    baseMm: 25,
    summary:
      "<p><strong>指示物規則（Venomite Swarm Token）：</strong>使用「毒蛇蟲群 (Venomite Swarm)」時若本標記在戰場上，擲 1D3：擲出 1 移除本標記；擲出 2+ 對目標造成等同點數的致命傷。</p>",
    patterns: [/venomite\s*swarm|毒蟎標記|毒蛇蟲群/i]
  },
  {
    id: "token-sun-acolyte",
    name: "【指示物】日輝侍僧 Sun Acolyte",
    img: `systems/${SYSTEM_ID}/assets/tokens/token-sun-acolyte.webp`,
    baseMm: 25,
    summary:
      "<p><strong>指示物規則（Sun Acolyte Token）：</strong>喬泰克後裔的乘員標記（共 3 名）。每擁有 1 名控制分數 +1；無標記時控制分數上限為 1。豁免擲出未修正 1 後可能移除標記。</p>",
    patterns: [/sun\s*acolyte|日輝侍僧|日輪侍僧/i]
  }
];

export const TOKEN_BY_ID = new Map(BATTLEFIELD_TOKENS.map((t) => [t.id, t]));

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

/**
 * Detect physical battlefield token Actor cards referenced by an ability.
 */
export function detectTokensFromAbility(item) {
  if (!item || item.type !== "ability") return [];
  const raw = [
    item.name || "",
    item.system?.declare || "",
    item.system?.effect || ""
  ]
    .join(" ")
    .replace(/<[^>]+>/g, " ");

  return BATTLEFIELD_TOKENS.filter((t) => t.patterns.some((re) => re.test(raw)));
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
      disabled: false,
      showIcon: globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON?.ALWAYS ?? 2,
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
 * Create (or reuse) a real Actor unit card for a battlefield token/indicator
 * and place a Token onto the active Scene near the owner actor (or viewport center).
 */
export async function spawnTokenActorAndPlace(tokenId, { ownerActor = null, faction = "", spearheadName = "" } = {}) {
  const def = TOKEN_BY_ID.get(tokenId);
  if (!def) return null;

  let actor = game.actors?.find(
    (a) => a.type === "unit" && a.getFlag(SYSTEM_ID, "tokenDefId") === tokenId
  );

  const sizeIn = Number(((def.baseMm || 25) / 25.4).toFixed(3));
  const presetKey = `${def.baseMm || 25}mm`;

  if (!actor) {
    actor = await Actor.create({
      name: def.name,
      type: "unit",
      img: def.img,
      folder: ownerActor?.folder?.id ?? null,
      system: {
        faction: faction || ownerActor?.system?.faction || "先鋒指示物 Token",
        spearheadName: spearheadName || ownerActor?.system?.spearheadName || "",
        move: 0,
        save: 0,
        ward: 0,
        control: 0,
        woundsPerModel: 1,
        models: { value: 1, max: 1 },
        health: { value: 1, max: 1 },
        base: {
          preset: presetKey,
          widthMm: def.baseMm || 25,
          heightMm: def.baseMm || 25,
          shape: "circle",
          showCombatRange: false,
          showCoherency: false,
          tokenRepresentsUnit: true
        },
        keywords: ["TOKEN", "MARKER"],
        notes: def.summary
      },
      prototypeToken: {
        name: def.name.replace(/^【指示物】\s*/, ""),
        texture: { src: def.img },
        width: sizeIn,
        height: sizeIn,
        displayName: CONST.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50,
        displayBars: CONST.TOKEN_DISPLAY_MODES?.NONE ?? 0,
        actorLink: false
      },
      flags: {
        [SYSTEM_ID]: {
          isBattlefieldToken: true,
          tokenDefId: tokenId
        }
      }
    });

    await actor.createEmbeddedDocuments("Item", [
      {
        name: `${def.name.replace(/^【指示物】\s*/, "")} — 指示物規則`,
        type: "ability",
        system: {
          category: "warscroll",
          timing: "passive",
          timingDetail: "被動 Passive",
          colorCode: "teal",
          oncePer: "none",
          declare: "",
          effect: def.summary
        }
      }
    ]);
  } else if (actor.img !== def.img || actor.system?.base?.preset !== presetKey) {
    await actor.update({
      img: def.img,
      "system.base.preset": presetKey,
      "system.base.widthMm": def.baseMm || 25,
      "system.base.heightMm": def.baseMm || 25,
      "system.base.shape": "circle",
      "prototypeToken.texture.src": def.img,
      "prototypeToken.width": sizeIn,
      "prototypeToken.height": sizeIn,
      "prototypeToken.displayBars": CONST.TOKEN_DISPLAY_MODES?.NONE ?? 0
    });
  }

  let placedToken = null;
  const scene = canvas?.scene;
  if (scene) {
    const ownerTok = ownerActor
      ? scene.tokens.find((t) => t.actorId === ownerActor.id)
      : canvas.tokens?.controlled?.[0]?.document;
    const gridPx = Number(scene.grid?.size) || 100;
    const px = ownerTok
      ? ownerTok.x + gridPx * 0.9
      : (scene.dimensions?.sceneX ?? 0) + (scene.dimensions?.sceneWidth ?? 800) / 2;
    const py = ownerTok
      ? ownerTok.y
      : (scene.dimensions?.sceneY ?? 0) + (scene.dimensions?.sceneHeight ?? 600) / 2;

    const tokenDoc = await actor.getTokenDocument({ x: px, y: py });
    const created = await scene.createEmbeddedDocuments("Token", [tokenDoc.toObject()]);
    placedToken = created?.[0] ?? null;
  }

  return { actor, placedToken, def };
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
 * Bind click handlers for [data-aos-apply-marker], [data-aos-remove-marker], and [data-aos-spawn-token] inside chat cards.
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

  root.querySelectorAll("[data-aos-spawn-token]").forEach((btn) => {
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      const tokenId = btn.dataset.aosSpawnToken;
      const ownerId = btn.dataset.ownerActorId || "";
      const ownerActor = ownerId ? game.actors?.get(ownerId) : null;
      const res = await spawnTokenActorAndPlace(tokenId, { ownerActor });
      if (res) {
        ui.notifications.info(
          res.placedToken
            ? `已建立指示物單位卡並放置於戰場：${res.def.name}`
            : `已建立指示物單位卡：${res.def.name}（可從右側角色列表拖入場上）`
        );
      }
    });
  });
}

export const StatusMarkers = {
  SPEARHEAD_STATUS_EFFECTS,
  STATUS_BY_ID,
  BATTLEFIELD_TOKENS,
  TOKEN_BY_ID,
  registerSpearheadStatusEffects,
  detectStatusMarkersFromAbility,
  detectTokensFromAbility,
  spawnTokenActorAndPlace,
  applyStatusMarker,
  removeStatusMarker,
  resolveTargetActors,
  bindChatListeners
};
