import { getPixelsPerInch } from "./measurement.mjs";

/**
 * Normalized [0..1] polygon definitions matching the actual alpha masks of
 * the Spearhead terrain textures in `assets/terrain/`.
 */
const LARGE_L_WALL_UV = [
  [0.01, 0.03],
  [0.99, 0.03],
  [0.99, 0.98],
  [0.90, 0.98],
  [0.90, 0.36],
  [0.01, 0.36]
];

const SMALL_WALL_UV = [
  [0.02, 0.12],
  [0.98, 0.12],
  [0.98, 0.88],
  [0.02, 0.88]
];

const CRYPT_RECT_UV = [
  [0.04, 0.02],
  [0.96, 0.02],
  [0.96, 0.98],
  [0.04, 0.98]
];

function resolveTerrainUV(tokenDoc) {
  const src = String(tokenDoc?.texture?.src || tokenDoc?.actor?.img || "").toLowerCase();
  const sizeCat = String(tokenDoc?.actor?.system?.sizeCategory || "").toLowerCase();
  if (src.includes("crypt")) return CRYPT_RECT_UV;
  if (src.includes("large") || sizeCat === "large") return LARGE_L_WALL_UV;
  if (src.includes("small") || sizeCat === "small") return SMALL_WALL_UV;
  return SMALL_WALL_UV;
}

/**
 * Return local-space polygon points `[{ x, y }, ...]` centered at `(0, 0)` in pixels
 * for a terrain TokenDocument (respecting its L-shape or rectangle footprint).
 */
export function getTerrainLocalPolygon(tokenDoc, gridSizeOverride = null) {
  const scene = tokenDoc?.parent;
  const gridSize = gridSizeOverride || Number(scene?.grid?.size) || getPixelsPerInch(scene) || 100;
  const wPx = (Number(tokenDoc?.width) || 1) * gridSize;
  const hPx = (Number(tokenDoc?.height) || 1) * gridSize;
  const uv = resolveTerrainUV(tokenDoc);
  return uv.map(([u, v]) => ({
    x: (u - 0.5) * wPx,
    y: (v - 0.5) * hPx
  }));
}

/**
 * Return world-space polygon points `[{ x, y }, ...]` rotated by `tokenDoc.rotation`
 * and translated to the token center.
 */
export function getTerrainWorldPolygon(tokenDoc, gridSizeOverride = null) {
  const scene = tokenDoc?.parent;
  const gridSize = gridSizeOverride || Number(scene?.grid?.size) || getPixelsPerInch(scene) || 100;
  const wPx = (Number(tokenDoc?.width) || 1) * gridSize;
  const hPx = (Number(tokenDoc?.height) || 1) * gridSize;
  const cx = (Number(tokenDoc?.x) || 0) + wPx / 2;
  const cy = (Number(tokenDoc?.y) || 0) + hPx / 2;
  const rotRad = ((Number(tokenDoc?.rotation) || 0) * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  return getTerrainLocalPolygon(tokenDoc, gridSize).map((p) => ({
    x: cx + p.x * cosR - p.y * sinR,
    y: cy + p.x * sinR + p.y * cosR
  }));
}

/**
 * Ray-casting point-in-polygon test.
 */
export function isPointInPolygon(px, py, poly) {
  if (!poly || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Closest point on segment `(x1, y1)-(x2, y2)` to `(px, py)`.
 */
export function closestPointOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return { x: x1, y: y1, distSq: (px - x1) ** 2 + (py - y1) ** 2 };
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return { x: cx, y: cy, distSq: (px - cx) ** 2 + (py - cy) ** 2 };
}

/**
 * Compute exact minimum distance (in inches) from a unit's center/base radius `(cx, cy, rx, ry)`
 * to a rotated terrain TokenDocument's exact L-shape or rectangle polygon.
 */
export function measureCircleToTerrain(cx, cy, baseRadiusPx, terrainDoc, ppi) {
  const poly = getTerrainWorldPolygon(terrainDoc, ppi);
  if (poly.length < 3) {
    return { distIn: Infinity, inside: false, nearestPt: null, unitPt: null };
  }

  const centerInside = isPointInPolygon(cx, cy, poly);
  let bestDistSq = Infinity;
  let bestPt = poly[0];

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const res = closestPointOnSegment(cx, cy, a.x, a.y, b.x, b.y);
    if (res.distSq < bestDistSq) {
      bestDistSq = res.distSq;
      bestPt = { x: res.x, y: res.y };
    }
  }

  const centerToEdgePx = Math.sqrt(bestDistSq);
  const inside = centerInside || centerToEdgePx < baseRadiusPx - 0.5;
  const edgePx = inside ? 0 : Math.max(0, centerToEdgePx - baseRadiusPx);
  const dx = bestPt.x - cx;
  const dy = bestPt.y - cy;
  const dLen = Math.hypot(dx, dy);
  const unitPt = dLen > 0.5
    ? { x: cx + (dx / dLen) * baseRadiusPx, y: cy + (dy / dLen) * baseRadiusPx }
    : { x: cx, y: cy };

  return {
    distIn: edgePx / ppi,
    inside,
    nearestPt: bestPt,
    unitPt
  };
}

/**
 * Evaluate Spearhead terrain rules (Cover, Obscuring, Unstable) for a unit base at `(cx, cy, rx, ry)`
 * against all terrain TokenDocuments on the scene, respecting each terrain piece's exact rotation
 * and L-shaped footprint.
 */
export function evaluateUnitTerrainStatus({ cx, cy, rx, ry, terrainDocs, ppi, isFlying = false }) {
  const baseRadiusPx = Math.max(rx || 0, ry || 0);
  let hasCover = false;
  let hasObscuring = false;
  let onUnstable = false;
  let overlapping = false;
  let nearestDistIn = Infinity;
  let nearestTerrain = null;
  let nearestPt = null;
  let unitPt = null;

  for (const doc of terrainDocs || []) {
    if (!doc || doc.actor?.type !== "terrain") continue;
    const res = measureCircleToTerrain(cx, cy, baseRadiusPx, doc, ppi);
    if (res.distIn < nearestDistIn) {
      nearestDistIn = res.distIn;
      nearestTerrain = doc;
      nearestPt = res.nearestPt;
      unitPt = res.unitPt;
    }

    // Spearhead: within 1" of terrain (or on it) grants Cover / Obscuring checks
    if (res.distIn <= 1.0 + 1e-3 || res.inside) {
      const sys = doc.actor?.system || {};
      if (sys.cover !== false) hasCover = true;
      if (sys.obscuring && !isFlying) hasObscuring = true;
      if (res.inside) {
        overlapping = true;
        if (sys.unstable) onUnstable = true;
      }
    }
  }

  return {
    hasCover,
    hasObscuring,
    onUnstable,
    overlapping,
    nearestDistIn,
    nearestTerrainName: nearestTerrain?.name || "",
    nearestPt,
    unitPt
  };
}

/**
 * Check if a circular base at `(px, py)` with radius `rPx` overlaps a world-space polygon.
 */
function circleOverlapsPolygon(px, py, rPx, poly) {
  if (isPointInPolygon(px, py, poly)) return true;
  const rSq = rPx * rPx;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (closestPointOnSegment(px, py, a.x, a.y, b.x, b.y).distSq < rSq) {
      return true;
    }
  }
  return false;
}

