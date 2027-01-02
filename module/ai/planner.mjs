/**
 * Rule-based computer opponent, step 1: where to deploy and where to move.
 * Plans only; `opponent-app.mjs` shows a plan and executes it after the GM confirms.
 *
 * A unit is every token of one unit actor on the scene, one per model. It is set up in the
 * system's squad formation and moves as a rigid body, so it keeps that shape.
 * Bases are treated as circles of their longer radius (safe for ovals).
 * No rule values are introduced here: move, control score, contest range, combat range and
 * deployment zones all come from the unit, the objective marker or the system constants.
 */
import { SPEARHEAD_BOARD, SYSTEM_ID } from "../constants.mjs";
import { getPixelsPerInch, measureEdgeToEdgeInches } from "../canvas/measurement.mjs";
import { getTokenBaseRadiiPx, getUnitMoveAllowance } from "../canvas/move-limiter.mjs";
import { getTerrainWorldPolygon, isPointInPolygon, closestPointOnSegment } from "../canvas/terrain-geometry.mjs";
import { validateTokenPlacement } from "../canvas/deployment-validator.mjs";
import { computeSquadFormationOffsets } from "../canvas/squad-drop.mjs";

/** Pixels kept between bases and walls, so integer token positions never touch. */
const GAP = 2;

const isAlive = (actor) =>
  Number(actor?.system?.health?.value ?? 1) > 0 && Number(actor?.system?.models?.value ?? 1) > 0;

export const isUnitToken = (doc) =>
  doc?.actor?.type === "unit" && !doc.actor.getFlag(SYSTEM_ID, "isBattlefieldToken") && isAlive(doc.actor);

/** Living model tokens of a unit actor on this scene. */
export const squadTokens = (scene, actorId) => scene.tokens.filter((t) => t.actorId === actorId && isUnitToken(t));

/** Models still alive: damage may have been recorded on the actor or on one of its tokens. */
export const aliveModels = (actor, tokens) =>
  Math.max(0, Math.min(...[actor, ...tokens.map((t) => t.actor)].map((a) => Number(a.system.models?.value ?? 1))));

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
 * Everything a unit must stay clear of. `offsets` are its models' places relative to the
 * point being planned; each base of `radius` is tested on its own.
 * `keepOutOfCombat` keeps the unit outside enemy combat range while moving.
 */
