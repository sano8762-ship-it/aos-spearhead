import { SPEARHEAD_BOARD, SYSTEM_ID, TURN_PHASES } from "../constants.mjs";
import { getPixelsPerInch } from "./measurement.mjs";
import { validateTokenPlacement } from "./deployment-validator.mjs";
import {
  evaluateUnitTerrainStatus,
  findRayFirstTerrainCollision,
  getTerrainWorldPolygon
} from "./terrain-geometry.mjs";

/**
 * Determine the single-drag movement allowance (in inches) for an Actor.
 * - Normal / Retreat: `actor.system.move`
 * - After Run (`performRun`): `actor.system.turnState.moveCapOverride` (Move + D6" or +6")
 * - After Charge (`performCharge`): `actor.system.turnState.moveCapOverride` (2D6")
 * - After Fight (`performFight`): `actor.system.turnState.moveCapOverride` (3" Pile-in)
 * - After Reinforcements (`callForReinforcements`): 1 free edge deployment (`mode === "freeDeploy"`)
 * - Objectives, Terrain, and Slain units (`health <= 0` or `models <= 0`) are never restricted.
 */
export function getUnitMoveAllowance(actor) {
  if (!actor || actor.type !== "unit" || actor.getFlag?.(SYSTEM_ID, "isBattlefieldToken")) {
    return { enforced: false, maxInches: Infinity, baseMove: 0, mode: "none", label: "" };
  }

  const baseMove = Math.max(0, Number(actor.system?.move ?? 0));
  const curHealth = Number(actor.system?.health?.value ?? 1);
  const curModels = Number(actor.system?.models?.value ?? 1);
  if (curHealth <= 0 || curModels <= 0) {
    return {
      enforced: false,
      maxInches: Infinity,
      baseMove,
      mode: "slain",
      label: "陣亡移出場外"
    };
  }

  const turnState = actor.system?.turnState || {};
  const override = Math.max(0, Number(turnState.moveCapOverride ?? 0));
  const mode = String(turnState.moveCapMode || "");

  if (mode === "freeDeploy") {
    return {
      enforced: false,
      isFreeDeploy: true,
      maxInches: baseMove,
      baseMove,
      mode: "freeDeploy",
      label: "增援自由部署"
    };
  }

  if (override > 0) {
    const modeTitle =
      mode === "run"
        ? "奔跑上限"
        : mode === "charge"
          ? "衝鋒上限"
          : mode === "pileIn"
            ? "推進上限"
            : "移動上限";
    return {
      enforced: true,
      maxInches: override,
      baseMove,
      mode: mode || "override",
      label: `${modeTitle} ${Number(override.toFixed(2))}"`
    };
  }

  if (mode === "retreat") {
    return {
      enforced: true,
      maxInches: baseMove,
      baseMove,
      mode: "retreat",
      label: `撤退上限 ${Number(baseMove.toFixed(2))}"`
    };
  }

  return {
    enforced: true,
    maxInches: baseMove,
    baseMove,
    mode: "move",
    label: `移動力 ${Number(baseMove.toFixed(2))}"`
  };
}

/**
 * Clamp a 2D movement segment `(anchorX, anchorY) -> (targetX, targetY)` to `budgetPx`,
 * computing integer-safe clamped coordinates (for FVTT v14 TokenPosition) AND the exact
 * Limit Ghost coordinates at `budgetPx` along the drag direction ray.
 */
export function clampSegmentToBudget({
  anchorX,
  anchorY,
  targetX,
  targetY,
  budgetPx,
  fallbackAngleRad = -Math.PI / 2
}) {
  const safeBudget = Math.max(0, Number(budgetPx) || 0);
  const dx = targetX - anchorX;
  const dy = targetY - anchorY;
  const rawDistPx = Math.hypot(dx, dy);

  let ux = Math.cos(fallbackAngleRad);
  let uy = Math.sin(fallbackAngleRad);
  let hasDirection = false;

  if (rawDistPx > 0.5) {
    ux = dx / rawDistPx;
    uy = dy / rawDistPx;
    hasDirection = true;
  }

  // Exact Limit Ghost top-left coordinate at distance === safeBudget along current drag ray
  const limitX = anchorX + ux * safeBudget;
  const limitY = anchorY + uy * safeBudget;

  if (safeBudget <= 0) {
    const rx = Math.round(anchorX);
    const ry = Math.round(anchorY);
    return {
      x: rx,
      y: ry,
      limitX: rx,
      limitY: ry,
      ux,
      uy,
      hasDirection,
      rawDistPx,
      clampedDistPx: 0,
      isClamped: rawDistPx > 0.5
    };
  }

  let x = Math.round(targetX);
  let y = Math.round(targetY);
  let isClamped = false;

  if (rawDistPx > safeBudget || Math.hypot(x - anchorX, y - anchorY) > safeBudget + 0.01) {
    isClamped = rawDistPx > safeBudget + 0.25;
    x = Math.round(limitX);
    y = Math.round(limitY);

    // Guarantee integer rounding never pushes distance > safeBudget
    if (Math.hypot(x - anchorX, y - anchorY) > safeBudget + 0.01) {
      const inwardBudget = Math.max(0, safeBudget - 0.75);
      x = Math.round(anchorX + ux * inwardBudget);
      y = Math.round(anchorY + uy * inwardBudget);
    }
  }

  return {
    x,
    y,
    limitX,
    limitY,
    ux,
    uy,
    hasDirection,
    rawDistPx,
    clampedDistPx: Math.hypot(x - anchorX, y - anchorY),
    isClamped
  };
}

/**
 * Clamp a sequence of movement waypoints `[{ x, y, ... }, ...]` starting from `(originX, originY)`
 * so the cumulative path length never exceeds `totalBudgetPx`.
 */
export function clampWaypointsToBudget(originX, originY, waypoints, totalBudgetPx) {
  if (!Array.isArray(waypoints) || waypoints.length === 0) return [];
  let rem = Math.max(0, Number(totalBudgetPx) || 0);
  let curX = originX;
  let curY = originY;
  const out = [];

  for (const wp of waypoints) {
    const tx = wp.x ?? curX;
    const ty = wp.y ?? curY;
    const seg = clampSegmentToBudget({
      anchorX: curX,
      anchorY: curY,
      targetX: tx,
      targetY: ty,
      budgetPx: rem
    });
    out.push({ ...wp, x: seg.x, y: seg.y });
    rem = Math.max(0, rem - seg.clampedDistPx);
    curX = seg.x;
    curY = seg.y;
    if (seg.isClamped || rem <= 0.5) break;
  }

  return out;
}

/**
 * Compute physical base center and radii `(rx, ry)` in pixels for a TokenDocument.
 * Falls back cleanly to half of the token's pixel box when baseMm is unset.
 */
export function getTokenBaseRadiiPx(tokenDoc, ppi) {
  const scene = tokenDoc?.parent;
  const gridSize = Number(scene?.grid?.size) || 100;
  const boxW = (Number(tokenDoc?.width) || 1) * gridSize;
  const boxH = (Number(tokenDoc?.height) || 1) * gridSize;
  const actor = tokenDoc?.actor;

  const widthMm = Number(actor?.system?.base?.widthMm ?? actor?.system?.baseMm ?? 0);
  const heightMm = Number(actor?.system?.base?.heightMm ?? actor?.system?.baseLengthMm ?? 0);
  const rx = widthMm > 0 && ppi > 0 ? (widthMm / 25.4 / 2) * ppi : boxW / 2;
  const ry = heightMm > 0 && ppi > 0 ? (heightMm / 25.4 / 2) * ppi : rx;
  return { rx, ry, boxW, boxH };
}

function getEffectiveRadiusAlongDir(rx, ry, nx, ny) {
  if (Math.abs(rx - ry) < 0.5) return rx;
  return Math.hypot(rx * nx, ry * ny);
}

/**
 * Iteratively resolve base-to-base collisions between a moving unit token and all
 * other living unit tokens on the scene (excluding objectives, terrain, slain models,
 * and battlefield marker tokens).
 */
export function resolveUnitCollision({
  movingDoc,
  origX,
  origY,
  targetX,
  targetY,
  otherDocs,
  ppi,
  maxIterations = 12
}) {
  const mover = getTokenBaseRadiiPx(movingDoc, ppi);
  let cx = targetX + mover.boxW / 2;
  let cy = targetY + mover.boxH / 2;
  const origCx = origX + mover.boxW / 2;
  const origCy = origY + mover.boxH / 2;

  const obstacles = [];
  for (const doc of otherDocs || []) {
    if (!doc || doc.id === movingDoc.id) continue;
    const act = doc.actor;
    if (!act || act.type !== "unit") continue;
    const hp = Number(act.system?.health?.value ?? 1);
    const models = Number(act.system?.models?.value ?? 1);
    if (hp <= 0 || models <= 0) continue;
    if (act.getFlag?.(SYSTEM_ID, "isBattlefieldToken")) continue;
    const r = getTokenBaseRadiiPx(doc, ppi);
    obstacles.push({
      id: doc.id,
      cx: doc.x + r.boxW / 2,
      cy: doc.y + r.boxH / 2,
      rx: r.rx,
      ry: r.ry
    });
  }

  let collided = false;
  for (let iter = 0; iter < maxIterations; iter++) {
    let anyPush = false;
    for (const obs of obstacles) {
      let dx = cx - obs.cx;
      let dy = cy - obs.cy;
      let dist = Math.hypot(dx, dy);

      let nx = 1;
      let ny = 0;
      if (dist > 0.01) {
        nx = dx / dist;
        ny = dy / dist;
      } else {
        // Exactly stacked: push back toward drag origin
        const bx = origCx - obs.cx;
        const by = origCy - obs.cy;
        const bLen = Math.hypot(bx, by);
        if (bLen > 0.01) {
          nx = bx / bLen;
          ny = by / bLen;
        }
      }

      const rMover = getEffectiveRadiusAlongDir(mover.rx, mover.ry, nx, ny);
      const rObs = getEffectiveRadiusAlongDir(obs.rx, obs.ry, nx, ny);
      const minDist = rMover + rObs + 0.5;

      if (dist < minDist) {
        const push = minDist - dist;
        cx += nx * push;
        cy += ny * push;
        collided = true;
        anyPush = true;
      }
    }
    if (!anyPush) break;
  }

  // Verify final position doesn't still overlap (e.g., tightly wedged)
  let stillOverlapping = false;
  for (const obs of obstacles) {
    const dx = cx - obs.cx;
    const dy = cy - obs.cy;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 0.01 ? dx / dist : 1;
    const ny = dist > 0.01 ? dy / dist : 0;
    const minDist =
      getEffectiveRadiusAlongDir(mover.rx, mover.ry, nx, ny) +
      getEffectiveRadiusAlongDir(obs.rx, obs.ry, nx, ny) -
      0.5;
    if (dist < minDist) {
      stillOverlapping = true;
      break;
    }
  }

  return {
    x: Math.round(cx - mover.boxW / 2),
    y: Math.round(cy - mover.boxH / 2),
    collided,
    stillOverlapping
  };
}