/**
 * Minimum unsigned distance (in pixels) from point `(px, py)` to polygon edges.
 */
function minDistToPolygonEdges(px, py, poly) {
  let bestSq = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dSq = closestPointOnSegment(px, py, a.x, a.y, b.x, b.y).distSq;
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

/**
 * Find the earliest fraction `t` in `[0, 1]` along ray `(startCx, startCy) -> (endCx, endCy)`
 * where a circular base of radius `baseRadiusPx` first touches any rotated terrain polygon
 * (L-shaped large wall or rectangular small wall / crypt).
 * Uses a fine sweep + 8-step binary refinement for sub-pixel accuracy on concave L-corners.
 * If already overlapping at `t = 0`, allows sliding sideways/away without locking at `0`.
 */
export function findRayFirstTerrainCollision({
  startCx,
  startCy,
  endCx,
  endCy,
  baseRadiusPx,
  terrainDocs,
  ppi
}) {
  const dx = endCx - startCx;
  const dy = endCy - startCy;
  const segLen = Math.hypot(dx, dy);
  if (segLen < 0.5 || !terrainDocs?.length) {
    return { t: 1, blocked: false, hitName: "", distPx: segLen };
  }

  const rCollide = Math.max(1, baseRadiusPx + 0.5);
  const stepSizePx = Math.max(4, Math.min(12, baseRadiusPx * 0.25));
  const steps = Math.max(1, Math.min(64, Math.ceil(segLen / stepSizePx)));

  let bestT = 1;
  let blocked = false;
  let hitName = "";

  for (const doc of terrainDocs) {
    if (!doc || doc.actor?.type !== "terrain") continue;
    const poly = getTerrainWorldPolygon(doc, ppi);
    if (poly.length < 3) continue;

    // Already touching/overlapping at start: allow pulling/sliding out freely
    if (circleOverlapsPolygon(startCx, startCy, rCollide, poly)) {
      const startClear = isPointInPolygon(startCx, startCy, poly)
        ? -minDistToPolygonEdges(startCx, startCy, poly)
        : minDistToPolygonEdges(startCx, startCy, poly);
      const endClear = isPointInPolygon(endCx, endCy, poly)
        ? -minDistToPolygonEdges(endCx, endCy, poly)
        : minDistToPolygonEdges(endCx, endCy, poly);
      if (startClear < rCollide - 2.0 && endClear < startClear - 1.5) {
        if (0 < bestT) {
          bestT = 0;
          blocked = true;
          hitName = doc.name || "";
        }
      }
      continue;
    }

    let prevT = 0;
    for (let s = 1; s <= steps; s++) {
      const curT = s / steps;
      if (curT > bestT) break;
      const px = startCx + dx * curT;
      const py = startCy + dy * curT;
      if (circleOverlapsPolygon(px, py, rCollide, poly)) {
        // Binary refine contact point between prevT (clear) and curT (overlapping)
        let lo = prevT;
        let hi = curT;
        for (let iter = 0; iter < 8; iter++) {
          const mid = (lo + hi) * 0.5;
          const mx = startCx + dx * mid;
          const my = startCy + dy * mid;
          if (circleOverlapsPolygon(mx, my, rCollide, poly)) hi = mid;
          else lo = mid;
        }
        if (lo < bestT) {
          bestT = lo;
          blocked = true;
          hitName = doc.name || "";
        }
        break;
      }
      prevT = curT;
    }
  }

  return {
    t: bestT,
    blocked,
    hitName,
    distPx: segLen * bestT
  };
}
