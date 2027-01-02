import { SPEARHEAD_BOARD, SYSTEM_ID } from "../constants.mjs";
import { getPixelsPerInch } from "./measurement.mjs";
import { getTerrainLocalPolygon } from "./terrain-geometry.mjs";

/**
 * PIXI v7 / v8 compatible ellipse drawing helper.
 */
function drawEllipseRing(g, cx, cy, rx, ry, { strokeWidth = 2, strokeColor = 0xffffff, strokeAlpha = 0.85, fillColor = null, fillAlpha = 0 } = {}) {
  if (typeof g.lineStyle === "function") {
    // PIXI v7
    g.lineStyle(strokeWidth, strokeColor, strokeAlpha);
    if (fillColor !== null && fillAlpha > 0) g.beginFill(fillColor, fillAlpha);
    g.drawEllipse(cx, cy, rx, ry);
    if (fillColor !== null && fillAlpha > 0) g.endFill();
  } else if (typeof g.ellipse === "function") {
    // PIXI v8 fallback
    g.ellipse(cx, cy, rx, ry);
    if (fillColor !== null && fillAlpha > 0) g.fill({ color: fillColor, alpha: fillAlpha });
    if (strokeWidth > 0) g.stroke({ width: strokeWidth, color: strokeColor, alpha: strokeAlpha });
  }
}

/**
 * Render physical miniature base rims, 3" Combat Range auras, 0.5" Coherency rings,
 * and Spearhead 6" printed Objective circles directly onto Foundry VTT v14 Canvas Tokens!
 */
export class TokenAuras {
  static globalShowCombatRange = false;
  static globalShowCoherency = false;

  static registerHooks() {
    Hooks.on("refreshToken", (token) => {
      try {
        TokenAuras.drawTokenAuras(token);
      } catch (err) {
        console.warn(`${SYSTEM_ID} | Error drawing token aura:`, err);
      }
    });

    const refreshEffectActor = (effect) => {
      if (!globalThis.canvas?.ready) return;
      const actor = effect?.parent;
      if (!actor) return;
      for (const t of canvas.tokens.placeables) {
        if (t.actor === actor || t.actor?.id === actor.id || t.document?.actorId === actor.id) {
          try {
            TokenAuras.drawStatusBadges(t);
          } catch (err) {
            console.warn(`${SYSTEM_ID} | Error refreshing status badge:`, err);
          }
        }
      }
    };
    Hooks.on("createActiveEffect", refreshEffectActor);
    Hooks.on("updateActiveEffect", refreshEffectActor);
    Hooks.on("deleteActiveEffect", refreshEffectActor);

    Hooks.on("destroyToken", (token) => {
      if (token._aosAuraContainer) {
        token._aosAuraContainer.destroy({ children: true });
        token._aosAuraContainer = null;
      }
      if (token._aosStatusContainer) {
        token._aosStatusContainer.destroy({ children: true });
        token._aosStatusContainer = null;
      }
    });
  }

  static toggleGlobalCombatRange() {
    TokenAuras.globalShowCombatRange = !TokenAuras.globalShowCombatRange;
    if (canvas?.ready) {
      canvas.tokens.placeables.forEach((t) => TokenAuras.drawTokenAuras(t));
    }
    ui.notifications.info(
      TokenAuras.globalShowCombatRange
        ? "已開啟全場 3\" 近戰範圍光環 (Combat Range 3\")"
        : "已關閉全場 3\" 近戰範圍光環（個別單位勾選者仍會顯示）"
    );
  }

  static drawStatusBadges(token) {
    if (!token || !token.actor || token.isPreview || typeof PIXI === "undefined") return;

    const actor = token.actor;
    const markers = [];
    for (const ef of actor.effects || []) {
      if (ef.disabled) continue;
      const isMarker =
        Boolean(ef.getFlag?.(SYSTEM_ID, "isSpearheadMarker")) ||
        Array.from(ef.statuses || []).some((s) => String(s).startsWith("aos-"));
      if (!isMarker) continue;
      const count = Number(ef.getFlag?.(SYSTEM_ID, "markerCount")) || 1;
      const rawName = String(ef.name || "狀態").replace(/\s*\([^)]*\)\s*/g, " ").trim();
      const shortName = rawName.includes("×") ? rawName : count > 1 ? `${rawName} ×${count}` : rawName;
      markers.push({
        id: ef.getFlag?.(SYSTEM_ID, "markerId") || "",
        label: shortName
      });
    }