/**
 * Find the earliest point along ray `(anchorX, anchorY) -> (targetX, targetY)` where the moving
 * unit's base first touches any other living unit's base. Used to keep the Limit Ghost from
 * overlapping other models while showing the exact reachable distance along that ray.
 */
export function findRayFirstCollision({
  movingDoc,
  anchorX,
  anchorY,
  targetX,
  targetY,
  otherDocs,
  ppi
}) {
  const mover = getTokenBaseRadiiPx(movingDoc, ppi);
  const startCx = anchorX + mover.boxW / 2;
  const startCy = anchorY + mover.boxH / 2;
  const endCx = targetX + mover.boxW / 2;
  const endCy = targetY + mover.boxH / 2;
  const dx = endCx - startCx;
  const dy = endCy - startCy;
  const segLen = Math.hypot(dx, dy);

  if (segLen < 0.5) {
    return { x: targetX, y: targetY, cx: endCx, cy: endCy, blocked: false, distPx: segLen, t: 1 };
  }

  const ux = dx / segLen;
  const uy = dy / segLen;
  let bestT = 1;
  let blocked = false;
  let hitName = "";

  for (const doc of otherDocs || []) {
    if (!doc || doc.id === movingDoc.id) continue;
    const act = doc.actor;
    if (!act || act.type !== "unit") continue;
    const hp = Number(act.system?.health?.value ?? 1);
    const models = Number(act.system?.models?.value ?? 1);
    if (hp <= 0 || models <= 0) continue;
    if (act.getFlag?.(SYSTEM_ID, "isBattlefieldToken")) continue;

    const obs = getTokenBaseRadiiPx(doc, ppi);
    const obsCx = doc.x + obs.boxW / 2;
    const obsCy = doc.y + obs.boxH / 2;

    const rMover = getEffectiveRadiusAlongDir(mover.rx, mover.ry, ux, uy);
    const rObs = getEffectiveRadiusAlongDir(obs.rx, obs.ry, ux, uy);
    const minDist = rMover + rObs + 0.5;

    // Solve |(startCx + t*dx) - obsCx|^2 = minDist^2 for smallest t in [0, 1]
    const fx = startCx - obsCx;
    const fy = startCy - obsCy;
    const a = dx * dx + dy * dy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - minDist * minDist;

    // Already touching/overlapping at start: allow sliding sideways/away without locking at 0.00"
    if (c <= 0) {
      const distStart = Math.hypot(fx, fy);
      const distEnd = Math.hypot(endCx - obsCx, endCy - obsCy);
      if (distStart < minDist - 2.0 && distEnd < distStart - 1.5) {
        bestT = 0;
        blocked = true;
        hitName = act.name || "";
      }
      continue;
    }

    const disc = b * b - 4 * a * c;
    if (disc < 0) continue;
    const tHit = (-b - Math.sqrt(disc)) / (2 * a);
    if (tHit >= 0 && tHit < bestT) {
      bestT = tHit;
      blocked = true;
      hitName = act.name || "";
    }
  }

  // Also check exact rotated L-shape / rectangle terrain collision for non-flying units
  const kwText = (movingDoc?.actor?.system?.keywords || []).join(" ");
  const isFlying = /\bFLY\b|飛行/i.test(kwText);
  if (!isFlying) {
    const terrainDocs = (otherDocs || []).filter((d) => d && d.id !== movingDoc.id && d.actor?.type === "terrain");
    if (terrainDocs.length > 0) {
      const rMover = getEffectiveRadiusAlongDir(mover.rx, mover.ry, ux, uy);
      const tHit = findRayFirstTerrainCollision({
        startCx,
        startCy,
        endCx,
        endCy,
        baseRadiusPx: rMover,
        terrainDocs,
        ppi
      });
      if (tHit.blocked && tHit.t < bestT) {
        bestT = tHit.t;
        blocked = true;
        hitName = tHit.hitName || "地形";
      }
    }
  }

  const finalCx = startCx + dx * bestT;
  const finalCy = startCy + dy * bestT;
  return {
    x: finalCx - mover.boxW / 2,
    y: finalCy - mover.boxH / 2,
    cx: finalCx,
    cy: finalCy,
    blocked,
    hitName,
    distPx: segLen * bestT,
    t: bestT
  };
}

/**
 * Check a rigid-formation drag delta `(dx, dy)` across multiple moving tokens against all
 * stationary living unit tokens. Returns the earliest collision fraction `minT` in `[0, 1]`
 * so all co-moving squadmates stop together cleanly without collapsing onto each other.
 */
export function computeGroupRayCollision({ items, otherDocs, ppi }) {
  let minT = 1;
  let blocked = false;
  let blockerUnitName = "";
  let blockerDistPx = 0;

  for (const item of items) {
    const doc = item.doc;
    const act = doc?.actor;
    if (!act || act.type !== "unit") continue;
    if (act.getFlag?.(SYSTEM_ID, "isBattlefieldToken")) continue;
    if (Number(act.system?.health?.value ?? 1) <= 0 || Number(act.system?.models?.value ?? 1) <= 0) {
      continue;
    }
    const rayHit = findRayFirstCollision({
      movingDoc: doc,
      anchorX: item.anchorX,
      anchorY: item.anchorY,
      targetX: item.targetX,
      targetY: item.targetY,
      otherDocs,
      ppi
    });
    if (rayHit.blocked && rayHit.t < minT) {
      minT = rayHit.t;
      blocked = true;
      blockerUnitName = act.name || "";
      blockerDistPx = rayHit.distPx;
    }
  }

  return { t: minT, blocked, blockerUnitName, blockerDistPx };
}

/* ------------------------------------------------------------------ */
/*  PIXI v7 / v8 Compatible Dashed Geometry Drawing Helpers           */
/* ------------------------------------------------------------------ */

function strokeSegments(g, segments, width, color, alpha) {
  if (!segments.length) return;
  if (typeof g.lineStyle === "function") {
    g.lineStyle(width, color, alpha);
    for (const [x1, y1, x2, y2] of segments) {
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
    }
  } else if (typeof g.stroke === "function") {
    for (const [x1, y1, x2, y2] of segments) {
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
    }
    g.stroke({ width, color, alpha });
  }
}

function fillRotatedEllipse(g, cx, cy, rx, ry, rotRad, fillColor, fillAlpha) {
  if (fillAlpha <= 0) return;
  const steps = 48;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const poly = [];
  for (let i = 0; i < steps; i++) {
    const t = (2 * Math.PI * i) / steps;
    const lx = rx * Math.cos(t);
    const ly = ry * Math.sin(t);
    poly.push(cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR);
  }
  if (typeof g.beginFill === "function") {
    g.lineStyle(0);
    g.beginFill(fillColor, fillAlpha);
    g.drawPolygon(poly);
    g.endFill();
  } else if (typeof g.poly === "function") {
    g.poly(poly, true);
    g.fill({ color: fillColor, alpha: fillAlpha });
  }
}

function drawDashedRotatedEllipse(
  g,
  cx,
  cy,
  rx,
  ry,
  rotRad = 0,
  { dashCount = 28, duty = 0.62, width = 2.5, color = 0x38bdf8, alpha = 0.9 } = {}
) {
  if (rx <= 0 || ry <= 0) return;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  const segs = [];
  const stepAngle = (2 * Math.PI) / dashCount;

  for (let i = 0; i < dashCount; i++) {
    const a0 = i * stepAngle;
    const a1 = a0 + stepAngle * duty;
    const subSteps = 2;
    for (let s = 0; s < subSteps; s++) {
      const t0 = a0 + ((a1 - a0) * s) / subSteps;
      const t1 = a0 + ((a1 - a0) * (s + 1)) / subSteps;
      const lx0 = rx * Math.cos(t0);
      const ly0 = ry * Math.sin(t0);
      const lx1 = rx * Math.cos(t1);
      const ly1 = ry * Math.sin(t1);
      segs.push([
        cx + lx0 * cosR - ly0 * sinR,
        cy + lx0 * sinR + ly0 * cosR,
        cx + lx1 * cosR - ly1 * sinR,
        cy + lx1 * sinR + ly1 * cosR
      ]);
    }
  }
  strokeSegments(g, segs, width, color, alpha);
}

