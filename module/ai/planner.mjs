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
import {
  getTerrainWorldPolygon,
  isPointInPolygon,
  closestPointOnSegment,
  evaluateUnitTerrainStatus
} from "../canvas/terrain-geometry.mjs";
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
export function planMove(scene, docs, label, claimed = new Set(), profile = null) {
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

  const holdMargin = Number(profile?.objectiveHoldMargin ?? 0);
  const needed = view.find((v) => v.here && v.mine <= v.theirs + holdMargin);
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

  const fullWaypoints = paths.pathTo(best.target);
  const route = truncatePath(start, fullWaypoints, budget);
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
  const hasRanged = (actor.items || []).some((i) => i.type === "weapon" && i.system?.weaponType === "ranged") && !actor.system?.turnState?.shot;
  const enemyWithin12 = scene.tokens.some(
    (o) => isUnitToken(o) && o.actor.system.side !== side && docs.some((d) => measureEdgeToEdgeInches(d, o) <= 12.5)
  );
  const suggestRun = !arrives && !best.partial && !hasRanged && !enemyWithin12 && !actor.system?.turnState?.moveCapOverride;

  const detour = route.length > 1 ? "，繞過牆或其他單位" : "";
  const reason =
    `前往${shortName(best.o)}（目前控制分數 我方 ${best.mine}、對手 ${best.theirs}）。` +
    (arrives
      ? `整組走 ${inches(walked, ppi)}"，${count(best.o, route.at(-1))}/${docs.length} 個模型進入控制範圍${detour}。`
      : suggestRun
        ? `距離較遠且無射擊／12" 內敵軍，建議奔跑（移動 + 1D6"）加速搶點${detour}。`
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
    suggestRun,
    baseMoveInches: Math.max(0, Number(getUnitMoveAllowance(actor).maxInches) || 0),
    fullPath: suggestRun ? fullWaypoints : null,
    startPoint: start,
    offsets,
    reason
  };
}

/**
 * Where should this unit be set up? `actor` is a unit of the computer's force;
 * `docs` are the tokens of it already on the scene. Places one token per living model.
 */
/**
 * Extend a planned move route using a rolled Run distance (`baseMove + 1D6` inches).
 */
export function extendRouteForRun(docs, startPoint, fullPath, offsets, totalInches, ppi) {
  const budget = Math.max(0, Number(totalInches) || 0) * ppi - GAP;
  const route = truncatePath(startPoint, fullPath, budget);
  if (!route.length) return null;
  return {
    route: [startPoint, ...route],
    members: toMemberWaypoints(docs, route, offsets, ppi),
    ends: offsets.map((f) => ({ x: route.at(-1).x + f.x, y: route.at(-1).y + f.y }))
  };
}

/**
 * Tactical deployment ordering:
 * 1) Tough frontline / high-model melee screens & monsters deploy first near objectives.
 * 2) Ranged units & fragile heroes deploy afterwards (and receive a Cover bonus near terrain).
 */
export function sortForDeployment(units, profile = null) {
  if (typeof profile?.sortForDeployment === "function") {
    return profile.sortForDeployment(units);
  }
  const score = (actor) => {
    const items = actor.items || [];
    const hasRanged = items.some((i) => i.type === "weapon" && i.system?.weaponType === "ranged");
    const isHero = (actor.system?.keywords || []).some((k) => /HERO|英雄/i.test(k));
    const maxHp = Number(actor.system?.health?.max ?? actor.system?.health?.value ?? 1);
    const models = Number(actor.system?.models?.max ?? 1);
    // Lower score deploys first (frontline)
    let rank = 0;
    if (hasRanged) rank += 200;
    if (isHero && models === 1) rank += 120;
    rank -= Math.min(80, maxHp * 2);
    rank -= Math.min(40, models * 3);
    return rank;
  };
  return [...units].sort((a, b) => score(a) - score(b));
}