    if (!markers.length) {
      if (token._aosStatusContainer && !token._aosStatusContainer.destroyed) {
        token._aosStatusContainer.removeChildren().forEach((c) => c.destroy?.({ children: true }));
      }
      return;
    }

    if (!token._aosStatusContainer || token._aosStatusContainer.destroyed) {
      const c = new PIXI.Container();
      c.eventMode = "none";
      c.interactiveChildren = false;
      c.zIndex = 200;
      token.addChild(c);
      token._aosStatusContainer = c;
    } else {
      token._aosStatusContainer.removeChildren().forEach((c) => c.destroy?.({ children: true }));
      // Keep on top of mesh
      if (token.children && token.children[token.children.length - 1] !== token._aosStatusContainer) {
        token.addChild(token._aosStatusContainer);
      }
    }

    const container = token._aosStatusContainer;
    const wPx = token.w || 100;
    const cx = wPx / 2;
    const badgeColor = (id) => {
      if (id === "aos-grudge-mark") return { bg: 0x1d4ed8, border: 0x93c5fd, text: "#eff6ff" };
      if (id === "aos-grudged" || id === "aos-strike-last" || id === "aos-quarry") {
        return { bg: 0x991b1b, border: 0xfca5a5, text: "#fef2f2" };
      }
      if (id === "aos-strike-first" || id === "aos-ward-5") {
        return { bg: 0x166534, border: 0x86efac, text: "#f0fdf4" };
      }
      return { bg: 0x78350f, border: 0xfcd34d, text: "#fef3c7" };
    };