function buildObstacles({ scene, ppi, radius, offsets, ignoreIds, fly = false, mySide = "", keepOutOfCombat = false }) {
  const walls = [];
  const circles = [];
  for (const doc of scene.tokens) {
    if (ignoreIds.has(doc.id)) continue;
    if (doc.actor?.type === "terrain") {
      if (!fly) walls.push(getTerrainWorldPolygon(doc, ppi));
    } else if (isUnitToken(doc)) {
      const enemy = doc.actor.system.side !== mySide;
      const extra = keepOutOfCombat && enemy ? SPEARHEAD_BOARD.combatRangeInches * ppi : 0;
      circles.push({ ...centerOf(doc, ppi), dist: radius + radiusOf(doc, ppi) + extra + GAP });
    }
  }
  const board = boardRect();
  /** Radius of the circle around the planned point that holds every base */
  const spread = Math.max(...offsets.map((o) => Math.hypot(o.x, o.y)));
  const at = (p, o) => ({ x: p.x + o.x, y: p.y + o.y });
  const inBoard = (p) =>
    p.x >= board.x + radius &&
    p.y >= board.y + radius &&
    p.x <= board.x + board.width - radius &&
    p.y <= board.y + board.height - radius;
  // A base that already sits inside the safety gap (hand-dragged, or rounded) may only move away
  const circleClear = (a, b, c) => segPointDist(a, b, c) >= Math.min(c.dist, Math.hypot(a.x - c.x, a.y - c.y)) - 1e-6;
  const wallClear = (a, b, poly) =>
    segPolygonDist(a, b, poly) >= Math.min(radius + GAP, segPolygonDist(a, a, poly)) - 1e-6;
  /** Can the unit travel in a straight line from `a` to `b`? */
  const clear = (a, b) =>
    offsets.every((o) => inBoard(at(b, o))) &&
    circles.every((c) => segPointDist(a, b, c) >= c.dist + spread || offsets.every((o) => circleClear(at(a, o), at(b, o), c))) &&
    walls.every((poly) => segPolygonDist(a, b, poly) >= radius + GAP + spread || offsets.every((o) => wallClear(at(a, o), at(b, o), poly)));
  const free = (p) =>
    offsets.every((o) => {
      const q = at(p, o);
      return (
        inBoard(q) &&
        circles.every((c) => Math.hypot(q.x - c.x, q.y - c.y) >= c.dist) &&
        walls.every((poly) => segPolygonDist(q, q, poly) >= radius + GAP)
      );
    });
  return { walls, circles, spread, clear, free };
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

const inRangeAt = (objective, center, radius, ppi) => {
  const o = centerOf(objective, ppi);
  return (Math.hypot(center.x - o.x, center.y - o.y) - radiusOf(objective, ppi) - radius) / ppi <= contestRange(objective);
};

/** Control scores at an objective, counted as the system counts them, not counting unit `exceptId`. */
function scoresAt(scene, objective, side, exceptId) {
  const placed = new Map();
  for (const doc of scene.tokens) placed.set(doc.actorId, (placed.get(doc.actorId) ?? 0) + 1);
  const bonus = new Set();
  let mine = 0;
  let theirs = 0;
  for (const doc of scene.tokens) {
    if (doc.actorId === exceptId || !isUnitToken(doc)) continue;
    if (measureEdgeToEdgeInches(objective, doc) > contestRange(objective) + 0.03) continue;
    const sys = doc.actor.system;
    let score = sys.totalControlScore || 0;
    if (placed.get(doc.actorId) > 1 || !sys.base?.tokenRepresentsUnit) {
      score = sys.control || 0;
      if (!bonus.has(doc.actorId)) score += sys.turnState?.controlBonus || 0;
      bonus.add(doc.actorId);
    }
    if (sys.side === side) mine += Math.max(0, score);
    else theirs += Math.max(0, score);
  }
  return { mine, theirs };
}

const inches = (px, ppi) => (px / ppi).toFixed(1);
const shortName = (objective) => objective.name.split(" — ")[0];

/**
 * Where should this unit move? `docs` are its model tokens. `claimed` holds ids of objectives
 * other friendly units are already heading to this turn.
 * Returns `{ type: "move", members, ... }` or `{ type: "hold", reason }`.
 */
export function planMove(scene, docs, label, claimed = new Set()) {
  const ppi = getPixelsPerInch(scene);
  const actor = docs[0].actor;
  const actorId = docs[0].actorId;
  const side = actor.system.side;
  const hold = (reason, objectiveId = null) => ({ type: "hold", name: label, reason, objectiveId });

  for (const doc of docs) {
    const engaged = scene.tokens.find(
      (o) =>
        isUnitToken(o) &&
        o.actor.system.side !== side &&
        measureEdgeToEdgeInches(doc, o) <= SPEARHEAD_BOARD.combatRangeInches
    );
    if (engaged) return hold(`與「${engaged.name}」處於近戰，第一版不自動撤退。`);
  }

  const objectives = objectiveDocs(scene);
  if (!objectives.length) return hold("場上沒有目標點。");

  const radius = Math.max(...docs.map((d) => radiusOf(d, ppi)));
  const centers = docs.map((d) => centerOf(d, ppi));
  const start = {
    x: centers.reduce((n, c) => n + c.x, 0) / centers.length,
    y: centers.reduce((n, c) => n + c.y, 0) / centers.length
  };
  const offsets = centers.map((c) => ({ x: c.x - start.x, y: c.y - start.y }));
  /** How many models would contest the objective with the unit at `p` */
  const count = (o, p) => offsets.filter((f) => inRangeAt(o, { x: p.x + f.x, y: p.y + f.y }, radius, ppi)).length;

  const view = objectives.map((o) => {
    const s = scoresAt(scene, o, side, actorId);
    return { o, ...s, here: count(o, start), center: centerOf(o, ppi) };
  });

  const needed = view.find((v) => v.here && v.mine <= v.theirs);
  if (needed) {
    return hold(`留在${shortName(needed.o)}：沒有本單位時控制分數是 ${needed.mine} 比 ${needed.theirs}。`, needed.o.id);
  }

  const obstacles = buildObstacles({
    scene, ppi, radius, offsets, ignoreIds: new Set(docs.map((d) => d.id)),
    fly: isFlying(actor), mySide: side, keepOutOfCombat: true
  });
  const { spread } = obstacles;

  // Turning points: around wall corners and other bases, far enough out for the whole unit
  const corners = [];
  for (const poly of obstacles.walls) for (const v of poly) corners.push(...ring(v, (radius + spread + GAP) * 1.15, 8));
  for (const c of obstacles.circles) corners.push(...ring(c, (c.dist + spread) * 1.05, 8));

  const goals = view.map((v) => {
    const reach = contestRange(v.o) * ppi + radiusOf(v.o, ppi) + radius - GAP;
    const radii = [reach * 0.5, reach, reach + spread * 0.7];
    return [v.center, ...radii.flatMap((r) => ring(v.center, r, 16))].filter((p) => count(v.o, p) && obstacles.free(p));
  });

  const nodes = [...corners.filter(obstacles.free), ...goals.flat()];
  const paths = shortestPaths(start, nodes, obstacles.clear);

  const budget = Math.max(0, Number(getUnitMoveAllowance(actor).maxInches) || 0) * ppi - GAP;
  const options = view.map((v, i) => {
    // Reachable this turn first, then as many models in range as possible, then the shorter way
    const rank = (g) => [paths.length(g) > budget ? 1 : 0, paths.length(g) > budget ? 0 : -count(v.o, g), paths.length(g)];
    const better = (a, b) => {
      const x = rank(a);
      const y = rank(b);
      return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) < 0;
    };
    let target = null;
    for (const g of goals[i]) if (paths.length(g) < Infinity && (!target || better(g, target))) target = g;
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
  if (!best) return hold("整組沒有可走的路（可能被擋住，或隊形太寬過不去）。");
  // Stay put unless moving brings more models into range
  if (best.here && !best.partial && (best.length > budget || count(best.o, best.target) <= best.here)) {
    return hold(`已在${shortName(best.o)}的控制範圍內。`, best.o.id);
  }

  const route = truncatePath(start, paths.pathTo(best.target), budget);
  if (!route.length) return hold("移動力不足以前進，或整組被擋住。");

  const members = docs.map((doc, i) => {
    const box = getTokenBaseRadiiPx(doc, ppi);
    const waypoints = route.map((p) => ({
      x: Math.round(p.x + offsets[i].x - box.boxW / 2),
      y: Math.round(p.y + offsets[i].y - box.boxH / 2)
    }));
    return { tokenId: doc.id, from: { x: doc.x, y: doc.y }, waypoints };
  });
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
      ? `整組走 ${inches(walked, ppi)}"，${count(best.o, route.at(-1))}/${docs.length} 個模型進入控制範圍${detour}。`
      : `本回合整組走 ${inches(walked, ppi)}" 靠近${detour}${best.partial ? "；目前沒有能進入範圍的路" : ""}。`);

  return {
    type: "move",
    name: label,
    objectiveId: best.o.id,
    members,
    route: [start, ...route],
    ends: offsets.map((f) => ({ x: route.at(-1).x + f.x, y: route.at(-1).y + f.y })),
    radius,
    distanceInches: walked / ppi,
    reason
  };
}

/**
 * Where should this unit be set up? `actor` is a unit of the computer's force;
 * `docs` are the tokens of it already on the scene. Places one token per living model.
 */
export function planDeployment(scene, actor, docs, label, deploymentMode, claimed = new Set(), sideOverride = null) {
  const ppi = getPixelsPerInch(scene);
  const board = boardRect();
  const count = aliveModels(actor, docs);
  const probe = {
    id: null,
    parent: scene,
    actor,
    width: docs[0]?.width ?? actor.prototypeToken.width,
    height: docs[0]?.height ?? actor.prototypeToken.height
  };
  const box = getTokenBaseRadiiPx(probe, ppi);
  const radius = Math.max(box.rx, box.ry);
  const side = sideOverride || actor.system.side;
  const sideLabel = side === "defender" ? "防守方" : "進攻方";
  const ignoreIds = new Set(docs.map((d) => d.id));
  const objectives = objectiveDocs(scene);
  const open = objectives.filter((o) => !claimed.has(o.id));
  const targets = open.length ? open : objectives;

  const inTerritory = (p) =>
    validateTokenPlacement({
      tokenDoc: probe, destX: Math.round(p.x - box.boxW / 2), destY: Math.round(p.y - box.boxH / 2),
      ruleId: "deploy_phase", deploymentMode, otherDocs: Array.from(scene.tokens), sideOverride: side
    }).ok;

  const grid = [];
  for (let y = board.y + radius; y <= board.y + board.height - radius; y += ppi / 2) {
    for (let x = board.x + radius; x <= board.x + board.width - radius; x += ppi / 2) {
      let best = { d: 0, o: null };
      for (const o of targets) {
        const c = centerOf(o, ppi);
        const d = Math.hypot(x - c.x, y - c.y);
        if (!best.o || d < best.d) best = { d, o };
      }
      grid.push({ x, y, ...best });
    }
  }
  grid.sort((a, b) => a.d - b.d);

  // The squad tool's formations, upright and turned a quarter
  for (const formation of ["twoRows", "cluster", "line"]) {
    const size = (radius * 2) / ppi;
    const shape = computeSquadFormationOffsets(count, size, size, ppi, formation);
    for (const offsets of [shape, shape.map((o) => ({ x: -o.y, y: o.x }))]) {
      const obstacles = buildObstacles({ scene, ppi, radius, offsets, ignoreIds, mySide: side });
      const spot = grid.find((p) => obstacles.free(p) && offsets.every((o) => inTerritory({ x: p.x + o.x, y: p.y + o.y })));
      if (!spot) continue;
      const ends = offsets.map((o) => ({ x: spot.x + o.x, y: spot.y + o.y }));
      const members = ends.map((p, i) => ({
        tokenId: docs[i]?.id ?? null,
        from: docs[i] ? { x: docs[i].x, y: docs[i].y } : null,
        position: { x: Math.round(p.x - box.boxW / 2), y: Math.round(p.y - box.boxH / 2) }
      }));
      return {
        type: "deploy",
        actorId: actor.id,
        name: label,
        side,
        objectiveId: spot.o?.id ?? null,
        members,
        route: [{ x: spot.x, y: spot.y }],
        ends,
        radius,
        reason:
          `部署 ${count} 個模型在${sideLabel}領地` +
          (spot.o ? `，靠近${shortName(spot.o)}（距離 ${inches(spot.d, ppi)}"）。` : "。")
      };
    }
  }
  return { type: "hold", name: label, side, reason: `${sideLabel}部署區找不到放得下整組（${count} 個模型）的位置。` };
}