export function planDeployment(scene, actor, docs, label, deploymentMode, claimed = new Set(), sideOverride = null, profile = null) {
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

  const isRangedUnit = (actor.items || []).some((i) => i.type === "weapon" && i.system?.weaponType === "ranged");
  const coverBonusIn = typeof profile?.coverBonusInches === "function"
    ? Number(profile.coverBonusInches(actor)) || 0
    : (isRangedUnit ? 1.5 : 0);
  const terrainDocs = scene.tokens.filter((t) => t.actor?.type === "terrain");
  const unitFlying = isFlying(actor);

  const inTerritory = (p) =>
    validateTokenPlacement({
      tokenDoc: probe,
      destX: Math.round(p.x - box.boxW / 2),
      destY: Math.round(p.y - box.boxH / 2),
      ruleId: "deploy_phase",
      deploymentMode,
      otherDocs: Array.from(scene.tokens),
      sideOverride: side
    }).ok;

  const buildGrid = (stepPx, objList) => {
    const out = [];
    const padX = Math.max(4, Math.min(box.rx, box.ry));
    const padY = padX;
    for (let y = board.y + padY; y <= board.y + board.height - padY; y += stepPx) {
      for (let x = board.x + padX; x <= board.x + board.width - padX; x += stepPx) {
        let best = { d: 0, o: null };
        for (const o of objList) {
          const c = centerOf(o, ppi);
          const d = Math.hypot(x - c.x, y - c.y);
          if (!best.o || d < best.d) best = { d, o };
        }
        let sortKey = best.d;
        let inCover = false;
        if (coverBonusIn > 0 && terrainDocs.length) {
          const ts = evaluateUnitTerrainStatus({
            cx: x,
            cy: y,
            rx: box.rx,
            ry: box.ry,
            terrainDocs,
            ppi,
            isFlying: unitFlying
          });
          if (ts.hasCover) {
            inCover = true;
            sortKey -= coverBonusIn * ppi; // Prefer holding Cover near terrain
          }
        }
        out.push({ x, y, ...best, sortKey, inCover });
      }
    }
    out.sort((a, b) => a.sortKey - b.sortKey);
    return out;
  };

  // Use real base dimensions (not inflated circle) for oval cavalry & monsters so they fit cleanly
  const sizeW = box.boxW / ppi;
  const sizeH = box.boxH / ppi;
  const tryFit = (grid, rad) => {
    for (const formation of ["twoRows", "cluster", "line"]) {
      const shape = computeSquadFormationOffsets(count, sizeW, sizeH, ppi, formation);
      for (const offsets of [shape, shape.map((o) => ({ x: -o.y, y: o.x }))]) {
        const obstacles = buildObstacles({ scene, ppi, radius: rad, offsets, ignoreIds, mySide: side });
        const spot = grid.find(
          (p) => obstacles.free(p) && offsets.every((o) => inTerritory({ x: p.x + o.x, y: p.y + o.y }))
        );
        if (!spot) continue;
        return { spot, offsets, rad };
      }
    }
    return null;
  };

  // 1st pass: 0.5" grid with conservative radius (fast, extra margin for ovals)
  // 2nd pass: 0.25" grid with tighter base radius (fits large monsters & cavalry in diagonal wedges)
  // 3rd pass: allow sharing already-claimed objectives on the 0.25" grid
  const minR = Math.min(box.rx, box.ry);
  const attempts = [
    { step: ppi / 2, rad: radius, objs: targets },
    { step: ppi / 4, rad: radius, objs: targets },
    { step: ppi / 4, rad: minR, objs: targets },
    { step: ppi / 4, rad: minR, objs: objectives }
  ];

  let found = null;
  for (const a of attempts) {
    const grid = buildGrid(a.step, a.objs);
    found = tryFit(grid, a.rad);
    if (found) break;
  }

  if (found) {
    const { spot, offsets, rad } = found;
    const ends = offsets.map((o) => ({ x: spot.x + o.x, y: spot.y + o.y }));
    const members = ends.map((p, i) => ({
      tokenId: docs[i]?.id ?? null,
      from: docs[i] ? { x: docs[i].x, y: docs[i].y } : null,
      position: { x: Math.round(p.x - box.boxW / 2), y: Math.round(p.y - box.boxH / 2) }
    }));
    const coverNote = spot.inCover ? "（優先佔據掩蔽）" : "";
    return {
      type: "deploy",
      actorId: actor.id,
      name: label,
      side,
      objectiveId: spot.o?.id ?? null,
      members,
      route: [{ x: spot.x, y: spot.y }],
      ends,
      radius: rad,
      reason:
        `部署 ${count} 個模型在${sideLabel}領地` +
        (spot.o ? `，靠近${shortName(spot.o)}（距離 ${inches(spot.d, ppi)}"）${coverNote}。` : `${coverNote}。`)
    };
  }
  return { type: "hold", name: label, side, reason: `${sideLabel}部署區找不到放得下整組（${count} 個模型）的位置。` };
}