function drawDashedLine(
  g,
  x1,
  y1,
  x2,
  y2,
  { dashPx = 10, gapPx = 6, width = 2, color = 0x38bdf8, alpha = 0.85 } = {}
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len;
  const uy = dy / len;
  const segs = [];
  let pos = 0;
  while (pos < len) {
    const end = Math.min(len, pos + dashPx);
    segs.push([x1 + ux * pos, y1 + uy * pos, x1 + ux * end, y1 + uy * end]);
    pos += dashPx + gapPx;
  }
  strokeSegments(g, segs, width, color, alpha);
}

/* ------------------------------------------------------------------ */
/*  TokenMoveLimiter: Canvas Drag Clamping & Limit Ghost Manager      */
/* ------------------------------------------------------------------ */

export class TokenMoveLimiter {
  /** Local per-client override (null = follow world setting `enforceDragMoveLimit`) */
  static clientOverride = null;

  /** Active drag tracking states keyed by Token ID */
  static activeDrags = new Map();

  /** PIXI overlay container & per-token visual nodes */
  static _overlayContainer = null;
  static _visualNodes = new Map();

  /** Live Alt-key tracking for instant free-deployment bypass */
  static _altDown = false;
  static _lastToastAt = 0;

  /** Fallback batch drag IDs for FVTT v14 preUpdateToken calls */
  static _batchMovingIds = null;
  static _batchMovingIdsAt = 0;
  static _batchGroupResolvedAt = 0;

  static getActiveMovingIds(fallbackToken = null) {
    const ids = new Set();
    const controlled = globalThis.canvas?.tokens?.controlled;
    if (Array.isArray(controlled) && controlled.length > 0) {
      const fbId = fallbackToken?.id;
      const fbControlled = !fbId || controlled.some((t) => t?.id === fbId);
      if (fbControlled) {
        for (const t of controlled) {
          if (t?.id) ids.add(t.id);
        }
      }
    }
    for (const id of TokenMoveLimiter.activeDrags.keys()) {
      ids.add(id);
    }
    if (
      TokenMoveLimiter._batchMovingIds instanceof Set &&
      Date.now() - TokenMoveLimiter._batchMovingIdsAt < 2000
    ) {
      for (const id of TokenMoveLimiter._batchMovingIds) {
        ids.add(id);
      }
    }
    if (fallbackToken?.id) ids.add(fallbackToken.id);
    return ids;
  }

