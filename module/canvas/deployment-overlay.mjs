import { SPEARHEAD_BOARD } from "../constants.mjs";
import { BattleTrackerApp } from "../apps/battle-tracker.mjs";
import { TableManager } from "../apps/table-manager.mjs";

const OVERLAY_NAME = "aos-spearhead-deployment-overlay";

/**
 * Pure geometry helper returning normalized polygons (in inches, 30" × 22.4")
 * for Defender Territory, Attacker Territory, and the 6" No-Man's-Land buffer.
 */
export function computeDeploymentZones(mode = "horizontal", widthIn = SPEARHEAD_BOARD.widthInches, heightIn = SPEARHEAD_BOARD.heightInches, bufferIn = 6) {
  const half = bufferIn / 2; // 3" each side of center line

  if (mode === "diagonal") {
    // Diagonal line from bottom-left (0, H) to top-right (W, 0)
    // Normal unit vector pointing down-right: (H/L, W/L)
    const len = Math.hypot(widthIn, heightIn);
    const nx = heightIn / len;
    const ny = widthIn / len;
    const dOff = half;

    // Clip half-plane helper: side = -1 (top-left / Defender), +1 (bottom-right / Attacker)
    // Signed distance from diagonal: ((x) * H + (y - H) * W) / L
    const signedDist = (x, y) => (x * heightIn + (y - heightIn) * widthIn) / len;
    const clipPoly = (poly, sign) => {
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const da = sign * signedDist(a.x, a.y) - dOff;
        const db = sign * signedDist(b.x, b.y) - dOff;
        const aIn = da >= -1e-6;
        const bIn = db >= -1e-6;
        if (aIn) out.push(a);
        if (aIn !== bIn && Math.abs(db - da) > 1e-6) {
          const t = (0 - da) / (db - da);
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
      }
      return out;
    };

    const rect = [
      { x: 0, y: 0 },
      { x: widthIn, y: 0 },
      { x: widthIn, y: heightIn },
      { x: 0, y: heightIn }
    ];
    return {
      mode: "diagonal",
      defender: clipPoly(rect, -1),
      attacker: clipPoly(rect, 1),
      centerLine: [
        { x: 0, y: heightIn },
        { x: widthIn, y: 0 }
      ],
      normal: { x: nx, y: ny },
      defenderLabelPos: { x: widthIn * 0.22, y: heightIn * 0.22 },
      attackerLabelPos: { x: widthIn * 0.78, y: heightIn * 0.78 }
    };
  }

  // Horizontal (對邊部署): Top = Defender, Bottom = Attacker, Middle = 6" buffer
  const midY = heightIn / 2;
  const defBottom = Math.max(0, midY - half);
  const atkTop = Math.min(heightIn, midY + half);
  return {
    mode: "horizontal",
    defender: [
      { x: 0, y: 0 },
      { x: widthIn, y: 0 },
      { x: widthIn, y: defBottom },
      { x: 0, y: defBottom }
    ],
    attacker: [
      { x: 0, y: atkTop },
      { x: widthIn, y: atkTop },
      { x: widthIn, y: heightIn },
      { x: 0, y: heightIn }
    ],
    centerLine: [
      { x: 0, y: midY },
      { x: widthIn, y: midY }
    ],
    normal: { x: 0, y: 1 },
    defenderLabelPos: { x: widthIn * 0.5, y: defBottom * 0.45 },
    attackerLabelPos: { x: widthIn * 0.5, y: atkTop + (heightIn - atkTop) * 0.55 }
  };
}

/**
 * Draws a subtle, crisp deployment-zone overlay directly on the Foundry canvas
 * so horizontal (對邊) vs diagonal (斜邊) zones are visible on ALL scenic WebP battlemats.
 */
export class DeploymentOverlay {
  static _hooksBound = false;
  static visible = true;

  static registerHooks() {
    if (DeploymentOverlay._hooksBound) return;
    DeploymentOverlay._hooksBound = true;

    const redraw = () => DeploymentOverlay.draw();
    Hooks.on("canvasReady", redraw);
    Hooks.on("aosBattleStateChanged", redraw);
    Hooks.on("aosTableChanged", redraw);
  }

  static toggleVisibility() {
    DeploymentOverlay.visible = !DeploymentOverlay.visible;
    DeploymentOverlay.draw();
    return DeploymentOverlay.visible;
  }