/* -------------------------------------------------------------------------- */
/*  Full-match Spearhead Phase Planners (v2.2.0)                              */
/* -------------------------------------------------------------------------- */

export const isDestroyed = (actor, docs = []) =>
  !isAlive(actor) || docs.length === 0;

export const livingEnemies = (scene, mySide) =>
  scene.tokens.filter((t) => isUnitToken(t) && t.actor?.system?.side !== mySide);

const minSquadDistToToken = (docs, targetDoc) => {
  let best = Infinity;
  for (const d of docs) {
    best = Math.min(best, measureEdgeToEdgeInches(d, targetDoc));
  }
  return best;
};

const isSquadEngaged = (scene, docs, mySide) => {
  const enemies = livingEnemies(scene, mySide);
  return enemies.some((e) => minSquadDistToToken(docs, e) <= SPEARHEAD_BOARD.combatRangeInches + 1e-3);
};

const hasShootInCombat = (weapon) => {
  if (weapon?.system?.abilities?.shootInCombat) return true;
  const raw = JSON.stringify(weapon?.system?.keywords ?? []).toLowerCase();
  const desc = String(weapon?.system?.description ?? "").toLowerCase();
  return raw.includes("shoot in combat") || desc.includes("shoot in combat");
};

const isContestingObjective = (scene, tokenDoc) =>
  objectiveDocs(scene).some((o) => measureEdgeToEdgeInches(o, tokenDoc) <= contestRange(o) + 0.03);

const pickBestEnemy = (scene, docs, candidates, { prioritizeHeroes = false } = {}) => {
  if (!candidates.length) return null;
  const isHeroToken = (t) => (t.actor?.system?.keywords || []).some((k) => /HERO|英雄/i.test(k));
  return [...candidates].sort((a, b) => {
    if (prioritizeHeroes) {
      const hA = isHeroToken(a) ? 0 : 1;
      const hB = isHeroToken(b) ? 0 : 1;
      if (hA !== hB) return hA - hB;
    }
    const objA = isContestingObjective(scene, a) ? 0 : 1;
    const objB = isContestingObjective(scene, b) ? 0 : 1;
    if (objA !== objB) return objA - objB;
    const hpA = Number(a.actor?.system?.health?.value ?? 999);
    const hpB = Number(b.actor?.system?.health?.value ?? 999);
    if (hpA !== hpB) return hpA - hpB;
    return minSquadDistToToken(docs, a) - minSquadDistToToken(docs, b);
  })[0];
};

const squadGeometry = (docs, ppi) => {
  const radius = Math.max(...docs.map((d) => radiusOf(d, ppi)));
  const centers = docs.map((d) => centerOf(d, ppi));
  const start = {
    x: centers.reduce((n, c) => n + c.x, 0) / centers.length,
    y: centers.reduce((n, c) => n + c.y, 0) / centers.length
  };
  const offsets = centers.map((c) => ({ x: c.x - start.x, y: c.y - start.y }));
  return { radius, centers, start, offsets };
};

const toMemberWaypoints = (docs, route, offsets, ppi) =>
  docs.map((doc, i) => {
    const box = getTokenBaseRadiiPx(doc, ppi);
    const waypoints = route.map((p) => ({
      x: Math.round(p.x + offsets[i].x - box.boxW / 2),
      y: Math.round(p.y + offsets[i].y - box.boxH / 2)
    }));
    return { tokenId: doc.id, from: { x: doc.x, y: doc.y }, waypoints };
  });

