import { SPEARHEAD_BOARD, SYSTEM_ID } from "../constants.mjs";
import { computeDeploymentZones } from "./deployment-overlay.mjs";
import { getPixelsPerInch } from "./measurement.mjs";
import { getTokenBaseRadiiPx } from "./move-limiter.mjs";

/**
 * Official Spearhead deployment & reinforcement placement rules
 * (derived strictly from core Spearhead rules + all 49 official PDFs).
 */
export const DEPLOYMENT_RULES = {
  deploy_phase: {
    id: "deploy_phase",
    label: "部署階段（完全位於友方領地）",
    friendlyTerritory: true,
    maxEdgeIn: null,
    edgeWholly: false,
    minEnemyIn: null,
    maxEnemyIn: null
  },
  standard_reinforce: {
    id: "standard_reinforce",
    label: "一般增援（友方領地・距戰場邊緣 6\" 內・距敵 > 6\"）",
    friendlyTerritory: true,
    maxEdgeIn: 6,
    edgeWholly: true,
    minEnemyIn: 6,
    maxEnemyIn: null
  },
  edge3_enemy6: {
    id: "edge3_enemy6",
    label: "特殊增援（完全位於戰場邊緣 3\" 內・距敵 > 6\"）",
    friendlyTerritory: false,
    maxEdgeIn: 3,
    edgeWholly: true,
    minEnemyIn: 6,
    maxEnemyIn: null,
    patterns: [/亡者復甦|rising\s*dead|增援抵達|contingent\s*arrival|躍入風暴|leap\s*into\s*the\s*storm/i]
  },
  edge1_enemy6: {
    id: "edge1_enemy6",
    label: "特殊增援（距戰場邊緣 1\" 內・距敵 > 6\"）",
    friendlyTerritory: false,
    maxEdgeIn: 1,
    edgeWholly: false,
    minEnemyIn: 6,
    maxEnemyIn: null,
    patterns: [/烈焰增援|fiery\s*reinforcements|更多食人魔|more\s*ogors|狂熱獵手|frenzied\s*hunters|咆哮降臨|bellowing\s*arrival/i]
  },
  friendly_edge1_enemy6: {
    id: "friendly_edge1_enemy6",
    label: "特殊增援（友方領地・戰場邊緣 1\" 內・距敵 > 6\"）",
    friendlyTerritory: true,
    maxEdgeIn: 1,
    edgeWholly: false,
    minEnemyIn: 6,
    maxEnemyIn: null,
    patterns: [/命定降臨|fated\s*arrival/i]
  },
  friendly_enemy6: {
    id: "friendly_enemy6",
    label: "特殊增援（友方領地・距敵 > 6\"）",
    friendlyTerritory: true,
    maxEdgeIn: null,
    edgeWholly: false,
    minEnemyIn: 6,
    maxEnemyIn: null,
    patterns: [/無盡軍團|endless\s*legions/i]
  },
  enemy6_any: {
    id: "enemy6_any",
    label: "特殊增援／重新部署（全場距敵 > 6\"）",
    friendlyTerritory: false,
    maxEdgeIn: null,
    edgeWholly: false,
    minEnemyIn: 6,
    maxEnemyIn: null,
    patterns: [
      /俯衝襲擊|swoop\s*down|變色龍伏擊|chameleon\s*ambush|狂笑降臨|cackling\s*arrival|暗影飛躍|shadow\s*leap|幻影消散|phantasmal\s*discorporation|岩漿地道|magmic\s*tunnels|疾竄躍遷|skitterleap|英吉爾德的指引|guided\s*by\s*inghilde|古聖賜福|blessed\s*by\s*the\s*old\s*ones|折疊現實|fold\s*reality|靈魂麝香|irresistible\s*soul-musk/i
    ]
  },
  ambush_within6_nocombat: {
    id: "ambush_within6_nocombat",
    label: "突襲埋伏（距敵 6\" 內且非近戰 > 3\"）",
    friendlyTerritory: false,
    maxEdgeIn: null,
    edgeWholly: false,
    minEnemyIn: 3,
    maxEnemyIn: 6,
    patterns: [/突襲埋伏|sudden\s*ambush/i]
  }
};

/**
 * Ray-casting point-in-polygon check (inches).
 */
