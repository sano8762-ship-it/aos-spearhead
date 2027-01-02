/**
 * Rule-based computer opponent, step 1: where to deploy and where to move.
 * Plans only; `opponent-app.mjs` shows a plan and executes it after the GM confirms.
 *
 * A unit is one token. Bases are treated as circles of their longer radius (safe for ovals).
 * No rule values are introduced here: move, control score, contest range, combat range and
 * deployment zones all come from the unit, the objective marker or the system constants.
 */
import { SPEARHEAD_BOARD, SYSTEM_ID } from "../constants.mjs";
import { getPixelsPerInch, measureEdgeToEdgeInches } from "../canvas/measurement.mjs";
import { getTokenBaseRadiiPx, getUnitMoveAllowance } from "../canvas/move-limiter.mjs";
import { getTerrainWorldPolygon, isPointInPolygon, closestPointOnSegment } from "../canvas/terrain-geometry.mjs";
import { validateTokenPlacement } from "../canvas/deployment-validator.mjs";

/** Pixels kept between bases and walls, so integer token positions never touch. */
const GAP = 2;

const isAlive = (actor) =>
  Number(actor?.system?.health?.value ?? 1) > 0 && Number(actor?.system?.models?.value ?? 1) > 0;

export const isUnitToken = (doc) =>
  doc?.actor?.type === "unit" && !doc.actor.getFlag(SYSTEM_ID, "isBattlefieldToken") && isAlive(doc.actor);

const controlScore = (actor) => Number(actor.system.totalControlScore || actor.system.control || 0);

export const isFlying = (actor) => /\bFLY\b|飛行/i.test((actor.system.keywords || []).join(" "));