/**
 * Hero Phase: pick the next unused hero-timing ability on a living AI unit.
 */
export function planHeroAbility(scene, units, side, usedKeys = new Set(), labelFn = (a) => a.name) {
  for (const actor of units) {
    const docs = squadTokens(scene, actor.id);
    if (!docs.length) continue;
    for (const item of actor.items || []) {
      if (item.type !== "ability") continue;
      const timing = String(item.system?.timing || "").toLowerCase();
      if (timing !== "hero" && timing !== "herophase") continue;
      if (item.system?.oncePer !== "none" && item.system?.used) continue;
      const key = `${actor.id}:${item.id}`;
      if (usedKeys.has(key)) continue;
      const rollHint = item.system?.rollFormula
        ? `（擲 ${item.system.rollFormula}${Number(item.system.targetRoll) > 0 ? `，需求 ${item.system.targetRoll}+` : ""}）`
        : "";
      return {
        type: "ability",
        unitId: key,
        actorId: actor.id,
        itemId: item.id,
        name: `${labelFn(actor)}：${item.name}`,
        abilityName: item.name,
        side,
        reason: `英雄階段發動技能「${item.name}」${rollHint}。`
      };
    }
  }
  return null;
}

/**
 * Movement Phase (Reinforcements): place a destroyed unit with REINFORCEMENTS wholly
 * within 6" of board edge in friendly territory and >6" from all enemy units.
 */
export function planReinforcement(scene, actor, label, deploymentMode, side) {
  if (!actor?.system?.isReinforcements || actor.system.reinforcementUsed) return null;
  const existing = squadTokens(scene, actor.id);
  if (existing.length > 0 && isAlive(actor)) return null;

  const ppi = getPixelsPerInch(scene);
  const board = boardRect();
  const count = Math.max(1, Number(actor.system.models?.max ?? 1));
  const probe = {
    id: null,
    parent: scene,
    actor,
    width: actor.prototypeToken?.width ?? 1,
    height: actor.prototypeToken?.height ?? 1
  };
  const box = getTokenBaseRadiiPx(probe, ppi);
  const radius = Math.max(box.rx, box.ry);
  const sideLabel = side === "defender" ? "防守方" : "進攻方";
  const objectives = objectiveDocs(scene);

  const validAt = (p) =>
    validateTokenPlacement({
      tokenDoc: probe,
      destX: Math.round(p.x - box.boxW / 2),
      destY: Math.round(p.y - box.boxH / 2),
      ruleId: "standard_reinforce",
      deploymentMode,
      otherDocs: Array.from(scene.tokens),
      sideOverride: side
    }).ok;

  const grid = [];
  for (let y = board.y + radius; y <= board.y + board.height - radius; y += ppi / 2) {
    for (let x = board.x + radius; x <= board.x + board.width - radius; x += ppi / 2) {
      let best = { d: 0, o: null };
      for (const o of objectives) {
        const c = centerOf(o, ppi);
        const d = Math.hypot(x - c.x, y - c.y);
        if (!best.o || d < best.d) best = { d, o };
      }
      grid.push({ x, y, ...best });
    }
  }
  grid.sort((a, b) => a.d - b.d);

  for (const formation of ["twoRows", "cluster", "line"]) {
    const size = (radius * 2) / ppi;
    const shape = computeSquadFormationOffsets(count, size, size, ppi, formation);
    for (const offsets of [shape, shape.map((o) => ({ x: -o.y, y: o.x }))]) {
      const obstacles = buildObstacles({ scene, ppi, radius, offsets, ignoreIds: new Set(), mySide: side });
      const spot = grid.find((p) => obstacles.free(p) && offsets.every((o) => validAt({ x: p.x + o.x, y: p.y + o.y })));
      if (!spot) continue;
      const ends = offsets.map((o) => ({ x: spot.x + o.x, y: spot.y + o.y }));
      const members = ends.map((p) => ({
        tokenId: null,
        from: null,
        position: { x: Math.round(p.x - box.boxW / 2), y: Math.round(p.y - box.boxH / 2) }
      }));
      return {
        type: "reinforce",
        unitId: actor.id,
        actorId: actor.id,
        name: label,
        side,
        objectiveId: spot.o?.id ?? null,
        members,
        route: [{ x: spot.x, y: spot.y }],
        ends,
        radius,
        reason:
          `呼叫增援！在${sideLabel}領地邊緣 6" 內、距離敵軍 6" 外放置 ${count} 個模型` +
          (spot.o ? `（靠近${shortName(spot.o)}，距離 ${inches(spot.d, ppi)}"）。` : "。")
      };
    }
  }
  return null;
}