function pointInPolygon(px, py, poly) {
  if (!poly || poly.length < 3) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Minimum distance from a point (px, py) to the 4 edges of the playable board [0, W] x [0, H].
 */
function distToBoardEdge(px, py, widthIn, heightIn) {
  return Math.min(px, py, widthIn - px, heightIn - py);
}

/**
 * Detect special reinforcement rules available on an Actor (or its same-folder General/allies).
 */
export function detectSpecialRulesForActor(actor) {
  if (!actor) return [];
  const candidateActors = [actor];
  if (actor.folder && globalThis.game?.actors) {
    for (const a of game.actors) {
      if (a.id !== actor.id && a.folder?.id === actor.folder.id && a.type === "unit") {
        candidateActors.push(a);
      }
    }
  }

  const matched = [];
  const seen = new Set();
  for (const a of candidateActors) {
    for (const it of a.items || []) {
      if (it.type !== "ability") continue;
      const text = `${it.name || ""} ${it.system?.declare || ""} ${it.system?.effect || ""}`.replace(/<[^>]+>/g, " ");
      for (const rule of Object.values(DEPLOYMENT_RULES)) {
        if (!rule.patterns || seen.has(rule.id)) continue;
        if (rule.patterns.some((re) => re.test(text))) {
          seen.add(rule.id);
          matched.push(rule);
        }
      }
    }
  }
  return matched;
}

/**
 * Validate whether placing `tokenDoc` at `(destX, destY)` complies with `ruleId`.
 * Checks center + 8 perimeter points of the miniature's physical base circle/ellipse.
 */
export function validateTokenPlacement({
  tokenDoc,
  destX,
  destY,
  ruleId = "deploy_phase",
  deploymentMode = "horizontal",
  otherDocs = [],
  sideOverride = null
}) {
  const rule = DEPLOYMENT_RULES[ruleId] || DEPLOYMENT_RULES.deploy_phase;
  const scene = tokenDoc?.parent;
  const actor = tokenDoc?.actor;
  if (!scene || !actor) return { ok: true, rule, reasons: [] };

  const ppi = getPixelsPerInch(scene);
  const sr = globalThis.canvas?.dimensions?.sceneRect;
  const originX = Number.isFinite(sr?.x) ? sr.x : Number(globalThis.canvas?.dimensions?.sceneX || 0);
  const originY = Number.isFinite(sr?.y) ? sr.y : Number(globalThis.canvas?.dimensions?.sceneY || 0);
  const widthPx = Number.isFinite(sr?.width) ? sr.width : Number(scene.width || SPEARHEAD_BOARD.widthInches * ppi);
  const heightPx = Number.isFinite(sr?.height) ? sr.height : Number(scene.height || SPEARHEAD_BOARD.heightInches * ppi);
  const widthIn = widthPx / ppi;
  const heightIn = heightPx / ppi;

  const base = getTokenBaseRadiiPx(tokenDoc, ppi);
  const cxPx = destX + base.boxW / 2;
  const cyPx = destY + base.boxH / 2;
  const cxIn = (cxPx - originX) / ppi;
  const cyIn = (cyPx - originY) / ppi;
  const rxIn = base.rx / ppi;
  const ryIn = base.ry / ppi;

  // Sample center + 8 base rim points
  const samplePts = [{ x: cxIn, y: cyIn }];
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    samplePts.push({ x: cxIn + Math.cos(ang) * rxIn, y: cyIn + Math.sin(ang) * ryIn });
  }

  const reasons = [];

  // 1) Playable board bounds check (small 0.15" tolerance for edge rounding)
  const outOfBoard = samplePts.some(
    (p) => p.x < -0.15 || p.y < -0.15 || p.x > widthIn + 0.15 || p.y > heightIn + 0.15
  );
  if (outOfBoard) {
    reasons.push("底盤超出戰場範圍（30\" × 22.4\"）");
  }

  const effectiveSide = sideOverride || actor.system?.side;

  // 2) Friendly territory check (wholly within)
  if (rule.friendlyTerritory) {
    const side = effectiveSide === "defender" ? "defender" : "attacker";
    const zones = computeDeploymentZones(deploymentMode, widthIn, heightIn, 12);
    const poly = side === "defender" ? zones.defender : zones.attacker;
    const allInside = samplePts.every((p) => pointInPolygon(p.x, p.y, poly));
    if (!allInside) {
      reasons.push(`未完全位於${side === "defender" ? "防守方" : "進攻方"}領地內（距中線單邊 6\" 緩衝帶不可部署）`);
    }
  }

  // 3) Battlefield edge distance check
  if (rule.maxEdgeIn != null) {
    const edgeDists = samplePts.map((p) => distToBoardEdge(p.x, p.y, widthIn, heightIn));
    const tol = 0.2;
    if (rule.edgeWholly) {
      const maxD = Math.max(...edgeDists);
      if (maxD > rule.maxEdgeIn + tol) {
        reasons.push(`底盤未完全位於戰場邊緣 ${rule.maxEdgeIn}" 內（最遠處 ${maxD.toFixed(2)}"）`);
      }
    } else {
      const minD = Math.min(...edgeDists);
      if (minD > rule.maxEdgeIn + tol) {
        reasons.push(`未位於戰場邊緣 ${rule.maxEdgeIn}" 內（最近距邊 ${minD.toFixed(2)}"）`);
      }
    }
  }

  // 4) Enemy unit distance check (edge-to-edge)
  if (rule.minEnemyIn != null || rule.maxEnemyIn != null) {
    const mySide = actor.system?.side || "";
    let nearestEnemyIn = Infinity;
    for (const doc of otherDocs) {
      if (!doc || doc.id === tokenDoc.id) continue;
      const oAct = doc.actor;
      if (!oAct || oAct.type !== "unit") continue;
      if (oAct.getFlag?.(SYSTEM_ID, "isBattlefieldToken")) continue;
      const hp = Number(oAct.system?.health?.value ?? 1);
      const models = Number(oAct.system?.models?.value ?? 1);
      if (hp <= 0 || models <= 0) continue;
      if (mySide && oAct.system?.side === mySide) continue;

      const oBase = getTokenBaseRadiiPx(doc, ppi);
      const ocx = doc.x + oBase.boxW / 2;
      const ocy = doc.y + oBase.boxH / 2;
      const centerDistPx = Math.hypot(cxPx - ocx, cyPx - ocy);
      const edgeDistIn = Math.max(0, (centerDistPx - base.rx - oBase.rx) / ppi);
      if (edgeDistIn < nearestEnemyIn) nearestEnemyIn = edgeDistIn;
    }

    if (rule.minEnemyIn != null && nearestEnemyIn <= rule.minEnemyIn - 0.05) {
      reasons.push(`距離敵方單位僅 ${nearestEnemyIn.toFixed(2)}"（需超過 ${rule.minEnemyIn}"）`);
    }
    if (rule.maxEnemyIn != null && Number.isFinite(nearestEnemyIn) && nearestEnemyIn > rule.maxEnemyIn + 0.15) {
      reasons.push(`距離最近敵方單位達 ${nearestEnemyIn.toFixed(2)}"（需位於 ${rule.maxEnemyIn}" 內）`);
    }
  }

  return {
    ok: reasons.length === 0,
    rule,
    reasons
  };
}