  static isEnforced() {
    if (TokenMoveLimiter.clientOverride !== null) {
      return Boolean(TokenMoveLimiter.clientOverride);
    }
    if (globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.enforceDragMoveLimit`)) {
      return Boolean(game.settings.get(SYSTEM_ID, "enforceDragMoveLimit"));
    }
    return true;
  }

  static async toggleEnforcement() {
    const next = !TokenMoveLimiter.isEnforced();
    if (globalThis.game?.user?.isGM && globalThis.game?.settings?.settings?.has(`${SYSTEM_ID}.enforceDragMoveLimit`)) {
      TokenMoveLimiter.clientOverride = null;
      await game.settings.set(SYSTEM_ID, "enforceDragMoveLimit", next);
    } else {
      TokenMoveLimiter.clientOverride = next;
    }
    ui.notifications?.info(
      next
        ? "🔒 已開啟「拖曳移動力上限鎖定 ＆ 極限距離虛影」（按住 Alt 拖曳可暫時自由擺放）"
        : "🔓 已暫時關閉移動力硬性鎖定（戰前自由部署模式，拖曳時仍顯示移動力虛影參考）"
    );
    return next;
  }

  static isAltBypass(event = null) {
    if (event?.altKey || event?.nativeEvent?.altKey || event?.originalEvent?.altKey) {
      return true;
    }
    if (TokenMoveLimiter._altDown) return true;
    try {
      if (globalThis.game?.keyboard?.isModifierActive?.("Alt")) return true;
    } catch (_) {
      /* ignore */
    }
    return false;
  }

  static registerHooks() {
    // Track Alt modifier in browser window so `_getDragWaypointPosition` always knows if Alt is held
    if (typeof globalThis.addEventListener === "function") {
      globalThis.addEventListener("keydown", (ev) => {
        if (ev.key === "Alt") TokenMoveLimiter._altDown = true;
      });
      globalThis.addEventListener("keyup", (ev) => {
        if (ev.key === "Alt") TokenMoveLimiter._altDown = false;
      });
      globalThis.addEventListener("blur", () => {
        TokenMoveLimiter._altDown = false;
        TokenMoveLimiter.clearAllDragVisuals();
      });
      globalThis.addEventListener("pointerup", () => {
        // Safety cleanup slightly after pointer release in case a drag cancel hook was skipped
        setTimeout(() => {
          const anyDragging = Array.from(TokenMoveLimiter.activeDrags.values()).some(
            (st) => st.token?.isDragged
          );
          if (!anyDragging && TokenMoveLimiter.activeDrags.size > 0) {
            TokenMoveLimiter.clearAllDragVisuals();
          }
        }, 120);
      });
    }

    // Preview clone fallback hook: ensures any preview clone also updates/clamps smoothly
    Hooks.on("refreshToken", (token) => {
      if (!token?.isPreview) return;
      const orig = token._original || globalThis.canvas?.tokens?.get(token.id);
      if (!orig || orig.actor?.type !== "unit") return;
      TokenMoveLimiter.handlePreviewRefresh(orig, token);
    });

    // A wall turns only when rotated on purpose, never to face the direction it was dragged
    Hooks.on("preMoveToken", (tokenDoc, movement) => {
      if (tokenDoc.actor?.type === "terrain") movement.autoRotate = false;
    });

    // Hard Document-level Movement Clamp (`preUpdateToken`)
    Hooks.on("preUpdateToken", (tokenDoc, changed, options, userId) => {
      if (userId && globalThis.game?.user?.id && userId !== game.user.id) return;
      const actor = tokenDoc.actor;
      // Alt skips unit movement limits only; terrain keeps its deployment-phase and lock checks
      if (options?.aosBypassMoveLimit && actor?.type !== "terrain") return;

      const hasTransform =
        changed.x !== undefined || changed.y !== undefined || changed.rotation !== undefined;
      if (!hasTransform) return;

      // Terrain tokens: controllable during Deployment phase until locked for the game
      if (actor?.type === "terrain") {
        if (globalThis.game?.user?.isGM) return;
        if (TokenMoveLimiter.isTerrainLocked(tokenDoc.parent)) {
          delete changed.x;
          delete changed.y;
          delete changed.rotation;
          TokenMoveLimiter.notifyTerrainLockedOnce("🔒 本場地形已鎖定，無法再變更位置！（需等本場結束至下一場部署階段才能調整）");
          return false;
        }
        if (!TokenMoveLimiter.isDeploymentPhase(tokenDoc.parent)) {
          delete changed.x;
          delete changed.y;
          delete changed.rotation;
          TokenMoveLimiter.notifyTerrainLockedOnce("🚫 僅限「部署階段」可移動或旋轉地形！");
          return false;
        }
        return;
      }

      if (changed.x === undefined && changed.y === undefined) return;

      const allowance = getUnitMoveAllowance(actor);

      // 0) Reinforcement / Special Reinforcement placement validation
      if (allowance.isFreeDeploy) {
        const ruleId = actor.getFlag?.(SYSTEM_ID, "deployRule") || "standard_reinforce";
        if (!TokenMoveLimiter.isAltBypass() && tokenDoc.parent?.tokens) {
          const otherDocs = Array.from(tokenDoc.parent.tokens.values());
          const deployMode = TokenMoveLimiter.getCurrentDeploymentMode(tokenDoc.parent);
          const check = validateTokenPlacement({
            tokenDoc,
            destX: changed.x ?? tokenDoc.x,
            destY: changed.y ?? tokenDoc.y,
            ruleId,
            deploymentMode: deployMode,
            otherDocs
          });
          if (!check.ok) {
            delete changed.x;
            delete changed.y;
            TokenMoveLimiter.notifyIllegalDeployOnce(actor.name, check.rule.label, check.reasons);
            return false;
          }
        }
        // Legal placement: consume one-time reinforcement flag
        queueMicrotask(() => {
          actor?.update?.({
            "system.turnState.moveCapMode": "",
            [`flags.${SYSTEM_ID}.-=deployRule`]: null
          });
        });
        return;
      }

      // 0b) Deployment-phase friendly territory enforcement (before Battle Round 1 starts or phaseId === "deploy")
      if (
        actor?.type === "unit" &&
        !actor.getFlag?.(SYSTEM_ID, "isBattlefieldToken") &&
        !TokenMoveLimiter.isAltBypass() &&
        TokenMoveLimiter.isDeploymentPhase(tokenDoc.parent)
      ) {
        const otherDocs = Array.from(tokenDoc.parent?.tokens?.values?.() ?? []);
        const deployMode = TokenMoveLimiter.getCurrentDeploymentMode(tokenDoc.parent);
        const check = validateTokenPlacement({
          tokenDoc,
          destX: changed.x ?? tokenDoc.x,
          destY: changed.y ?? tokenDoc.y,
          ruleId: "deploy_phase",
          deploymentMode: deployMode,
          otherDocs
        });
        if (!check.ok) {
          delete changed.x;
          delete changed.y;
          TokenMoveLimiter.notifyIllegalDeployOnce(actor.name, check.rule.label, check.reasons);
          return false;
        }
      }

      const ppi = getPixelsPerInch(tokenDoc.parent);
      const maxMovePx = allowance.maxInches * ppi;
      const origX = tokenDoc.x;
      const origY = tokenDoc.y;
      let destX = changed.x ?? origX;
      let destY = changed.y ?? origY;

      // 1) Movement budget clamp (when enforced)
      const enforceMoveCap = allowance.enforced && TokenMoveLimiter.isEnforced() && !TokenMoveLimiter.isAltBypass();
      if (enforceMoveCap) {
        const distPx = Math.hypot(destX - origX, destY - origY);
        if (distPx > maxMovePx + 0.75) {
          const clamped = clampSegmentToBudget({
            anchorX: origX,
            anchorY: origY,
            targetX: destX,
            targetY: destY,
            budgetPx: maxMovePx
          });
          destX = clamped.x;
          destY = clamped.y;
          changed.x = destX;
          changed.y = destY;
          TokenMoveLimiter.notifyClampedOnce(actor.name, allowance.label);
        }
      }

      // 2) Unit-to-unit base collision push-out (always on unless holding Alt, slain, or marker token)
      const shouldCollide =
        actor?.type === "unit" &&
        !actor.getFlag?.(SYSTEM_ID, "isBattlefieldToken") &&
        Number(actor.system?.health?.value ?? 1) > 0 &&
        Number(actor.system?.models?.value ?? 1) > 0 &&
        !TokenMoveLimiter.isAltBypass();

      const groupAlreadyResolved =
        Boolean(options?.aosGroupCollisionResolved) ||
        (TokenMoveLimiter._batchGroupResolvedAt > 0 &&
          Date.now() - TokenMoveLimiter._batchGroupResolvedAt < 2000 &&
          TokenMoveLimiter._batchMovingIds?.has?.(tokenDoc.id));

      if (shouldCollide && !groupAlreadyResolved && tokenDoc.parent?.tokens) {
        const movingIds = options?.aosMovingIds instanceof Set
          ? options.aosMovingIds
          : TokenMoveLimiter.getActiveMovingIds(tokenDoc);
        const otherDocs = Array.from(tokenDoc.parent.tokens.values()).filter(
          (doc) => doc.id !== tokenDoc.id && !movingIds.has(doc.id)
        );
        const rayHit = findRayFirstCollision({
          movingDoc: tokenDoc,
          anchorX: origX,
          anchorY: origY,
          targetX: destX,
          targetY: destY,
          otherDocs,
          ppi
        });

        if (rayHit.blocked) {
          changed.x = Math.round(rayHit.x);
          changed.y = Math.round(rayHit.y);
          const distIn = (rayHit.distPx / ppi).toFixed(2);
          TokenMoveLimiter.notifyCollisionOnce(actor.name, distIn);
        }
      }
    });

    Hooks.on("updateToken", (tokenDoc, changed) => {
      TokenMoveLimiter.clearTokenDragVisual(tokenDoc.id);
      if (tokenDoc.actor?.type === "terrain" && (changed?.locked || tokenDoc.locked)) {
        tokenDoc.object?.release?.();
      }
    });

    Hooks.on("moveToken", (tokenDoc) => {
      TokenMoveLimiter.clearTokenDragVisual(tokenDoc.id);
    });

    Hooks.on("canvasTearDown", () => {
      TokenMoveLimiter.destroyOverlay();
    });
  }

  static getCurrentDeploymentMode(scene) {
    try {
      const table = globalThis.game?.aosSpearhead?.getActiveTableState?.(scene);
      if (table?.deployment === "diagonal") return "diagonal";
      const tables = globalThis.game?.settings?.get?.(SYSTEM_ID, "tablesConfig");
      const activeId = globalThis.game?.user?.getFlag?.(SYSTEM_ID, "activeTableId") || "table_1";
      const st = tables?.states?.[activeId];
      if (st?.deployment === "diagonal") return "diagonal";
    } catch (_) {
      /* ignore */
    }
    return "horizontal";
  }

  static getTableBattleState(scene) {
    try {
      const states = globalThis.game?.settings?.get?.(SYSTEM_ID, "battleStatesByTable") || {};
      const cfg = globalThis.game?.settings?.get?.(SYSTEM_ID, "tablesConfig");
      let tid = "";
      if (scene?.id && cfg?.tables) {
        for (const [id, t] of Object.entries(cfg.tables)) {
          if (t?.sceneId === scene.id) {
            tid = id;
            break;
          }
        }
      }
      if (!tid && scene?.flags?.[SYSTEM_ID]?.tableId) {
        tid = scene.flags[SYSTEM_ID].tableId;
      }
      if (!tid) {
        tid = globalThis.game?.user?.getFlag?.(SYSTEM_ID, "activeTableId") || "table-1";
      }
      return states[tid] || states["table-1"] || null;
    } catch (_) {
      return null;
    }
  }

  static isTerrainLocked(scene) {
    return Boolean(TokenMoveLimiter.getTableBattleState(scene)?.terrainLocked);
  }

  static isDeploymentPhase(scene) {
    try {
      const st = TokenMoveLimiter.getTableBattleState(scene);
      if (!st) return true;
      const curPhase = TURN_PHASES[st.phaseIndex ?? 0];
      if (curPhase?.id === "deploy" || st.round === 0) return true;
      // Round 1, Turn 1, Start phase before any twist card is drawn counts as pre-game deployment
      if ((st.round ?? 1) === 1 && (st.turnInRound ?? 1) === 1 && (st.phaseIndex ?? 0) === 0 && !st.activeTwist) {
        return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  static notifyTerrainLockedOnce(message) {
    const now = Date.now();
    if (now - TokenMoveLimiter._lastToastAt < 1800) return;
    TokenMoveLimiter._lastToastAt = now;
    ui.notifications?.warn(message);
  }

  static notifyIllegalDeployOnce(unitName, ruleLabel, reasons = []) {
    const now = Date.now();
    if (now - TokenMoveLimiter._lastToastAt < 1800) return;
    TokenMoveLimiter._lastToastAt = now;
    const detail = reasons.length ? `：${reasons.join("；")}` : "";
    ui.notifications?.warn(`🚫 【${unitName}】不合規放置（${ruleLabel}）${detail}（按住 Alt 可暫時忽略）`);
  }

  static notifyCollisionOnce(unitName, distIn = "") {
    const now = Date.now();
    if (now - TokenMoveLimiter._lastToastAt < 1800) return;
    TokenMoveLimiter._lastToastAt = now;
    const dStr = distIn ? `，已停在極限距離 ${distIn}"` : "，已停在碰撞邊緣";
    ui.notifications?.warn(`🧱 【${unitName}】前方底盤碰撞阻擋${dStr}（按住 Alt 可暫時忽略碰撞）。`);
  }

  static notifyClampedOnce(unitName, label) {
    const now = Date.now();
    if (now - TokenMoveLimiter._lastToastAt < 1800) return;
    TokenMoveLimiter._lastToastAt = now;
    globalThis.ui?.notifications?.info(
      `【${unitName}】單次拖曳已限制於極限距離（${label}）！若需戰前自由擺放請按住 Alt 拖曳。`
    );
  }

  static startTokenDrag(token) {
    if (!token || token.actor?.type !== "unit") return;
    const originX = token.document.x;
    const originY = token.document.y;
    const allowance = getUnitMoveAllowance(token.actor);
    const ppi = getPixelsPerInch(token.document.parent);
    const maxMovePx = Number.isFinite(allowance.maxInches)
      ? allowance.maxInches * ppi
      : allowance.baseMove * ppi;

    const dragState = {
      token,
      originX,
      originY,
      lastAngleRad: ((token.document.rotation || 0) * Math.PI) / 180 - Math.PI / 2,
      updatedByWaypoint: false
    };
    TokenMoveLimiter.activeDrags.set(token.id, dragState);

    const initSeg = clampSegmentToBudget({
      anchorX: originX,
      anchorY: originY,
      targetX: originX,
      targetY: originY,
      budgetPx: maxMovePx,
      fallbackAngleRad: dragState.lastAngleRad
    });

    TokenMoveLimiter.renderDragGhost(token, {
      originX,
      originY,
      anchorX: originX,
      anchorY: originY,
      rawX: originX,
      rawY: originY,
      clampedX: originX,
      clampedY: originY,
      limitX: initSeg.limitX,
      limitY: initSeg.limitY,
      isClamped: false,
      isUnlocked: !allowance.enforced || !TokenMoveLimiter.isEnforced() || TokenMoveLimiter.isAltBypass(),
      maxMovePx,
      remPx: maxMovePx,
      ppi,
      allowance
    });
  }

  /**
   * Compute spent movement budget and the effective leg anchor for multi-waypoint dragging in FVTT v14.
   *
   * CRITICAL: In FVTT v14, `_getDragWaypointPosition(current, changes, options)` may pass the
   * previously clamped destination as `current` on subsequent mouse-move frames of a single drag.
   * We MUST NOT treat that clamped point as "spent" distance, or the remaining budget collapses to 0
   * and locks the token so the player can never drag it back toward the origin!
   * Only explicitly committed prior waypoints (strictly before the active dragging leg) consume budget.
   */
  static resolveDragLegAnchor(token, originX, originY, currentX, currentY) {
    const uid = globalThis.game?.user?.id;
    const planned = uid ? token._plannedMovement?.[uid] : null;
    const historyWaypoints = planned?.waypoints || planned?.pending?.waypoints;

    if (Array.isArray(historyWaypoints) && historyWaypoints.length >= 2) {
      // Only waypoints marked `explicit` (user-pinned via Shift/Right-Click) or strictly before the
      // last non-explicit active tail count as confirmed spent legs.
      const lastIdx = historyWaypoints.length - 1;
      let spentPx = 0;
      let px = originX;
      let py = originY;
      for (let i = 0; i < lastIdx; i++) {
        const wp = historyWaypoints[i];
        if (wp.x === undefined || wp.y === undefined) continue;
        if (wp.explicit === false) continue;
        if (Math.hypot(wp.x - originX, wp.y - originY) < 1) continue;
        spentPx += Math.hypot(wp.x - px, wp.y - py);
        px = wp.x;
        py = wp.y;
      }
      return { anchorX: px, anchorY: py, spentPx };
    }

    // Standard single-segment drag: always measure from the drag origin so the player can
    // smoothly pull the token back inside its Move circle (all the way to 0.00") at any time!
    return { anchorX: originX, anchorY: originY, spentPx: 0 };
  }

  /**
   * Backwards-compatible wrapper used by existing checks.
   */
  static computeSpentBudgetToAnchor(token, originX, originY, anchorX, anchorY) {
    return TokenMoveLimiter.resolveDragLegAnchor(token, originX, originY, anchorX, anchorY).spentPx;
  }

  /**
   * Core waypoint interceptor called from `AosToken#_getDragWaypointPosition`.
   */
  static processDragWaypoint(token, current, pos, event = null) {
    if (!token || token.actor?.type !== "unit") return pos;

    let dragState = TokenMoveLimiter.activeDrags.get(token.id);
    if (!dragState) {
      TokenMoveLimiter.startTokenDrag(token);
      dragState = TokenMoveLimiter.activeDrags.get(token.id);
    }

    const originX = dragState?.originX ?? token.document.x;
    const originY = dragState?.originY ?? token.document.y;
    const currentX = current?.x ?? originX;
    const currentY = current?.y ?? originY;
    const rawX = pos.x ?? currentX;
    const rawY = pos.y ?? currentY;

    const allowance = getUnitMoveAllowance(token.actor);
    const ppi = getPixelsPerInch(token.document.parent);
    const refInches = Number.isFinite(allowance.maxInches) ? allowance.maxInches : allowance.baseMove;
    const maxMovePx = refInches * ppi;

    const { anchorX, anchorY, spentPx } = TokenMoveLimiter.resolveDragLegAnchor(
      token,
      originX,
      originY,
      currentX,
      currentY
    );
    const remPx = Math.max(0, maxMovePx - spentPx);

    if (Math.hypot(rawX - anchorX, rawY - anchorY) > 1 && dragState) {
      dragState.lastAngleRad = Math.atan2(rawY - anchorY, rawX - anchorX);
    }

    const isUnlocked =
      !allowance.enforced || !TokenMoveLimiter.isEnforced() || TokenMoveLimiter.isAltBypass(event);

    const seg = clampSegmentToBudget({
      anchorX,
      anchorY,
      targetX: rawX,
      targetY: rawY,
      budgetPx: remPx,
      fallbackAngleRad: dragState?.lastAngleRad ?? -Math.PI / 2
    });

    const preCollideX = isUnlocked ? Math.round(rawX) : seg.x;
    const preCollideY = isUnlocked ? Math.round(rawY) : seg.y;
    let finalX = preCollideX;
    let finalY = preCollideY;

    if (!isUnlocked && token.document?.parent?.tokens) {
      const shouldCollide =
        token.actor?.type === "unit" &&
        !token.actor.getFlag?.(SYSTEM_ID, "isBattlefieldToken") &&
        Number(token.actor.system?.health?.value ?? 1) > 0 &&
        Number(token.actor.system?.models?.value ?? 1) > 0;
      if (shouldCollide) {
        const movingIds = TokenMoveLimiter.getActiveMovingIds(token);
        const otherDocs = Array.from(token.document.parent.tokens.values()).filter(
          (doc) => doc.id !== token.document.id && !movingIds.has(doc.id)
        );
        if (movingIds.size > 1) {
          const dx = preCollideX - anchorX;
          const dy = preCollideY - anchorY;
          const items = [];
          for (const id of movingIds) {
            const d = token.document.parent.tokens.get(id);
            if (!d) continue;
            const st = TokenMoveLimiter.activeDrags.get(id);
            const ox = st?.originX ?? d.x;
            const oy = st?.originY ?? d.y;
            items.push({
              doc: d,
              anchorX: ox,
              anchorY: oy,
              targetX: ox + dx,
              targetY: oy + dy
            });
          }
          const grp = computeGroupRayCollision({ items, otherDocs, ppi });
          if (grp.blocked) {
            finalX = Math.round(anchorX + dx * grp.t);
            finalY = Math.round(anchorY + dy * grp.t);
          }
        } else {
          const rayHit = findRayFirstCollision({
            movingDoc: token.document,
            anchorX,
            anchorY,
            targetX: preCollideX,
            targetY: preCollideY,
            otherDocs,
            ppi
          });
          if (rayHit.blocked) {
            finalX = Math.round(rayHit.x);
            finalY = Math.round(rayHit.y);
          }
        }
      }
    }

    if (dragState) dragState.updatedByWaypoint = true;

    TokenMoveLimiter.renderDragGhost(token, {
      originX,
      originY,
      anchorX,
      anchorY,
      rawX,
      rawY,
      clampedX: preCollideX,
      clampedY: preCollideY,
      limitX: seg.limitX,
      limitY: seg.limitY,
      isClamped: !isUnlocked && seg.isClamped,
      isUnlocked,
      maxMovePx,
      remPx,
      spentPx,
      ppi,
      allowance
    });

    return { ...pos, x: finalX, y: finalY };
  }

  /**
   * Fallback handler when preview clones are refreshed directly without `_getDragWaypointPosition`.
   */
  static handlePreviewRefresh(origToken, previewClone) {
    let dragState = TokenMoveLimiter.activeDrags.get(origToken.id);
    if (!dragState) {
      TokenMoveLimiter.startTokenDrag(origToken);
      dragState = TokenMoveLimiter.activeDrags.get(origToken.id);
    }
    if (dragState?.updatedByWaypoint) return;

    const originX = dragState?.originX ?? origToken.document.x;
    const originY = dragState?.originY ?? origToken.document.y;
    const rawX = previewClone.document?.x ?? previewClone.x ?? originX;
    const rawY = previewClone.document?.y ?? previewClone.y ?? originY;

    const allowance = getUnitMoveAllowance(origToken.actor);
    const ppi = getPixelsPerInch(origToken.document.parent);
    const refInches = Number.isFinite(allowance.maxInches) ? allowance.maxInches : allowance.baseMove;
    const maxMovePx = refInches * ppi;

    if (Math.hypot(rawX - originX, rawY - originY) > 1 && dragState) {
      dragState.lastAngleRad = Math.atan2(rawY - originY, rawX - originX);
    }

    const isUnlocked =
      !allowance.enforced || !TokenMoveLimiter.isEnforced() || TokenMoveLimiter.isAltBypass();

    const seg = clampSegmentToBudget({
      anchorX: originX,
      anchorY: originY,
      targetX: rawX,
      targetY: rawY,
      budgetPx: maxMovePx,
      fallbackAngleRad: dragState?.lastAngleRad ?? -Math.PI / 2
    });

    const preCollideX = isUnlocked ? rawX : seg.x;
    const preCollideY = isUnlocked ? rawY : seg.y;
    let cloneX = preCollideX;
    let cloneY = preCollideY;
    let wasBlocked = false;

    if (!isUnlocked && origToken.document?.parent?.tokens) {
      const shouldCollide =
        origToken.actor?.type === "unit" &&
        !origToken.actor.getFlag?.(SYSTEM_ID, "isBattlefieldToken") &&
        Number(origToken.actor.system?.health?.value ?? 1) > 0 &&
        Number(origToken.actor.system?.models?.value ?? 1) > 0;
      if (shouldCollide) {
        const movingIds = TokenMoveLimiter.getActiveMovingIds(origToken);
        const otherDocs = Array.from(origToken.document.parent.tokens.values()).filter(
          (doc) => doc.id !== origToken.document.id && !movingIds.has(doc.id)
        );
        if (movingIds.size > 1) {
          const dx = preCollideX - originX;
          const dy = preCollideY - originY;
          const items = [];
          for (const id of movingIds) {
            const d = origToken.document.parent.tokens.get(id);
            if (!d) continue;
            const st = TokenMoveLimiter.activeDrags.get(id);
            const ox = st?.originX ?? d.x;
            const oy = st?.originY ?? d.y;
            items.push({
              doc: d,
              anchorX: ox,
              anchorY: oy,
              targetX: ox + dx,
              targetY: oy + dy
            });
          }
          const grp = computeGroupRayCollision({ items, otherDocs, ppi });
          if (grp.blocked) {
            cloneX = Math.round(originX + dx * grp.t);
            cloneY = Math.round(originY + dy * grp.t);
            wasBlocked = true;
          }
        } else {
          const rayHit = findRayFirstCollision({
            movingDoc: origToken.document,
            anchorX: originX,
            anchorY: originY,
            targetX: preCollideX,
            targetY: preCollideY,
            otherDocs,
            ppi
          });
          if (rayHit.blocked) {
            cloneX = Math.round(rayHit.x);
            cloneY = Math.round(rayHit.y);
            wasBlocked = true;
          }
        }
      }
    }

    if (!isUnlocked && (seg.isClamped || wasBlocked)) {
      if (previewClone.document) {
        previewClone.document.x = cloneX;
        previewClone.document.y = cloneY;
      }
      previewClone.position?.set?.(cloneX, cloneY);
    }

    TokenMoveLimiter.renderDragGhost(origToken, {
      originX,
      originY,
      anchorX: originX,
      anchorY: originY,
      rawX,
      rawY,
      clampedX: preCollideX,
      clampedY: preCollideY,
      limitX: seg.limitX,
      limitY: seg.limitY,
      isClamped: !isUnlocked && seg.isClamped,
      isUnlocked,
      maxMovePx,
      remPx: maxMovePx,
      spentPx: 0,
      ppi,
      allowance
    });
  }

  /* ------------------------------------------------------------------ */
  /*  PIXI Limit Ghost Overlay Rendering                                */
  /* ------------------------------------------------------------------ */

  static ensureOverlayContainer() {
    if (typeof PIXI === "undefined" || !globalThis.canvas?.ready) return null;
    if (TokenMoveLimiter._overlayContainer && !TokenMoveLimiter._overlayContainer.destroyed) {
      return TokenMoveLimiter._overlayContainer;
    }
    const parentLayer =
      globalThis.canvas.controls || globalThis.canvas.interface || globalThis.canvas.tokens;
    if (!parentLayer) return null;

    const c = new PIXI.Container();
    c.eventMode = "none";
    c.interactiveChildren = false;
    c.zIndex = 9500;
    parentLayer.addChild(c);
    TokenMoveLimiter._overlayContainer = c;
    return c;
  }

  static getOrCreateVisualNode(token) {
    const overlay = TokenMoveLimiter.ensureOverlayContainer();
    if (!overlay) return null;

    let node = TokenMoveLimiter._visualNodes.get(token.id);
    if (node && !node.container.destroyed) return node;

    const container = new PIXI.Container();
    container.eventMode = "none";
    container.interactiveChildren = false;

    const gfx = new PIXI.Graphics();
    container.addChild(gfx);

    let ghostSprite = null;
    const tex = token.mesh?.texture || token.texture;
    if (tex && PIXI.Sprite) {
      ghostSprite = new PIXI.Sprite(tex);
      ghostSprite.anchor?.set?.(0.5, 0.5);
      container.addChild(ghostSprite);
    }

    const rimGfx = new PIXI.Graphics();
    container.addChild(rimGfx);

    const labelContainer = new PIXI.Container();
    const labelBg = new PIXI.Graphics();
    const style = new PIXI.TextStyle({
      fontFamily: "Signika, Noto Sans TC, sans-serif",
      fontSize: 13,
      fontWeight: "bold",
      fill: "#fef3c7",
      stroke: "#111827",
      strokeThickness: 3,
      align: "center"
    });
    const labelText = new PIXI.Text("", style);
    labelText.anchor?.set?.(0.5, 0.5);
    labelContainer.addChild(labelBg);
    labelContainer.addChild(labelText);
    container.addChild(labelContainer);

    const distContainer = new PIXI.Container();
    container.addChild(distContainer);

    overlay.addChild(container);
    node = { container, gfx, ghostSprite, rimGfx, labelContainer, labelBg, labelText, distContainer };
    TokenMoveLimiter._visualNodes.set(token.id, node);
    return node;
  }

  /**
   * Render the 360° Max Reach Boundary, Origin Footprint, Movement Ray, and
   * the Limit Ghost Silhouette (`極限距離處的虛影提示`) at exact maximum move distance!
   */
  static renderDragGhost(token, info) {
    const node = TokenMoveLimiter.getOrCreateVisualNode(token);
    if (!node) return;

    const {
      originX,
      originY,
      anchorX,
      anchorY,
      rawX,
      rawY,
      clampedX,
      clampedY,
      limitX,
      limitY,
      isClamped,
      isUnlocked,
      remPx,
      spentPx = 0,
      ppi,
      allowance
    } = info;

    const wPx = token.w || (token.document.width || 1) * ppi;
    const hPx = token.h || (token.document.height || 1) * ppi;
    const rx = wPx / 2;
    const ry = hPx / 2;
    const rotRad = ((token.document.rotation || 0) * Math.PI) / 180;

    const originCx = originX + rx;
    const originCy = originY + ry;
    const anchorCx = anchorX + rx;
    const anchorCy = anchorY + ry;
    const clampedCx = clampedX + rx;
    const clampedCy = clampedY + ry;
    const rawCx = rawX + rx;
    const rawCy = rawY + ry;
    let limitCx = limitX + rx;
    let limitCy = limitY + ry;
    let ghostBlocked = false;
    let ghostDistInches = (spentPx + Math.hypot(limitCx - anchorCx, limitCy - anchorCy)) / ppi;

    if (!isUnlocked && token.document?.parent?.tokens) {
      const movingIds = TokenMoveLimiter.getActiveMovingIds(token);
      const otherDocs = Array.from(token.document.parent.tokens.values()).filter(
        (doc) => doc.id !== token.document.id && !movingIds.has(doc.id)
      );
      const rayTargetX = isClamped ? limitX : clampedX;
      const rayTargetY = isClamped ? limitY : clampedY;
      const rayHit = findRayFirstCollision({
        movingDoc: token.document,
        anchorX,
        anchorY,
        targetX: rayTargetX,
        targetY: rayTargetY,
        otherDocs,
        ppi
      });
      if (rayHit.blocked) {
        limitCx = rayHit.cx;
        limitCy = rayHit.cy;
        ghostBlocked = true;
        ghostDistInches = (spentPx + rayHit.distPx) / ppi;
      }
    }

    const primaryColor = isUnlocked
      ? 0x22c55e
      : ghostBlocked
        ? 0xef4444
        : isClamped
          ? 0xf97316
          : 0x38bdf8;
    const accentColor = isUnlocked ? 0x86efac : ghostBlocked || isClamped ? 0xef4444 : 0xfbbf24;

    const { gfx, ghostSprite, rimGfx, labelContainer, labelBg, labelText } = node;
    gfx.clear();
    rimGfx.clear();
    labelBg.clear();

    // 1. 360° Max Movement Reach Boundary Ring around current anchor
    if (remPx > 2) {
      // Subtle translucent reach zone
      fillRotatedEllipse(gfx, anchorCx, anchorCy, remPx + rx, remPx + ry, rotRad, primaryColor, 0.04);
      // Outer base-edge reach ring
      drawDashedRotatedEllipse(gfx, anchorCx, anchorCy, remPx + rx, remPx + ry, rotRad, {
        dashCount: 44,
        duty: 0.55,
        width: 1.5,
        color: primaryColor,
        alpha: 0.35
      });
      // Center-point limit circle (exact center travel radius = remPx)
      drawDashedRotatedEllipse(gfx, anchorCx, anchorCy, remPx, remPx, 0, {
        dashCount: 40,
        duty: 0.6,
        width: isClamped ? 2.5 : 2,
        color: primaryColor,
        alpha: isClamped ? 0.85 : 0.55
      });
    }

    // 2. Origin Base Footprint (where the unit started before dragging)
    drawDashedRotatedEllipse(gfx, originCx, originCy, rx, ry, rotRad, {
      dashCount: 20,
      duty: 0.55,
      width: 2,
      color: 0x94a3b8,
      alpha: 0.6
    });

    // 3. Guide Line from Anchor -> Current Clamped Position -> Limit Ghost
    drawDashedLine(gfx, anchorCx, anchorCy, limitCx, limitCy, {
      dashPx: 8,
      gapPx: 5,
      width: 2,
      color: primaryColor,
      alpha: 0.75
    });

    // If user pulls cursor past the limit, draw red overflow tether from Limit Ghost -> Raw Cursor
    if (isClamped && Math.hypot(rawCx - limitCx, rawCy - limitCy) > 4) {
      drawDashedLine(gfx, limitCx, limitCy, rawCx, rawCy, {
        dashPx: 5,
        gapPx: 5,
        width: 2,
        color: 0xef4444,
        alpha: 0.75
      });
      // Small red X at the blocked cursor destination
      strokeSegments(
        gfx,
        [
          [rawCx - 6, rawCy - 6, rawCx + 6, rawCy + 6],
          [rawCx - 6, rawCy + 6, rawCx + 6, rawCy - 6]
        ],
        2.5,
        0xef4444,
        0.9
      );
    }

    // 4. THE LIMIT GHOST SILHOUETTE (`極限距離處的單位與底座虛影`) — only show when dragged past limit or blocked by collision!
    const showLimitGhost = !isUnlocked && (isClamped || ghostBlocked);
    if (ghostSprite) {
      ghostSprite.visible = showLimitGhost;
      if (showLimitGhost) {
        ghostSprite.position.set(limitCx, limitCy);
        ghostSprite.width = wPx;
        ghostSprite.height = hPx;
        ghostSprite.rotation = rotRad;
        ghostSprite.alpha = 0.52;
        ghostSprite.tint = ghostBlocked ? 0xfca5a5 : 0xfdba74;
      }
    }

    if (showLimitGhost) {
      // Translucent miniature base fill + glowing dashed base silhouette rim at the limit position
      fillRotatedEllipse(
        rimGfx,
        limitCx,
        limitCy,
        rx,
        ry,
        rotRad,
        primaryColor,
        0.26
      );
      drawDashedRotatedEllipse(rimGfx, limitCx, limitCy, rx, ry, rotRad, {
        dashCount: 24,
        duty: 0.68,
        width: 3.5,
        color: accentColor,
        alpha: 0.95
      });

      // If executing a Charge (`mode === "charge"`), also preview the 0.5" Charge Success ring around the Limit Ghost!
      if (allowance.mode === "charge") {
        const chargeCohPx = SPEARHEAD_BOARD.coherencyInches * ppi;
        drawDashedRotatedEllipse(
          rimGfx,
          limitCx,
          limitCy,
          rx + chargeCohPx,
          ry + chargeCohPx,
          rotRad,
          {
            dashCount: 24,
            duty: 0.5,
            width: 1.75,
            color: 0x22c55e,
            alpha: 0.75
          }
        );
      }

      // Center crosshair pip on the Limit Ghost
      strokeSegments(
        rimGfx,
        [
          [limitCx - 5, limitCy, limitCx + 5, limitCy],
          [limitCx, limitCy - 5, limitCx, limitCy + 5]
        ],
        2,
        0xffffff,
        0.85
      );
    }

    // 5. Floating Distance & Limit Readout Badge (only when clamped, blocked, or Alt-unlocked)
    const totalMovedInches = (spentPx + Math.hypot(clampedCx - anchorCx, clampedCy - anchorCy)) / ppi;
    const rawTotalInches = (spentPx + Math.hypot(rawCx - anchorCx, rawCy - anchorCy)) / ppi;
    const maxInches = Number.isFinite(allowance.maxInches) ? allowance.maxInches : allowance.baseMove;

    const showLabel = isUnlocked || showLimitGhost;
    labelContainer.visible = showLabel;
    if (showLabel) {
      let badgeStr = "";
      if (isUnlocked) {
        badgeStr = `🔓 自由擺放 ${rawTotalInches.toFixed(2)}" (移動參考 ${allowance.baseMove}")`;
        labelText.style.fill = "#bbf7d0";
      } else if (ghostBlocked) {
        badgeStr = `🧱 碰撞阻擋 · 最多可移 ${ghostDistInches.toFixed(2)}" (原極限 ${maxInches.toFixed(1)}")`;
        labelText.style.fill = "#fecaca";
      } else {
        badgeStr = `🔒 已達極限 ${maxInches.toFixed(2)}" (${allowance.label})`;
        labelText.style.fill = "#fed7aa";
      }

      labelText.text = badgeStr;
      const padX = 8;
      const padY = 4;
      const tw = (labelText.width || badgeStr.length * 8) + padX * 2;
      const th = (labelText.height || 16) + padY * 2;
      if (typeof labelBg.beginFill === "function") {
        labelBg.lineStyle(1.5, primaryColor, 0.9);
        labelBg.beginFill(0x111827, 0.88);
        labelBg.drawRoundedRect(-tw / 2, -th / 2, tw, th, 6);
        labelBg.endFill();
      } else if (typeof labelBg.roundRect === "function") {
        labelBg.roundRect(-tw / 2, -th / 2, tw, th, 6);
        labelBg.fill({ color: 0x111827, alpha: 0.88 });
        labelBg.stroke({ width: 1.5, color: primaryColor, alpha: 0.9 });
      }
      labelContainer.position.set(limitCx, limitCy - Math.max(rx, ry) - 18);
    }

    // 6. Live Edge-to-Edge Distance Lines to Nearest Models on the Board (up to 4)
    const distContainer = node.distContainer;
    if (distContainer && token.document?.parent?.tokens) {
      const removed = distContainer.removeChildren();
      for (const ch of removed) ch.destroy?.({ children: true });

      const movingIds = TokenMoveLimiter.getActiveMovingIds(token);
      const mySide = token.actor?.system?.side || "";
      const candidates = [];

      for (const doc of token.document.parent.tokens.values()) {
        if (!doc || doc.id === token.id) continue;
        if (movingIds && movingIds.has(doc.id)) continue;
        const oAct = doc.actor;
        if (!oAct || oAct.type !== "unit") continue;
        if (oAct.getFlag?.(SYSTEM_ID, "isBattlefieldToken")) continue;
        const hp = Number(oAct.system?.health?.value ?? 1);
        const models = Number(oAct.system?.models?.value ?? 1);
        if (hp <= 0 || models <= 0) continue;

        const oBase = getTokenBaseRadiiPx(doc, ppi);
        const ocx = doc.x + oBase.boxW / 2;
        const ocy = doc.y + oBase.boxH / 2;
        const dx = ocx - clampedCx;
        const dy = ocy - clampedCy;
        const centerDist = Math.hypot(dx, dy);
        if (centerDist < 0.5) continue;

        const ux = dx / centerDist;
        const uy = dy / centerDist;
        const rM = getEffectiveRadiusAlongDir(rx, ry, ux, uy);
        const rO = getEffectiveRadiusAlongDir(oBase.rx, oBase.ry, ux, uy);
        const edgeDistPx = Math.max(0, centerDist - rM - rO);
        const edgeDistIn = edgeDistPx / ppi;
        if (edgeDistIn > 15) continue;

        const isEnemy = Boolean(mySide && oAct.system?.side && oAct.system.side !== mySide);
        candidates.push({
          edgeDistIn,
          isEnemy,
          sx: clampedCx + ux * rM,
          sy: clampedCy + uy * rM,
          ex: ocx - ux * rO,
          ey: ocy - uy * rO
        });
      }

      candidates.sort((a, b) => a.edgeDistIn - b.edgeDistIn);
      const nearest = candidates.slice(0, 4);

      if (nearest.length > 0) {
        const lineGfx = new PIXI.Graphics();
        distContainer.addChild(lineGfx);

        for (const item of nearest) {
          const d = item.edgeDistIn;
          const col = item.isEnemy
            ? d <= 3
              ? 0xef4444
              : d <= 6
                ? 0xf59e0b
                : 0xfb7185
            : d <= 1
              ? 0x22c55e
              : 0x38bdf8;
          const fillHex = item.isEnemy
            ? d <= 3
              ? "#fecaca"
              : d <= 6
                ? "#fde68a"
                : "#fbcfe8"
            : d <= 1
              ? "#bbf7d0"
              : "#e0f2fe";

          drawDashedLine(lineGfx, item.sx, item.sy, item.ex, item.ey, {
            dashPx: 5,
            gapPx: 4,
            width: 1.75,
            color: col,
            alpha: 0.9
          });

          const txtStr = item.isEnemy ? `敵 ${d.toFixed(1)}"` : `${d.toFixed(1)}"`;
          const dStyle = new PIXI.TextStyle({
            fontFamily: "Signika, Noto Sans TC, sans-serif",
            fontSize: 11,
            fontWeight: "bold",
            fill: fillHex,
            stroke: "#0f172a",
            strokeThickness: 2.5
          });
          const dTxt = new PIXI.Text(txtStr, dStyle);
          dTxt.anchor?.set?.(0.5, 0.5);
          const bg = new PIXI.Graphics();
          const bw = (dTxt.width || txtStr.length * 7) + 8;
          const bh = (dTxt.height || 14) + 4;
          if (typeof bg.beginFill === "function") {
            bg.lineStyle(1, col, 0.9);
            bg.beginFill(0x0f172a, 0.85);
            bg.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, 4);
            bg.endFill();
          } else if (typeof bg.roundRect === "function") {
            bg.roundRect(-bw / 2, -bh / 2, bw, bh, 4);
            bg.fill({ color: 0x0f172a, alpha: 0.85 });
            bg.stroke({ width: 1, color: col, alpha: 0.9 });
          }
          const pill = new PIXI.Container();
          pill.addChild(bg);
          pill.addChild(dTxt);
          pill.position.set((item.sx + item.ex) / 2, (item.sy + item.ey) / 2);
          distContainer.addChild(pill);
        }
      }

      // 7. Live Rotated L-Shape / Rectangle Terrain Cover, Obscuring & Unstable Indicator
      const terrainDocs = Array.from(token.document.parent.tokens.values()).filter(
        (d) => d?.actor?.type === "terrain"
      );
      if (terrainDocs.length > 0) {
        const kwText = (token.actor?.system?.keywords || []).join(" ");
        const isFlying = /\bFLY\b|飛行/i.test(kwText);
        const tStatus = evaluateUnitTerrainStatus({
          cx: clampedCx,
          cy: clampedCy,
          rx,
          ry,
          terrainDocs,
          ppi,
          isFlying
        });
        if (tStatus.nearestPt && tStatus.nearestDistIn <= 3.0) {
          const tGfx = new PIXI.Graphics();
          distContainer.addChild(tGfx);
          const col = tStatus.onUnstable
            ? 0xef4444
            : tStatus.hasObscuring
              ? 0xf59e0b
              : tStatus.hasCover
                ? 0x10b981
                : 0x94a3b8;
          const fillHex = tStatus.onUnstable
            ? "#fecaca"
            : tStatus.hasObscuring
              ? "#fde68a"
              : tStatus.hasCover
                ? "#a7f3d0"
                : "#e2e8f0";

          if (tStatus.unitPt && tStatus.nearestDistIn > 0.05) {
            drawDashedLine(
              tGfx,
              tStatus.unitPt.x,
              tStatus.unitPt.y,
              tStatus.nearestPt.x,
              tStatus.nearestPt.y,
              { dashPx: 4, gapPx: 3, width: 1.75, color: col, alpha: 0.9 }
            );
          }

          let tLabel = "";
          if (tStatus.onUnstable) {
            tLabel = "⚠️ 不穩地形 (重疊)";
          } else if (tStatus.hasObscuring && tStatus.hasCover) {
            tLabel = `🌫️ 遮蔽+掩蔽 (${tStatus.nearestDistIn.toFixed(1)}")`;
          } else if (tStatus.hasCover) {
            tLabel = `🛡️ 掩蔽 (${tStatus.nearestDistIn.toFixed(1)}")`;
          } else {
            tLabel = `🧱 地形 ${tStatus.nearestDistIn.toFixed(1)}"`;
          }

          const tStyle = new PIXI.TextStyle({
            fontFamily: "Signika, Noto Sans TC, sans-serif",
            fontSize: 11,
            fontWeight: "bold",
            fill: fillHex,
            stroke: "#0f172a",
            strokeThickness: 2.5
          });
          const tTxt = new PIXI.Text(tLabel, tStyle);
          tTxt.anchor?.set?.(0.5, 0.5);
          const tBg = new PIXI.Graphics();
          const tbw = (tTxt.width || tLabel.length * 7) + 10;
          const tbh = (tTxt.height || 14) + 5;
          if (typeof tBg.beginFill === "function") {
            tBg.lineStyle(1, col, 0.95);
            tBg.beginFill(0x0f172a, 0.88);
            tBg.drawRoundedRect(-tbw / 2, -tbh / 2, tbw, tbh, 4);
            tBg.endFill();
          } else if (typeof tBg.roundRect === "function") {
            tBg.roundRect(-tbw / 2, -tbh / 2, tbw, tbh, 4);
            tBg.fill({ color: 0x0f172a, alpha: 0.88 });
            tBg.stroke({ width: 1, color: col, alpha: 0.95 });
          }
          const tPill = new PIXI.Container();
          tPill.addChild(tBg);
          tPill.addChild(tTxt);
          tPill.position.set(clampedCx, clampedCy + Math.max(rx, ry) + 16);
          distContainer.addChild(tPill);
        }
      }
    }
  }