/**
 * Shooting Phase: pick the best living enemy within range of this unit's ranged weapons.
 * Strictly honors Spearhead rules (cannot shoot if Ran/Retreated; engaged units need Shoot in Combat;
 * checks Cover via rotated terrain geometry).
 */
export function planShoot(scene, docs, label, mySide, profile = null) {
  if (!docs.length) return null;
  const actor = docs[0].actor;
  const ts = actor.system?.turnState ?? {};
  if (ts.shot || ts.ran || ts.retreated) return null;

  const ranged = actor.items.filter((i) => i.type === "weapon" && i.system?.weaponType === "ranged");
  if (!ranged.length) return null;

  const engaged = isSquadEngaged(scene, docs, mySide);
  const usable = engaged ? ranged.filter(hasShootInCombat) : ranged;
  if (!usable.length) return null;

  const enemies = livingEnemies(scene, mySide);
  if (!enemies.length) return null;

  const maxRange = Math.max(...usable.map((w) => Number(w.system?.range) || 0));
  const inRange = enemies.filter((e) => minSquadDistToToken(docs, e) <= maxRange + 0.05);
  if (!inRange.length) return null;

  const prioritizeHeroes = Boolean(profile?.prioritizeHeroTargets?.(actor));
  const target = pickBestEnemy(scene, docs, inRange, { prioritizeHeroes });
  const distIn = minSquadDistToToken(docs, target);
  const weaponsInRange = usable.filter((w) => distIn <= (Number(w.system?.range) || 0) + 0.05);
  if (!weaponsInRange.length) return null;

  const ppi = getPixelsPerInch(scene);
  const tc = centerOf(target, ppi);
  const tBase = getTokenBaseRadiiPx(target, ppi);
  const terrainDocs = scene.tokens.filter((t) => t.actor?.type === "terrain");
  const tStatus = evaluateUnitTerrainStatus({
    cx: tc.x,
    cy: tc.y,
    rx: tBase.rx,
    ry: tBase.ry,
    terrainDocs,
    ppi,
    isFlying: isFlying(target.actor)
  });

  return {
    type: "shoot",
    unitId: actor.id,
    actorId: actor.id,
    name: label,
    targetTokenId: target.id,
    targetName: target.name,
    weaponIds: weaponsInRange.map((w) => w.id),
    weaponNames: weaponsInRange.map((w) => w.name),
    targetInCover: Boolean(tStatus.hasCover),
    distanceIn: distIn,
    attackingModels: aliveModels(actor, docs),
    route: [centerOf(docs[0], ppi), tc],
    ends: [tc],
    radius: radiusOf(target, ppi),
    reason:
      `射擊「${target.name}」（距離 ${distIn.toFixed(1)}"，使用 ${weaponsInRange.map((w) => w.name).join("、")}` +
      `${tStatus.hasCover ? "，目標有掩蔽 -1 命中" : ""}）。確認後擲命中與造傷，由對手擲豁免！`
  };
}

/**
 * Charge Phase: plan a charge against the closest reachable enemy within 12" (max 2D6").
 * Per strict Spearhead rule, if the 2D6 roll is too short to finish within 0.5", the charge fails
 * and the unit does NOT move.
 */