function boardRect() {
  const r = canvas.dimensions.sceneRect;
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

const centerOf = (doc, ppi) => {
  const base = getTokenBaseRadiiPx(doc, ppi);
  return { x: doc.x + base.boxW / 2, y: doc.y + base.boxH / 2 };
};
const radiusOf = (doc, ppi) => {
  const base = getTokenBaseRadiiPx(doc, ppi);
  return Math.max(base.rx, base.ry);
};

const segPointDist = (a, b, p) => Math.sqrt(closestPointOnSegment(p.x, p.y, a.x, a.y, b.x, b.y).distSq);

function segmentsCross(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** Shortest distance from segment `a-b` to a polygon; 0 when it enters the polygon. */
function segPolygonDist(a, b, poly) {
  if (isPointInPolygon(a.x, a.y, poly) || isPointInPolygon(b.x, b.y, poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const c = poly[i];
    const d = poly[(i + 1) % poly.length];
    if (segmentsCross(a, b, c, d)) return 0;
    best = Math.min(best, segPointDist(a, b, c), segPointDist(c, d, a), segPointDist(c, d, b));
  }
  return best;
}

/**
 * Everything a base of `radius` must stay clear of.
 * `enemySide` marks units whose combat range may not be entered while moving.
 */
function buildObstacles({ scene, ppi, radius, ignoreId, fly = false, mySide = "", keepOutOfCombat = false }) {
  const walls = [];
  const circles = [];
  for (const doc of scene.tokens) {
    if (doc.id === ignoreId) continue;
    if (doc.actor?.type === "terrain") {
      if (!fly) walls.push(getTerrainWorldPolygon(doc, ppi));
    } else if (isUnitToken(doc)) {
      const enemy = doc.actor.system.side !== mySide;
      const extra = keepOutOfCombat && enemy ? SPEARHEAD_BOARD.combatRangeInches * ppi : 0;
      circles.push({ ...centerOf(doc, ppi), dist: radius + radiusOf(doc, ppi) + extra + GAP });
    }
  }
  const board = boardRect();
  const inBoard = (p) =>
    p.x >= board.x + radius &&
    p.y >= board.y + radius &&
    p.x <= board.x + board.width - radius &&
    p.y <= board.y + board.height - radius;
  /** Can the base travel in a straight line from `a` to `b`? */
  // A base that already sits inside the safety gap (hand-dragged, or rounded) may only move away
  const clear = (a, b) =>
    inBoard(b) &&
    circles.every((c) => segPointDist(a, b, c) >= Math.min(c.dist, Math.hypot(a.x - c.x, a.y - c.y)) - 1e-6) &&
    walls.every((poly) => segPolygonDist(a, b, poly) >= Math.min(radius + GAP, segPolygonDist(a, a, poly)) - 1e-6);
  const free = (p) =>
    inBoard(p) &&
    circles.every((c) => Math.hypot(p.x - c.x, p.y - c.y) >= c.dist) &&
    walls.every((poly) => segPolygonDist(p, p, poly) >= radius + GAP);
  return { walls, circles, clear, free };
}

const ring = (c, r, count) =>
  Array.from({ length: count }, (_, i) => {
    const t = (2 * Math.PI * i) / count;
    return { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) };
  });

/** Shortest clear paths from `start` to every node (Dijkstra over a visibility graph). */
function shortestPaths(start, nodes, clear) {
  const all = [start, ...nodes];
  const dist = all.map((_, i) => (i ? Infinity : 0));
  const prev = all.map(() => -1);
  const done = all.map(() => false);
  for (;;) {
    let u = -1;
    for (let i = 0; i < all.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0) break;
    done[u] = true;
    for (let v = 1; v < all.length; v++) {
      if (done[v]) continue;
      const d = dist[u] + Math.hypot(all[v].x - all[u].x, all[v].y - all[u].y);
      if (d < dist[v] && clear(all[u], all[v])) {
        dist[v] = d;
        prev[v] = u;
      }
    }
  }
  const pathTo = (node) => {
    let i = all.indexOf(node);
    if (i < 0 || dist[i] === Infinity) return null;
    const path = [];
    for (; i > 0; i = prev[i]) path.unshift(all[i]);
    return path;
  };
  return { length: (node) => dist[all.indexOf(node)], pathTo };
}

/** Follow `path` from `start` for at most `budget` pixels. */
function truncatePath(start, path, budget) {
  const out = [];
  let from = start;
  let left = budget;
  for (const p of path) {
    const len = Math.hypot(p.x - from.x, p.y - from.y);
    if (len <= left) {
      out.push(p);
      left -= len;
      from = p;
    } else {
      if (left > 1) out.push({ x: from.x + ((p.x - from.x) * left) / len, y: from.y + ((p.y - from.y) * left) / len });
      break;
    }
  }
  return out;
}

export const objectiveDocs = (scene) =>
  scene.tokens.filter((t) => t.actor?.type === "objective");

const contestRange = (objective) =>
  Number(objective.actor.system.contestRangeInches ?? SPEARHEAD_BOARD.objectiveContestInches);

const inRangeAt = (objective, doc, center, ppi) =>
  (Math.hypot(center.x - centerOf(objective, ppi).x, center.y - centerOf(objective, ppi).y) -
    radiusOf(objective, ppi) -
    radiusOf(doc, ppi)) / ppi <= contestRange(objective);

/** Control scores at an objective, not counting `exceptId`. */
function scoresAt(scene, objective, side, exceptId) {
  let mine = 0;
  let theirs = 0;
  for (const doc of scene.tokens) {
    if (doc.id === exceptId || !isUnitToken(doc)) continue;
    if (measureEdgeToEdgeInches(objective, doc) > contestRange(objective) + 0.03) continue;
    if (doc.actor.system.side === side) mine += controlScore(doc.actor);
    else theirs += controlScore(doc.actor);
  }
  return { mine, theirs };
}

const inches = (px, ppi) => (px / ppi).toFixed(1);
const shortName = (objective) => objective.name.split(" — ")[0];

/**
 * Where should this unit move? `claimed` holds ids of objectives other friendly units
 * are already heading to this turn.
 * Returns `{ type: "move", waypoints, ... }` or `{ type: "hold", reason }`.
 */
export function planMove(scene, doc, claimed = new Set()) {
  const ppi = getPixelsPerInch(scene);
  const actor = doc.actor;
  const side = actor.system.side;
  const hold = (reason, objectiveId = null) => ({ type: "hold", tokenId: doc.id, name: doc.name, reason, objectiveId });

  const engaged = scene.tokens.find(
    (o) =>
      isUnitToken(o) &&
      o.actor.system.side !== side &&
      measureEdgeToEdgeInches(doc, o) <= SPEARHEAD_BOARD.combatRangeInches
  );
  if (engaged) return hold(`與「${engaged.name}」處於近戰，第一版不自動撤退。`);

  const objectives = objectiveDocs(scene);
  if (!objectives.length) return hold("場上沒有目標點。");

  const radius = radiusOf(doc, ppi);
  const start = centerOf(doc, ppi);
  const view = objectives.map((o) => {
    const s = scoresAt(scene, o, side, doc.id);
    return { o, ...s, here: inRangeAt(o, doc, start, ppi), center: centerOf(o, ppi) };
  });

  const needed = view.find((v) => v.here && v.mine <= v.theirs);
  if (needed) {
    return hold(`留在${shortName(needed.o)}：沒有本單位時控制分數是 ${needed.mine} 比 ${needed.theirs}。`, needed.o.id);
  }

  const obstacles = buildObstacles({
    scene, ppi, radius, ignoreId: doc.id, fly: isFlying(actor), mySide: side, keepOutOfCombat: true
  });

  // Turning points: around wall corners and other bases
  const corners = [];
  for (const poly of obstacles.walls) for (const v of poly) corners.push(...ring(v, (radius + GAP) * 1.15, 8));
  for (const c of obstacles.circles) corners.push(...ring(c, c.dist * 1.1, 8));

  const goals = view.map((v) => {
    const reach = contestRange(v.o) * ppi + radiusOf(v.o, ppi) + radius - GAP;
    return [1, 0.75, 0.5].flatMap((f) => ring(v.center, reach * f, 24)).filter(obstacles.free);
  });

  const nodes = [...corners.filter(obstacles.free), ...goals.flat()];
  const paths = shortestPaths(start, nodes, obstacles.clear);

  const budget = Math.max(0, Number(getUnitMoveAllowance(actor).maxInches) || 0) * ppi - GAP;
  const options = view.map((v, i) => {
    let target = null;
    for (const g of goals[i]) if (paths.length(g) < (target ? paths.length(target) : Infinity)) target = g;
    let partial = false;
    if (!target) {
      // No clear way into range: get as close as the graph allows
      partial = true;
      const gap = (p) => Math.hypot(p.x - v.center.x, p.y - v.center.y);
      for (const n of nodes) if (paths.length(n) < Infinity && gap(n) < gap(target ?? start)) target = n;
    }
    const length = target ? paths.length(target) : Infinity;
    return { ...v, target, length, partial };
  });

  const open = options.filter((v) => v.target && !claimed.has(v.o.id) && (v.here || v.mine <= v.theirs));
  const pool = open.length ? open : options.filter((v) => v.target);
  pool.sort(
    (a, b) =>
      Number(a.partial) - Number(b.partial) ||
      Number(a.length > budget) - Number(b.length > budget) ||
      a.length - b.length
  );
  const best = pool[0];
  if (!best) return hold("沒有可走的路。");
  if (best.here && !best.partial) {
    return hold(`已在${shortName(best.o)}的控制範圍內。`, best.o.id);
  }

  const route = truncatePath(start, paths.pathTo(best.target), budget);
  if (!route.length) return hold("移動力不足以前進。");

  const box = getTokenBaseRadiiPx(doc, ppi);
  const waypoints = route.map((p) => ({ x: Math.round(p.x - box.boxW / 2), y: Math.round(p.y - box.boxH / 2) }));
  let walked = 0;
  let from = start;
  for (const p of route) {
    walked += Math.hypot(p.x - from.x, p.y - from.y);
    from = p;
  }
  const arrives = !best.partial && best.length <= budget;
  const detour = route.length > 1 ? "，繞過牆或其他單位" : "";
  const reason =
    `前往${shortName(best.o)}（目前控制分數 我方 ${best.mine}、對手 ${best.theirs}）。` +
    (arrives
      ? `走 ${inches(walked, ppi)}" 進入控制範圍${detour}。`
      : `本回合走 ${inches(walked, ppi)}" 靠近${detour}${best.partial ? "；目前沒有能進入範圍的路" : ""}。`);

  return {
    type: "move",
    tokenId: doc.id,
    name: doc.name,
    objectiveId: best.o.id,
    from: { x: doc.x, y: doc.y },
    route: [start, ...route],
    radius,
    waypoints,
    distanceInches: walked / ppi,
    reason
  };
}

/**
 * Where should this unit be set up? `actor` is a unit of the computer's force;
 * `token` is its token when one is already on the scene.
 */
export function planDeployment(scene, actor, token, deploymentMode, claimed = new Set()) {
  const ppi = getPixelsPerInch(scene);
  const board = boardRect();
  const probe = {
    id: token?.id ?? null,
    parent: scene,
    actor,
    width: token?.width ?? actor.prototypeToken.width,
    height: token?.height ?? actor.prototypeToken.height
  };
  const box = getTokenBaseRadiiPx(probe, ppi);
  const radius = Math.max(box.rx, box.ry);
  const side = actor.system.side;
  const obstacles = buildObstacles({ scene, ppi, radius, ignoreId: probe.id, mySide: side });
  const objectives = objectiveDocs(scene);

  const spots = [];
  for (let y = board.y + radius; y <= board.y + board.height - radius; y += ppi / 2) {
    for (let x = board.x + radius; x <= board.x + board.width - radius; x += ppi / 2) {
      const p = { x, y };
      if (!obstacles.free(p)) continue;
      const pos = { x: Math.round(x - box.boxW / 2), y: Math.round(y - box.boxH / 2) };
      const check = validateTokenPlacement({
        tokenDoc: probe, destX: pos.x, destY: pos.y, ruleId: "deploy_phase", deploymentMode,
        otherDocs: Array.from(scene.tokens)
      });
      if (check.ok) spots.push({ p, pos });
    }
  }
  if (!spots.length) return { type: "hold", name: actor.name, reason: "部署區找不到放得下的位置。" };

  // The objective nearest this side's territory that no other unit of ours is heading for
  const open = objectives.filter((o) => !claimed.has(o.id));
  let best = null;
  for (const o of open.length ? open : objectives) {
    const c = centerOf(o, ppi);
    for (const s of spots) {
      const d = Math.hypot(s.p.x - c.x, s.p.y - c.y);
      if (!best || d < best.d) best = { ...s, d, o };
    }
  }
  best ??= { ...spots[0], d: 0, o: null };

  return {
    type: "deploy",
    actorId: actor.id,
    tokenId: probe.id,
    name: token?.name ?? actor.name,
    objectiveId: best.o?.id ?? null,
    from: token ? { x: token.x, y: token.y } : null,
    position: best.pos,
    route: [best.p],
    radius,
    reason: best.o
      ? `部署在己方領地，靠近${shortName(best.o)}（距離 ${inches(best.d, ppi)}"）。`
      : "部署在己方領地。"
  };
}