    const fontSize = Math.max(11, Math.min(18, Math.round(wPx * 0.12)));
    let curY = -Math.round(fontSize * 0.9);
    for (const m of markers) {
      const pal = badgeColor(m.id);
      const style = new PIXI.TextStyle({
        fontFamily: "Noto Sans TC, Signika, sans-serif",
        fontSize,
        fontWeight: "bold",
        fill: pal.text,
        stroke: "#0f172a",
        strokeThickness: 3
      });
      const txt = new PIXI.Text(m.label, style);
      txt.anchor?.set?.(0.5, 0.5);
      const padX = Math.max(6, Math.round(fontSize * 0.55));
      const padY = Math.max(3, Math.round(fontSize * 0.28));
      const bw = (txt.width || m.label.length * fontSize * 0.7) + padX * 2;
      const bh = (txt.height || fontSize + 4) + padY * 2;
      const bg = new PIXI.Graphics();
      if (typeof bg.beginFill === "function") {
        bg.lineStyle(2, pal.border, 0.95);
        bg.beginFill(pal.bg, 0.92);
        bg.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, Math.round(bh / 2));
        bg.endFill();
      } else if (typeof bg.roundRect === "function") {
        bg.roundRect(-bw / 2, -bh / 2, bw, bh, Math.round(bh / 2));
        bg.fill({ color: pal.bg, alpha: 0.92 });
        bg.stroke({ width: 2, color: pal.border, alpha: 0.95 });
      }
      const pill = new PIXI.Container();
      pill.addChild(bg);
      pill.addChild(txt);
      pill.position.set(cx, curY);
      container.addChild(pill);
      curY -= bh + 4;
    }
  }

  static drawTokenAuras(token) {
    if (!token || !token.actor || token.isPreview) return;

    TokenAuras.drawStatusBadges(token);

    if (!token._aosAuraContainer || token._aosAuraContainer.destroyed) {
      const container = new PIXI.Container();
      container.eventMode = "none";
      container.interactiveChildren = false;
      // Add behind the token mesh/children
      token.addChildAt(container, 0);
      token._aosAuraContainer = container;

      const gfx = new PIXI.Graphics();
      container.addChild(gfx);
      token._aosAuraGfx = gfx;
    }

    const g = token._aosAuraGfx;
    g.clear();

    const actor = token.actor;
    const ppi = getPixelsPerInch(token.document.parent);
    const wPx = token.w;
    const hPx = token.h;
    const cx = wPx / 2;
    const cy = hPx / 2;
    const rx = wPx / 2;
    const ry = hPx / 2;
    const rotRad = ((token.document.rotation || 0) * Math.PI) / 180;

    g.position.set(cx, cy);
    g.rotation = rotRad;

    if (actor.type === "unit") {
      const side = actor.system.side;
      const rimColor =
        side === "defender" ? 0xd9483b : side === "attacker" ? 0x3b82f6 : 0xd4af37;

      // 1. Physical Miniature Base Rim (always visible so players see exact round/oval base edge)
      drawEllipseRing(g, 0, 0, rx, ry, {
        strokeWidth: 3,
        strokeColor: rimColor,
        strokeAlpha: 0.9,
        fillColor: rimColor,
        fillAlpha: 0.12
      });

      // 2. 0.5" Coherency Ring (from base edge)
      const showCoh =
        TokenAuras.globalShowCoherency ||
        actor.system.base?.showCoherency ||
        (token.controlled && actor.system.models?.max > 1);
      if (showCoh) {
        const cohPx = SPEARHEAD_BOARD.coherencyInches * ppi;
        drawEllipseRing(g, 0, 0, rx + cohPx, ry + cohPx, {
          strokeWidth: 1.5,
          strokeColor: 0x38bdf8,
          strokeAlpha: 0.65
        });
      }

      // 3. 3" Combat Range Aura (from base edge)
      const showCombat =
        TokenAuras.globalShowCombatRange ||
        actor.system.base?.showCombatRange ||
        token.hover ||
        token.controlled;
      if (showCombat) {
        const combatPx = SPEARHEAD_BOARD.combatRangeInches * ppi;
        drawEllipseRing(g, 0, 0, rx + combatPx, ry + combatPx, {
          strokeWidth: 2,
          strokeColor: side === "defender" ? 0xef4444 : 0xf59e0b,
          strokeAlpha: token.controlled || actor.system.base?.showCombatRange ? 0.75 : 0.4,
          fillColor: side === "defender" ? 0xef4444 : 0xf59e0b,
          fillAlpha: 0.05
        });
      }
    } else if (actor.type === "objective") {
      const ctrl = actor.system.controlledBy || "none";
      const zoneColor =
        ctrl === "attacker" ? 0x3b82f6 : ctrl === "defender" ? 0xef4444 : 0xd4af37;

      // Spearhead-only rule: the printed 6" diameter circle (3" radius) IS the entire objective.
      // Models must be wholly or partially ON the circle to contest it (NO outer 3" halo!).
      drawEllipseRing(g, 0, 0, rx, ry, {
        strokeWidth: 2.5,
        strokeColor: 0xffd700,
        strokeAlpha: 0.92,
        fillColor: zoneColor,
        fillAlpha: 0.14
      });
    } else if (actor.type === "terrain") {
      // Exact L-shaped / rectangular terrain footprint polygon (rotates with g.rotation)
      const polyPts = getTerrainLocalPolygon(token.document, ppi);
      const flat = [];
      for (const p of polyPts) flat.push(p.x, p.y);
      const isSelected = Boolean(token.controlled || token.hover);
      const strokeColor = token.controlled
        ? 0xf97316
        : token.hover
          ? 0xfbbf24
          : actor.system?.obscuring
            ? 0xf59e0b
            : 0xc8c0a0;
      const strokeAlpha = token.controlled ? 0.95 : token.hover ? 0.8 : 0.42;
      const fillAlpha = token.controlled ? 0.18 : token.hover ? 0.12 : 0.06;

      if (flat.length >= 6) {
        if (typeof g.lineStyle === "function") {
          // PIXI v7
          g.lineStyle(isSelected ? 2 : 1.5, strokeColor, strokeAlpha);
          g.beginFill(strokeColor, fillAlpha);
          g.drawPolygon(flat);
          g.endFill();
        } else if (typeof g.poly === "function") {
          // PIXI v8 (FVTT v14)
          g.poly(flat, true);
          g.fill({ color: strokeColor, alpha: fillAlpha });
          g.stroke({ width: isSelected ? 2 : 1.5, color: strokeColor, alpha: strokeAlpha });
        }
      }
    }
  }
}