export function planCharge(scene, docs, label, mySide, profile = null) {
  if (!docs.length) return null;
  const actor = docs[0].actor;
  const ts = actor.system?.turnState ?? {};
  if (ts.charged || ts.ran || ts.retreated) return null;
  if (isSquadEngaged(scene, docs, mySide)) return null;

  const enemies = livingEnemies(scene, mySide);
  if (!enemies.length) return null;

  const maxRoll = typeof profile?.maxChargeRoll === "function"
    ? Math.max(2, Math.min(12, Number(profile.maxChargeRoll(actor)) || 12))
    : 12;

  const candidates = enemies
    .map((e) => ({ doc: e, distIn: minSquadDistToToken(docs, e) }))
    .filter((x) => x.distIn > SPEARHEAD_BOARD.combatRangeInches - 1e-3 && x.distIn <= 12.5)
    .sort((a, b) => a.distIn - b.distIn);
  if (!candidates.length) return null;

  const pick = candidates[0];
  const neededRoll = Math.max(2, Math.ceil(pick.distIn - 0.5 - 1e-3));
  if (neededRoll > maxRoll) return null;

  const ppi = getPixelsPerInch(scene);
  const tc = centerOf(pick.doc, ppi);
  const sc = centerOf(docs[0], ppi);
  return {
    type: "charge",
    unitId: actor.id,
    actorId: actor.id,
    name: label,
    targetTokenId: pick.doc.id,
    targetName: pick.doc.name,
    distanceIn: pick.distIn,
    neededRoll,
    route: [sc, tc],
    ends: [tc],
    radius: radiusOf(pick.doc, ppi),
    reason: `嘗試衝鋒「${pick.doc.name}」（邊對邊距離 ${pick.distIn.toFixed(1)}"，需擲出 ${neededRoll}+ 進入 0.5" 內；失敗則原地不動）。`
  };
}

/**
 * Find a collision-free landing spot for a charging squad within 0.5" of `targetDoc`
 * using at most `rollTotal` inches of movement.
 */
export function findChargeLanding(scene, docs, targetDoc, rollTotal, mySide) {
  const ppi = getPixelsPerInch(scene);
  const actor = docs[0].actor;
  const { radius, start, offsets } = squadGeometry(docs, ppi);
  const budget = Math.max(0, Number(rollTotal) || 0) * ppi - GAP;
  const obstacles = buildObstacles({
    scene,
    ppi,
    radius,
    offsets,
    ignoreIds: new Set(docs.map((d) => d.id)),
    fly: isFlying(actor),
    mySide,
    keepOutOfCombat: false
  });
  const targetCenter = centerOf(targetDoc, ppi);
  const targetR = radiusOf(targetDoc, ppi);
  const contactDist = targetR + radius + GAP;
  const maxFinishDist = targetR + radius + 0.5 * ppi - 1;

  const candidates = [];
  for (const r of [contactDist, (contactDist + maxFinishDist) / 2, maxFinishDist]) {
    for (const p of ring(targetCenter, r, 24)) {
      const dist = Math.hypot(p.x - start.x, p.y - start.y);
      if (dist > budget + 1) continue;
      if (!obstacles.free(p)) continue;
      const ends = offsets.map((o) => ({ x: p.x + o.x, y: p.y + o.y }));
      const closestEnd = Math.min(...ends.map((e) => Math.hypot(e.x - targetCenter.x, e.y - targetCenter.y) - targetR - radius));
      if (closestEnd > 0.5 * ppi + 1) continue;
      if (obstacles.clear(start, p)) {
        candidates.push({ p, dist });
      }
    }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.dist - b.dist);
  const best = candidates[0].p;
  return {
    members: toMemberWaypoints(docs, [best], offsets, ppi),
    route: [start, best],
    ends: offsets.map((o) => ({ x: best.x + o.x, y: best.y + o.y })),
    radius
  };
}

/**
 * Combat Phase: pick an engaged enemy target and plan melee Fight (with optional 3" pile-in).
 * Honors strikeOrder (`first` -> `normal` -> `last`) when callers sort units.
 */
