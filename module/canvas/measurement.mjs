import { MM_PER_INCH, SPEARHEAD_BOARD } from "../constants.mjs";

/**
 * Get the current Scene's pixels-per-inch scale (assuming 1 grid unit = 1 inch).
 */
export function getPixelsPerInch(scene = canvas?.scene) {
  if (canvas?.ready && canvas.dimensions?.distancePixels) {
    return canvas.dimensions.distancePixels;
  }
  const gridSize = scene?.grid?.size || SPEARHEAD_BOARD.pixelsPerInch;
  const gridDist = scene?.grid?.distance || 1;
  return gridSize / gridDist;
}

/**
 * Sample points along the physical base perimeter (circle or rotated oval) of a Token in canvas pixels.
 */
export function getTokenPerimeterPoints(token, sampleCount = 40) {
  const doc = token.document ?? token;
  const ppi = getPixelsPerInch(doc.parent);
  const wPx = (doc.width || 1) * (doc.parent?.grid?.size || ppi);
  const hPx = (doc.height || 1) * (doc.parent?.grid?.size || ppi);
  const cx = doc.x + wPx / 2;
  const cy = doc.y + hPx / 2;
  const rx = wPx / 2;
  const ry = hPx / 2;
  const rotRad = ((doc.rotation || 0) * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const pts = [];
  for (let i = 0; i < sampleCount; i++) {
    const theta = (2 * Math.PI * i) / sampleCount;
    const lx = rx * Math.cos(theta);
    const ly = ry * Math.sin(theta);
    pts.push({
      x: cx + lx * cosR - ly * sinR,
      y: cy + lx * sinR + ly * cosR
    });
  }
  return { cx, cy, rx, ry, rotRad, pts };
}

/**
 * Check if point (px, py) lies inside a rotated ellipse.
 */
function isPointInRotatedEllipse(px, py, ell) {
  const dx = px - ell.cx;
  const dy = py - ell.cy;
  const cosR = Math.cos(-ell.rotRad);
  const sinR = Math.sin(-ell.rotRad);
  const lx = dx * cosR - dy * sinR;
  const ly = dx * sinR + dy * cosR;
  if (ell.rx <= 0 || ell.ry <= 0) return false;
  return (lx * lx) / (ell.rx * ell.rx) + (ly * ly) / (ell.ry * ell.ry) <= 1;
}

/**
 * Measure exact Base-Edge to Base-Edge distance in inches between two Tokens (supports both round and rotated oval bases).
 */
export function measureEdgeToEdgeInches(tokenA, tokenB) {
  const docA = tokenA.document ?? tokenA;
  const docB = tokenB.document ?? tokenB;
  const ppi = getPixelsPerInch(docA.parent);

  const ellA = getTokenPerimeterPoints(tokenA, 48);
  const ellB = getTokenPerimeterPoints(tokenB, 48);

  // Fast exact path if both are circular bases
  const isCircleA = Math.abs(ellA.rx - ellA.ry) < 0.5;
  const isCircleB = Math.abs(ellB.rx - ellB.ry) < 0.5;
  if (isCircleA && isCircleB) {
    const centerDistPx = Math.hypot(ellA.cx - ellB.cx, ellA.cy - ellB.cy);
    const edgePx = Math.max(0, centerDistPx - ellA.rx - ellB.rx);
    return edgePx / ppi;
  }

  // Overlap check
  if (
    isPointInRotatedEllipse(ellA.cx, ellA.cy, ellB) ||
    isPointInRotatedEllipse(ellB.cx, ellB.cy, ellA)
  ) {
    return 0;
  }
  for (const p of ellA.pts) {
    if (isPointInRotatedEllipse(p.x, p.y, ellB)) return 0;
  }
  for (const p of ellB.pts) {
    if (isPointInRotatedEllipse(p.x, p.y, ellA)) return 0;
  }

  // Pairwise minimum perimeter distance
  let minSq = Infinity;
  for (const a of ellA.pts) {
    for (const b of ellB.pts) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < minSq) minSq = dSq;
    }
  }
  return Math.sqrt(minSq) / ppi;
}

/**
 * Calculate Attacker and Defender Control Scores within 3" (contestRangeInches) of an Objective Token.
 * Supports both 1-token-per-unit mode and individual-model-tokens mode!
 */
