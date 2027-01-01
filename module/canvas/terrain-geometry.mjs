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