export function planFight(scene, docs, label, mySide) {
  if (!docs.length) return null;
  const actor = docs[0].actor;
  const ts = actor.system?.turnState ?? {};
  if (ts.fought) return null;

  const melee = actor.items.filter((i) => i.type === "weapon" && i.system?.weaponType === "melee");
  if (!melee.length) return null;

  const enemies = livingEnemies(scene, mySide);
  const engagedEnemies = enemies.filter((e) => minSquadDistToToken(docs, e) <= SPEARHEAD_BOARD.combatRangeInches + 1e-3);
  if (!engagedEnemies.length) return null;

  const target = pickBestEnemy(scene, docs, engagedEnemies);
  const distIn = minSquadDistToToken(docs, target);
  const ppi = getPixelsPerInch(scene);
  const tc = centerOf(target, ppi);
  const { radius, start, offsets } = squadGeometry(docs, ppi);

  // Optional short pile-in closer to the target if not already near base contact
  let pileInMembers = null;
  if (distIn > 0.55) {
    const obstacles = buildObstacles({
      scene,
      ppi,
      radius,
      offsets,
      ignoreIds: new Set(docs.map((d) => d.id)),
      fly: isFlying(actor),
      mySide,
      keepOutOfCombat: false
    });
    const dx = tc.x - start.x;
    const dy = tc.y - start.y;
    const dLen = Math.hypot(dx, dy);
    if (dLen > 1) {
      const targetR = radiusOf(target, ppi);
      const step = Math.min(3 * ppi - GAP, Math.max(0, dLen - (targetR + radius + GAP)));
      for (const frac of [1, 0.75, 0.5, 0.25]) {
        const p = { x: start.x + (dx / dLen) * step * frac, y: start.y + (dy / dLen) * step * frac };
        if (obstacles.free(p) && obstacles.clear(start, p)) {
          pileInMembers = toMemberWaypoints(docs, [p], offsets, ppi);
          break;
        }
      }
    }
  }

  const strikeOrder = ts.strikeOrder || "normal";
  const strikeLabel = strikeOrder === "first" ? "（先手打擊）" : strikeOrder === "last" ? "（後手打擊）" : "";
  const chargedLabel = ts.charged ? "【已衝鋒】" : "";

  return {
    type: "fight",
    unitId: actor.id,
    actorId: actor.id,
    name: label,
    targetTokenId: target.id,
    targetName: target.name,
    weaponIds: melee.map((w) => w.id),
    weaponNames: melee.map((w) => w.name),
    strikeOrder,
    attackerCharged: Boolean(ts.charged),
    attackingModels: aliveModels(actor, docs),
    distanceIn: distIn,
    pileInMembers,
    route: [start, tc],
    ends: [tc],
    radius: radiusOf(target, ppi),
    reason:
      `${chargedLabel}近戰搏鬥「${target.name}」${strikeLabel}（距離 ${distIn.toFixed(1)}"` +
      `${pileInMembers ? "，先推進 ≤3\"" : ""}，武器：${melee.map((w) => w.name).join("、")}）。確認後擲命中與造傷！`
  };
}

/**
 * Specialized Reserve/Ambush planner:
 * Set up a living unit that has no tokens on the board wholly within `maxCornerIn` (default 6")
 * of a battlefield corner and more than `minEnemyIn` (default 9") from all living enemy units.
 */
