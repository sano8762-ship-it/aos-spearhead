import { SPEARHEAD_BOARD } from "../constants.mjs";
import { BattleTrackerApp } from "../apps/battle-tracker.mjs";
import { TableManager } from "../apps/table-manager.mjs";

const OVERLAY_NAME = "aos-spearhead-deployment-overlay";

/**
 * Pure geometry helper returning normalized polygons (in inches, 30" × 22.4")
 * for Defender Territory, Attacker Territory, and the 12" (6" per side) neutral buffer.
 * Official Spearhead rule: "Each unit must be set up wholly within friendly territory
 * and more than 6\" from enemy territory."
 */
export function computeDeploymentZones(mode = "horizontal", widthIn = SPEARHEAD_BOARD.widthInches, heightIn = SPEARHEAD_BOARD.heightInches, bufferIn = 12) {
  const half = bufferIn / 2; // 6" each side of center line (12" total gap)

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

  // Horizontal (對邊部署): Left = Defender (9"×22.4"), Right = Attacker (9"×22.4"), Middle = 12" buffer (6" each side of x=15")
  const midX = widthIn / 2;
  const defRight = Math.max(0, midX - half);
  const atkLeft = Math.min(widthIn, midX + half);
  return {
    mode: "horizontal",
    defender: [
      { x: 0, y: 0 },
      { x: defRight, y: 0 },
      { x: defRight, y: heightIn },
      { x: 0, y: heightIn }
    ],
    attacker: [
      { x: atkLeft, y: 0 },
      { x: widthIn, y: 0 },
      { x: widthIn, y: heightIn },
      { x: atkLeft, y: heightIn }
    ],
    centerLine: [
      { x: midX, y: 0 },
      { x: midX, y: heightIn }
    ],
    normal: { x: 1, y: 0 },
    defenderLabelPos: { x: defRight * 0.5, y: heightIn * 0.5 },
    attackerLabelPos: { x: atkLeft + (widthIn - atkLeft) * 0.5, y: heightIn * 0.5 }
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

      const parent = c.interface?.grid?.parent || c.interface || c.primary?.background?.parent || c.stage;
      if (!parent) return;

      // Clean up any previous overlay across candidate containers
      for (const cand of [c.interface?.grid?.parent, c.interface, c.primary?.background?.parent, c.stage]) {
        const old = cand?.getChildByName?.(OVERLAY_NAME);
        if (old) {
          old.destroy?.({ children: true });
          cand.removeChild?.(old);
        }
      }

      if (!DeploymentOverlay.visible) return;

      const scene = c.scene;
      const ppi = Number(scene.grid?.size || SPEARHEAD_BOARD.pixelsPerInch);
      const sr = c.dimensions?.sceneRect;
      const originX = Number.isFinite(sr?.x) ? sr.x : Number(c.dimensions?.sceneX || 0);
      const originY = Number.isFinite(sr?.y) ? sr.y : Number(c.dimensions?.sceneY || 0);
      const widthPx = Number.isFinite(sr?.width) ? sr.width : Number(scene.width || SPEARHEAD_BOARD.widthInches * ppi);
      const heightPx = Number.isFinite(sr?.height) ? sr.height : Number(scene.height || SPEARHEAD_BOARD.heightInches * ppi);
      const widthIn = widthPx / ppi;
      const heightIn = heightPx / ppi;

      // Draw on Spearhead-named scenes, table-bound scenes, or 30"×22.4" boards
      const isSpearheadScene =
        scene.name?.includes("先鋒") ||
        scene.name?.includes("Spearhead") ||
        Math.abs(widthIn - SPEARHEAD_BOARD.widthInches) < 1.5 ||
        Boolean(TableManager.getBoundTableIdForScene(scene.id));
      if (!isSpearheadScene) return;

      const tid = TableManager.getUserTableId();
      const state = BattleTrackerApp.getState(tid);
      const mode = state?.deployment === "diagonal" ? "diagonal" : "horizontal";
      const zones = computeDeploymentZones(mode, widthIn, heightIn, 12);

      const container = new PIXI.Container();
      container.name = OVERLAY_NAME;
      container.eventMode = "none";
      container.zIndex = 5;
      // Anchor overlay to the exact playable battlemat rectangle (fixes padding drift!)
      container.position.set(originX, originY);

      const gfx = new PIXI.Graphics();
      const drawPoly = (pts, fillColor, fillAlpha, lineColor, lineAlpha = 0.92) => {
        if (!pts || pts.length < 3) return;
        gfx.beginFill(fillColor, fillAlpha);
        gfx.lineStyle(6, lineColor, lineAlpha);
        gfx.moveTo(pts[0].x * ppi, pts[0].y * ppi);
        for (let i = 1; i < pts.length; i++) {
          gfx.lineTo(pts[i].x * ppi, pts[i].y * ppi);
        }
        gfx.closePath();
        gfx.endFill();
      };

      // Highlight deployable territories clearly
      drawPoly(zones.defender, 0xdc2626, 0.16, 0xf87171, 0.92);
      drawPoly(zones.attacker, 0x2563eb, 0.16, 0x60a5fa, 0.92);

      // Subtle dashed center line (12" neutral buffer midpoint: 6" per side)
      const p0 = zones.centerLine[0];
      const p1 = zones.centerLine[1];
      const dx = (p1.x - p0.x) * ppi;
      const dy = (p1.y - p0.y) * ppi;
      const total = Math.hypot(dx, dy);
      const dash = 40;
      const gap = 24;
      gfx.lineStyle(4, 0xfcd34d, 0.85);
      for (let d = 0; d < total; d += dash + gap) {
        const t0 = d / total;
        const t1 = Math.min(d + dash, total) / total;
        gfx.moveTo(p0.x * ppi + dx * t0, p0.y * ppi + dy * t0);
        gfx.lineTo(p0.x * ppi + dx * t1, p0.y * ppi + dy * t1);
      }

      container.addChild(gfx);

      const labelStyle = (color, size = 46) =>
        new PIXI.TextStyle({
          fontFamily: "Noto Sans TC, Microsoft JhengHei, sans-serif",
          fontSize: size,
          fontWeight: "bold",
          fill: color,
          stroke: "#0f172a",
          strokeThickness: 7,
          dropShadow: true,
          dropShadowDistance: 2,
          dropShadowAlpha: 0.75
        });

      const defText = new PIXI.Text(
        mode === "horizontal" ? "防守方\n可部署區 (對邊)" : "防守方・可部署區 (斜邊)",
        { ...labelStyle("#fecaca", mode === "horizontal" ? 42 : 46), align: "center" }
      );
      defText.anchor.set(0.5);
      defText.alpha = 0.88;
      defText.position.set(zones.defenderLabelPos.x * ppi, zones.defenderLabelPos.y * ppi);
      container.addChild(defText);

      const atkText = new PIXI.Text(
        mode === "horizontal" ? "進攻方\n可部署區 (對邊)" : "進攻方・可部署區 (斜邊)",
        { ...labelStyle("#bfdbfe", mode === "horizontal" ? 42 : 46), align: "center" }
      );
      atkText.anchor.set(0.5);
      atkText.alpha = 0.88;
      atkText.position.set(zones.attackerLabelPos.x * ppi, zones.attackerLabelPos.y * ppi);
      container.addChild(atkText);

      const bufText = new PIXI.Text("中立緩衝帶（距中線單邊 6\"／總寬 12\" 不可部署）", labelStyle("#fef08a", 34));
      bufText.anchor.set(0.5);
      bufText.alpha = 0.88;
      bufText.position.set(((p0.x + p1.x) / 2) * ppi, ((p0.y + p1.y) / 2) * ppi);
      if (mode === "diagonal") {
        bufText.rotation = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      } else {
        bufText.rotation = -Math.PI / 2;
      }
      container.addChild(bufText);

      // Insert below tokens when inside canvas.interface
      if (parent === c.interface && c.interface.tokens) {
        const tokIdx = parent.getChildIndex(c.interface.tokens);
        parent.addChildAt(container, Math.max(0, tokIdx));
      } else if (parent === c.primary?.background?.parent) {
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