  static clearTokenDragVisual(tokenId) {
    TokenMoveLimiter.activeDrags.delete(tokenId);
    const node = TokenMoveLimiter._visualNodes.get(tokenId);
    if (node) {
      if (!node.container.destroyed) {
        node.container.destroy({ children: true });
      }
      TokenMoveLimiter._visualNodes.delete(tokenId);
    }
  }

  static clearAllDragVisuals() {
    TokenMoveLimiter.activeDrags.clear();
    for (const [, node] of TokenMoveLimiter._visualNodes.entries()) {
      if (!node.container.destroyed) {
        node.container.destroy({ children: true });
      }
    }
    TokenMoveLimiter._visualNodes.clear();
  }

  static destroyOverlay() {
    TokenMoveLimiter.clearAllDragVisuals();
    if (TokenMoveLimiter._overlayContainer && !TokenMoveLimiter._overlayContainer.destroyed) {
      TokenMoveLimiter._overlayContainer.destroy({ children: true });
    }
    TokenMoveLimiter._overlayContainer = null;
  }
}

/**
 * Factory creating a Foundry VTT v14 Token Placeable subclass (`CONFIG.Token.objectClass`)
 * that clamps single-drag waypoints in real time and displays the Limit Ghost Silhouette.
 */
export function createAosTokenClass(BaseTokenClass) {
  return class AosToken extends BaseTokenClass {
    /**
     * Terrain is clickable only where the piece is drawn: its rotated L / rectangle footprint.
     * The core hit area is the unrotated token rectangle, which covers units in an L-shape's corner.
     * @override
     */
    _applyRenderFlags(flags) {
      super._applyRenderFlags(flags);
      if (this.actor?.type !== "terrain") return;
      const { x, y } = this.document;
      this.hitArea = new PIXI.Polygon(
        getTerrainWorldPolygon(this.document).flatMap((p) => [p.x - x, p.y - y])
      );
      if (this.border) this.border.visible = false;
    }

    /** @override */
    _refreshBorder() {
      super._refreshBorder?.();
      if (this.actor?.type === "terrain" && this.border) {
        this.border.visible = false;
      }
    }

    _isLockedTerrain() {
      if (this.actor?.type !== "terrain") return false;
      return Boolean(
        this.document?.locked || TokenMoveLimiter.isTerrainLocked(this.document?.parent)
      );
    }

    /** @override */
    _canControl(user, event) {
      if (this._isLockedTerrain()) {
        // Locked terrain cannot be selected or box-selected; GM can hold Alt to override
        if (!user?.isGM || !TokenMoveLimiter.isAltBypass(event)) return false;
      }
      return super._canControl ? super._canControl(user, event) : false;
    }

    /** @override */
    _canDrag(user, event) {
      if (this._isLockedTerrain()) {
        if (!user?.isGM || !TokenMoveLimiter.isAltBypass(event)) return false;
      }
      return super._canDrag ? super._canDrag(user, event) : false;
    }

    /** @override */
    _initializeDragLeft(event) {
      const res = super._initializeDragLeft?.(event);
      try {
        const draggedSet = this.controlled
          ? globalThis.canvas?.tokens?.controlled || [this]
          : [this];
        for (const tok of draggedSet) {
          TokenMoveLimiter.startTokenDrag(tok);
        }
      } catch (err) {
        console.warn(`${SYSTEM_ID} | _initializeDragLeft ghost init error:`, err);
      }
      return res;
    }

    /** @override */
    _getDragWaypointPosition(current, changes, options) {
      const pos = super._getDragWaypointPosition
        ? super._getDragWaypointPosition(current, changes, options)
        : { ...current, ...changes };
      try {
        if (this.actor?.type === "unit") {
          return TokenMoveLimiter.processDragWaypoint(this, current, pos);
        }
      } catch (err) {
        console.warn(`${SYSTEM_ID} | _getDragWaypointPosition clamp error:`, err);
      }
      return pos;
    }

    /** @override */
    _onDragLeftMove(event) {
      const res = super._onDragLeftMove?.(event);
      try {
        const clones = event?.interactionData?.clones;
        if (Array.isArray(clones)) {
          for (const clone of clones) {
            const orig = clone._original || this;
            if (orig?.actor?.type === "unit") {
              TokenMoveLimiter.handlePreviewRefresh(orig, clone);
            }
          }
        }
      } catch (err) {
        console.warn(`${SYSTEM_ID} | _onDragLeftMove clamp error:`, err);
      }
      return res;
    }

    /** @override */
    _prepareDragLeftDropUpdates(event) {
      const result = super._prepareDragLeftDropUpdates?.(event);
      try {
        if (!Array.isArray(result)) return result;
        const [updates, updateOptions] = result;
        if (!Array.isArray(updates)) return result;

        // Tag batch drags so preUpdateToken won't falsely collide moving squadmates against stale old positions
        if (updates.length > 1) {
          const idSet = new Set(updates.map((u) => u._id).filter(Boolean));
          TokenMoveLimiter._batchMovingIds = idSet;
          TokenMoveLimiter._batchMovingIdsAt = Date.now();
          if (updateOptions && typeof updateOptions === "object") {
            updateOptions.aosMovingIds = idSet;
          }
        } else {
          TokenMoveLimiter._batchMovingIds = null;
          TokenMoveLimiter._batchMovingIdsAt = 0;
        }

        const bypass = !TokenMoveLimiter.isEnforced() || TokenMoveLimiter.isAltBypass(event);
        if (bypass) {
          if (updateOptions && typeof updateOptions === "object") {
            updateOptions.aosBypassMoveLimit = true;
          }
          return result;
        }

        // 1) Clamp each token in the batch to its individual movement allowance
        for (const u of updates) {
          const tok = globalThis.canvas?.tokens?.get(u._id);
          if (!tok || tok.actor?.type !== "unit") continue;
          const allowance = getUnitMoveAllowance(tok.actor);
          if (!allowance.enforced) continue;

          const ppi = getPixelsPerInch(tok.document.parent);
          const maxMovePx = allowance.maxInches * ppi;
          const origX = tok.document.x;
          const origY = tok.document.y;

          // Clamp direct x/y update
          if (u.x !== undefined || u.y !== undefined) {
            const seg = clampSegmentToBudget({
              anchorX: origX,
              anchorY: origY,
              targetX: u.x ?? origX,
              targetY: u.y ?? origY,
              budgetPx: maxMovePx
            });
            if (seg.isClamped) {
              u.x = seg.x;
              u.y = seg.y;
              TokenMoveLimiter.notifyClampedOnce(tok.actor.name, allowance.label);
            }
          }

          // Clamp FVTT v14 movement waypoints dictionary if present
          const wpList = updateOptions?.movement?.[u._id]?.waypoints;
          if (Array.isArray(wpList) && wpList.length > 0) {
            updateOptions.movement[u._id].waypoints = clampWaypointsToBudget(
              origX,
              origY,
              wpList,
              maxMovePx
            );
          }
        }

        // 2) Rigid-formation group collision for multi-token drags:
        //    stop ALL co-moving squadmates at the earliest contact fraction `minT`
        //    so nobody slides forward onto a blocked teammate's base!
        TokenMoveLimiter._batchGroupResolvedAt = 0;
        if (updates.length > 1) {
          const movingIds = new Set(updates.map((u) => u._id).filter(Boolean));
          const scene = globalThis.canvas?.scene;
          if (scene?.tokens) {
            const ppi = getPixelsPerInch(scene);
            const otherDocs = Array.from(scene.tokens.values()).filter((d) => !movingIds.has(d.id));
            const items = [];
            for (const u of updates) {
              const doc = scene.tokens.get(u._id);
              if (!doc) continue;
              items.push({
                update: u,
                doc,
                anchorX: doc.x,
                anchorY: doc.y,
                targetX: u.x ?? doc.x,
                targetY: u.y ?? doc.y
              });
            }
            const grp = computeGroupRayCollision({ items, otherDocs, ppi });
            if (grp.blocked) {
              for (const item of items) {
                const dx = item.targetX - item.anchorX;
                const dy = item.targetY - item.anchorY;
                if (item.update.x !== undefined || item.update.y !== undefined) {
                  item.update.x = Math.round(item.anchorX + dx * grp.t);
                  item.update.y = Math.round(item.anchorY + dy * grp.t);
                }
                const wpList = updateOptions?.movement?.[item.doc.id]?.waypoints;
                if (Array.isArray(wpList) && wpList.length > 0) {
                  const last = wpList[wpList.length - 1];
                  updateOptions.movement[item.doc.id].waypoints = [
                    {
                      ...last,
                      x: Math.round(item.anchorX + dx * grp.t),
                      y: Math.round(item.anchorY + dy * grp.t)
                    }
                  ];
                }
              }
              const distIn = (grp.blockerDistPx / ppi).toFixed(2);
              TokenMoveLimiter.notifyCollisionOnce(grp.blockerUnitName || "編隊", distIn);
            }
            TokenMoveLimiter._batchGroupResolvedAt = Date.now();
            if (updateOptions && typeof updateOptions === "object") {
              updateOptions.aosGroupCollisionResolved = true;
            }
          }
        }
      } catch (err) {
        console.warn(`${SYSTEM_ID} | _prepareDragLeftDropUpdates clamp error:`, err);
      }
      return result;
    }

    /** @override */
    _onDragLeftCancel(event) {
      const res = super._onDragLeftCancel?.(event);
      if (res !== false) {
        TokenMoveLimiter.clearAllDragVisuals();
      }
      return res;
    }

    /** @override */
    _finalizeDragLeft(event) {
      try {
        TokenMoveLimiter.clearAllDragVisuals();
      } finally {
        super._finalizeDragLeft?.(event);
      }
    }
  };
}