export function planCornerAmbush(scene, actor, label, mySide, { maxCornerIn = 6, minEnemyIn = 9 } = {}) {
  const existing = squadTokens(scene, actor.id);
  if (existing.length > 0 || !isAlive(actor)) return null;

  const ppi = getPixelsPerInch(scene);
  const board = boardRect();
  const count = Math.max(1, Number(actor.system?.models?.value ?? actor.system?.models?.max ?? 1));
  const probe = {
    id: null,
    parent: scene,
    actor,
    width: actor.prototypeToken?.width ?? 1,
    height: actor.prototypeToken?.height ?? 1
  };
  const box = getTokenBaseRadiiPx(probe, ppi);
  const radius = Math.max(box.rx, box.ry);
  const enemies = livingEnemies(scene, mySide);
  const objectives = objectiveDocs(scene);
  const cornerPx = maxCornerIn * ppi;

  const corners = [
    { name: "左上角", x: board.x, y: board.y, sx: 1, sy: 1 },
    { name: "右上角", x: board.x + board.width, y: board.y, sx: -1, sy: 1 },
    { name: "左下角", x: board.x, y: board.y + board.height, sx: 1, sy: -1 },
    { name: "右下角", x: board.x + board.width, y: board.y + board.height, sx: -1, sy: -1 }
  ];

  const candidates = [];
  for (const c of corners) {
    for (let dy = box.ry; dy <= cornerPx - box.ry; dy += ppi / 2) {
      for (let dx = box.rx; dx <= cornerPx - box.rx; dx += ppi / 2) {
        const px = c.x + c.sx * dx;
        const py = c.y + c.sy * dy;
        let objDist = Infinity;
        let bestObj = null;
        for (const o of objectives) {
          const oc = centerOf(o, ppi);
          const d = Math.hypot(px - oc.x, py - oc.y);
          if (d < objDist) {
            objDist = d;
            bestObj = o;
          }
        }
        candidates.push({ x: px, y: py, cornerName: c.name, corner: c, objDist, bestObj });
      }
    }
  }
  candidates.sort((a, b) => a.objDist - b.objDist);

  const inCorner = (p, c) => {
    const insideBoard =
      p.x - box.rx >= board.x - 1 &&
      p.y - box.ry >= board.y - 1 &&
      p.x + box.rx <= board.x + board.width + 1 &&
      p.y + box.ry <= board.y + board.height + 1;
    if (!insideBoard) return false;
    const dxFar = Math.abs(p.x - c.x) + box.rx;
    const dyFar = Math.abs(p.y - c.y) + box.ry;
    return dxFar <= cornerPx + 2 && dyFar <= cornerPx + 2;
  };

  const farFromEnemies = (p) =>
    enemies.every((e) => {
      const ec = centerOf(e, ppi);
      const er = radiusOf(e, ppi);
      return (Math.hypot(p.x - ec.x, p.y - ec.y) - er - radius) / ppi > minEnemyIn - 0.05;
    });

  const sizeW = box.boxW / ppi;
  const sizeH = box.boxH / ppi;
  for (const formation of ["twoRows", "cluster", "line"]) {
    const shape = computeSquadFormationOffsets(count, sizeW, sizeH, ppi, formation);
    for (const offsets of [shape, shape.map((o) => ({ x: -o.y, y: o.x }))]) {
      const obstacles = buildObstacles({ scene, ppi, radius: Math.min(box.rx, box.ry), offsets, ignoreIds: new Set(), mySide });
      const spot = candidates.find(
        (cand) =>
          obstacles.free(cand) &&
          offsets.every((o) => {
            const q = { x: cand.x + o.x, y: cand.y + o.y };
            return inCorner(q, cand.corner) && farFromEnemies(q);
          })
      );
      if (!spot) continue;
      const ends = offsets.map((o) => ({ x: spot.x + o.x, y: spot.y + o.y }));
      const members = ends.map((p) => ({
        tokenId: null,
        from: null,
        position: { x: Math.round(p.x - box.boxW / 2), y: Math.round(p.y - box.boxH / 2) }
      }));
      return {
        type: "reinforce",
        unitId: actor.id,
        actorId: actor.id,
        name: label,
        side: mySide,
        objectiveId: spot.bestObj?.id ?? null,
        members,
        route: [{ x: spot.x, y: spot.y }],
        ends,
        radius: Math.min(box.rx, box.ry),
        reason:
          `角落伏擊！於${spot.cornerName} ${maxCornerIn}" 內、距離敵軍 >${minEnemyIn}" 部署 ${count} 個模型` +
          (spot.bestObj ? `（鎖定${shortName(spot.bestObj)}，距離 ${inches(spot.objDist, ppi)}"）。` : "。")
      };
    }
  }
  return null;
}