export function measureObjectiveControl(objectiveToken) {
  if (!canvas?.ready) {
    return { attackerScore: 0, defenderScore: 0, attackerUnits: [], defenderUnits: [] };
  }

  const objActor = objectiveToken.actor;
  const contestRange = objActor?.system?.contestRangeInches ?? SPEARHEAD_BOARD.objectiveContestInches;
  const allTokens = canvas.tokens.placeables;

  // Count how many tokens each base Actor has placed on the board
  const actorTokenCounts = new Map();
  for (const t of allTokens) {
    if (t.actor?.type !== "unit") continue;
    const baseId = t.document.actorId;
    actorTokenCounts.set(baseId, (actorTokenCounts.get(baseId) || 0) + 1);
  }

  let attackerScore = 0;
  let defenderScore = 0;
  const attackerUnits = [];
  const defenderUnits = [];
  const bonusAppliedForBaseActor = new Set();

  for (const t of allTokens) {
    const actor = t.actor;
    if (!actor || actor.type !== "unit") continue;
    if ((actor.system.health?.value ?? 0) <= 0 || (actor.system.models?.value ?? 0) <= 0) continue;

    const dist = measureEdgeToEdgeInches(objectiveToken, t);
    if (dist > contestRange + 0.03) continue;

    const baseId = t.document.actorId;
    const placedCount = actorTokenCounts.get(baseId) || 1;

    // If multiple tokens of same unit are placed, each contesting model contributes its per-model control
    let score = 0;
    if (placedCount > 1 || !actor.system.base?.tokenRepresentsUnit) {
      score = actor.system.control || 0;
      if (!bonusAppliedForBaseActor.has(baseId)) {
        score += actor.system.turnState?.controlBonus || 0;
        bonusAppliedForBaseActor.add(baseId);
      }
    } else {
      score = actor.system.totalControlScore || 0;
    }

    if (actor.system.side === "defender") {
      defenderScore += Math.max(0, score);
      defenderUnits.push(`${t.name}(${score})`);
    } else if (actor.system.side === "attacker") {
      attackerScore += Math.max(0, score);
      attackerUnits.push(`${t.name}(${score})`);
    }
  }

  return { attackerScore, defenderScore, attackerUnits, defenderUnits };
}

/**
 * Interactive Scene Control Tool: Measure Base-to-Base distance between Selected Token and Target/2nd Token.
 */
export async function promptMeasureSelectedToTarget() {
  if (!canvas?.ready) return;

  const controlled = canvas.tokens.controlled;
  const targeted = Array.from(game.user.targets);

  let tokenA = controlled[0] ?? null;
  let tokenB = targeted[0] ?? controlled[1] ?? null;

  if (!tokenA || !tokenB || tokenA.id === tokenB.id) {
    ui.notifications.warn("請先點選 1 個友方 Token，並對目標按「T」標記（或按住 Shift 同時選取 2 個 Token）再點擊測距！");
    return;
  }

  const edgeIn = measureEdgeToEdgeInches(tokenA, tokenB);
  const edgeMm = edgeIn * MM_PER_INCH;
  const ellA = getTokenPerimeterPoints(tokenA, 8);
  const ellB = getTokenPerimeterPoints(tokenB, 8);
  const centerIn = Math.hypot(ellA.cx - ellB.cx, ellA.cy - ellB.cy) / getPixelsPerInch();

  const badges = [];
  if (edgeIn <= 0.05) badges.push(`<span class="aos-badge red">底盤接觸 Base Contact (0")</span>`);
  if (edgeIn <= 0.5 + 0.02) badges.push(`<span class="aos-badge green">0.5" 內（凝聚力 / 衝鋒成功距離）</span>`);
  if (edgeIn <= 3.0 + 0.02) badges.push(`<span class="aos-badge orange">3" 近戰範圍內 (In Combat Range)</span>`);
  else badges.push(`<span class="aos-badge">非近戰 (> 3")</span>`);

  // Check ranged weapons in range
  let weaponLines = "";
  if (tokenA.actor?.type === "unit") {
    const weapons = tokenA.actor.items.filter((i) => i.type === "weapon");
    if (weapons.length) {
      weaponLines =
        `<div style="margin-top:6px;font-size:12px;"><strong>武器射程檢查：</strong>` +
        weapons
          .map((w) => {
            const ok = edgeIn <= w.system.range + 0.02;
            return `<span class="w-tag" style="background:${ok ? "#1e5631" : "#5a1e1e"};color:#fff;">${w.name} (${w.system.range}"): ${ok ? "可攻擊" : "距離不足"}</span>`;
          })
          .join(" ") +
        `</div>`;
    }
  }

  ui.notifications.info(`【底盤邊緣距離】${tokenA.name} ↔ ${tokenB.name}：${edgeIn.toFixed(2)}" (${edgeMm.toFixed(0)}mm)`);

  await ChatMessage.create({
    content: `
      <div class="aos-chat-card">
        <header class="aos-card-header phase-grey">
          <span class="phase-tag">微縮模型底盤邊緣測距 Base-to-Base Ruler</span>
          <h4>${tokenA.name} ↔ ${tokenB.name}</h4>
        </header>
        <div class="aos-card-body">
          <p class="aos-highlight-stat">底盤邊緣距離：<strong>${edgeIn.toFixed(2)}"</strong>（${edgeMm.toFixed(1)} mm）</p>
          <p style="font-size:12px;color:#666;margin:2px 0 6px;">中心對中心距離：${centerIn.toFixed(2)}"</p>
          <div style="display:flex;flex-wrap:wrap;gap:4px;">${badges.join("")}</div>
          ${weaponLines}
        </div>
      </div>
    `
  });
}