  static draw() {
    try {
      const c = globalThis.canvas;
      if (!c?.ready || !c?.scene || !globalThis.PIXI) return;

      const parent = c.primary?.background?.parent || c.interface || c.stage;
      if (!parent) return;

      const existing = parent.getChildByName?.(OVERLAY_NAME);
      if (existing) {
        existing.destroy?.({ children: true });
        parent.removeChild?.(existing);
      }

      if (!DeploymentOverlay.visible) return;

      const scene = c.scene;
      // Only draw on Spearhead-sized scenes (or bound table scenes)
      const isSpearheadScene =
        scene.name?.includes("先鋒") ||
        scene.name?.includes("Spearhead") ||
        TableManager.getTableForScene(scene.id);
      if (!isSpearheadScene) return;

      const ppi = Number(scene.grid?.size || SPEARHEAD_BOARD.pixelsPerInch);
      const widthPx = Number(scene.width || SPEARHEAD_BOARD.widthInches * ppi);
      const heightPx = Number(scene.height || SPEARHEAD_BOARD.heightInches * ppi);
      const widthIn = widthPx / ppi;
      const heightIn = heightPx / ppi;

      const tid = TableManager.getUserTableId();
      const state = BattleTrackerApp.getState(tid);
      const mode = state?.deployment === "diagonal" ? "diagonal" : "horizontal";
      const zones = computeDeploymentZones(mode, widthIn, heightIn, 6);

      const container = new PIXI.Container();
      container.name = OVERLAY_NAME;
      container.eventMode = "none";

      const gfx = new PIXI.Graphics();
      const drawPoly = (pts, fillColor, fillAlpha, lineColor, lineAlpha = 0.85) => {
        if (!pts || pts.length < 3) return;
        gfx.beginFill(fillColor, fillAlpha);
        gfx.lineStyle(5, lineColor, lineAlpha);
        gfx.moveTo(pts[0].x * ppi, pts[0].y * ppi);
        for (let i = 1; i < pts.length; i++) {
          gfx.lineTo(pts[i].x * ppi, pts[i].y * ppi);
        }
        gfx.closePath();
        gfx.endFill();
      };

      drawPoly(zones.defender, 0xb91c1c, 0.09, 0xef4444, 0.8);
      drawPoly(zones.attacker, 0x1d4ed8, 0.09, 0x3b82f6, 0.8);

      // Subtle dashed center line (6" buffer midpoint)
      const p0 = zones.centerLine[0];
      const p1 = zones.centerLine[1];
      const dx = (p1.x - p0.x) * ppi;
      const dy = (p1.y - p0.y) * ppi;
      const total = Math.hypot(dx, dy);
      const dash = 36;
      const gap = 24;
      gfx.lineStyle(3, 0xf5d07a, 0.55);
      for (let d = 0; d < total; d += dash + gap) {
        const t0 = d / total;
        const t1 = Math.min(d + dash, total) / total;
        gfx.moveTo(p0.x * ppi + dx * t0, p0.y * ppi + dy * t0);
        gfx.lineTo(p0.x * ppi + dx * t1, p0.y * ppi + dy * t1);
      }

      container.addChild(gfx);

      const labelStyle = (color) =>
        new PIXI.TextStyle({
          fontFamily: "Noto Sans TC, Microsoft JhengHei, sans-serif",
          fontSize: 44,
          fontWeight: "bold",
          fill: color,
          stroke: "#111827",
          strokeThickness: 6,
          dropShadow: true,
          dropShadowDistance: 2,
          dropShadowAlpha: 0.65
        });

      const defText = new PIXI.Text(
        `防守方部署區 (${mode === "diagonal" ? "斜邊" : "對邊"})`,
        labelStyle("#fecaca")
      );
      defText.anchor.set(0.5);
      defText.alpha = 0.72;
      defText.position.set(zones.defenderLabelPos.x * ppi, zones.defenderLabelPos.y * ppi);
      container.addChild(defText);

      const atkText = new PIXI.Text(
        `進攻方部署區 (${mode === "diagonal" ? "斜邊" : "對邊"})`,
        labelStyle("#bfdbfe")
      );
      atkText.anchor.set(0.5);
      atkText.alpha = 0.72;
      atkText.position.set(zones.attackerLabelPos.x * ppi, zones.attackerLabelPos.y * ppi);
      container.addChild(atkText);

      // Place above background sprite but below tokens if inside primary group
      if (parent === c.primary?.background?.parent) {
        const bgIdx = parent.getChildIndex(c.primary.background);
        parent.addChildAt(container, Math.min(bgIdx + 1, parent.children.length));
      } else {
        parent.addChild(container);
      }
    } catch (err) {
      console.warn("[aos-spearhead] DeploymentOverlay draw failed:", err);
    }
  }
}
