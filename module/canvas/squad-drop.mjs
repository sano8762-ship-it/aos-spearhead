import { MM_PER_INCH, SPEARHEAD_BOARD } from "../constants.mjs";

const { DialogV2 } = foundry.applications.api;

/**
 * Pure formation offset calculator (centered at 0,0 in pixels).
 * Ensures every model respects a clean base-to-base gap (default 0.15", well within 0.5" Coherency)
 * with zero overlapping bases.
 */
export function computeSquadFormationOffsets(
  count,
  widthIn = 1.26,
  heightIn = 1.26,
  ppi = SPEARHEAD_BOARD.pixelsPerInch,
  formation = "twoRows",
  gapIn = 0.15
) {
  const n = Math.max(1, Math.floor(Number(count) || 1));
  if (n === 1) return [{ x: 0, y: 0 }];

  const wPx = Math.max(16, Number(widthIn) * ppi);
  const hPx = Math.max(16, Number(heightIn) * ppi);
  const gapPx = Math.max(4, Number(gapIn) * ppi);
  const stepX = wPx + gapPx;
  const stepY = hPx + gapPx;

  if (formation === "line") {
    // Vertical single line facing Left/Right across the battlefield
    const startY = -((n - 1) * stepY) / 2;
    return Array.from({ length: n }, (_, i) => ({
      x: 0,
      y: Math.round(startY + i * stepY)
    }));
  }

  if (formation === "cluster") {
    const offsets = [{ x: 0, y: 0 }];
    let placed = 1;
    let ring = 1;
    const baseRadius = Math.max(stepX, stepY);
    while (placed < n) {
      const r = baseRadius * ring;
      const slots = Math.max(6, Math.round((2 * Math.PI * r) / Math.max(stepX, stepY)));
      const take = Math.min(slots, n - placed);
      for (let i = 0; i < take; i++) {
        const angle = (2 * Math.PI * i) / take - Math.PI / 2;
        offsets.push({
          x: Math.round(Math.cos(angle) * r),
          y: Math.round(Math.sin(angle) * r)
        });
        placed++;
      }
      ring++;
    }
    return offsets;
  }

  // Default: "twoRows" (雙排縱陣 — facing Left/Right across the battlefield)
  const perCol = n <= 2 ? n : Math.ceil(n / 2);
  const cols = Math.ceil(n / perCol);
  const totalWidth = (cols - 1) * stepX;
  const offsets = [];

  for (let c = 0; c < cols; c++) {
    const remaining = n - c * perCol;
    const colCount = Math.min(perCol, remaining);
    const colStartY = -((colCount - 1) * stepY) / 2;
    const x = Math.round(-totalWidth / 2 + c * stepX);
    for (let r = 0; r < colCount; r++) {
      offsets.push({
        x,
        y: Math.round(colStartY + r * stepY)
      });
    }
  }
  return offsets;
}

/**
 * Intercepts dragging a multi-model Unit Actor onto the canvas so players can
 * choose how many models to spawn at once in a neat, coherent formation.
 */
export class SquadDropManager {
  static _hooksBound = false;

  static registerHooks() {
    if (SquadDropManager._hooksBound) return;
    SquadDropManager._hooksBound = true;

    Hooks.on("dropCanvasData", (canvas, data) => {
      if (!data || data.type !== "Actor" || !data.uuid) return true;
      if (!canvas?.scene) return true;

      const actor =
        typeof globalThis.fromUuidSync === "function"
          ? globalThis.fromUuidSync(data.uuid)
          : null;

      // Only intercept World Unit Actors with max models > 1
      if (!actor || actor.documentName !== "Actor" || actor.type !== "unit") return true;
      const maxModels = Math.max(1, Number(actor.system?.models?.max ?? 1));
      if (maxModels <= 1) return true;

      const user = globalThis.game?.user;
      if (!user?.isGM && !actor.testUserPermission?.(user, "OWNER")) return true;

      const dropX = Number(data.x ?? canvas.scene.width / 2);
      const dropY = Number(data.y ?? canvas.scene.height / 2);

      // Cancel Foundry's default single-token drop and open our multi-model spawner dialog
      SquadDropManager.promptAndSpawn(actor, dropX, dropY, canvas.scene);
      return false;
    });
  }

  static async promptAndSpawn(actor, dropX, dropY, scene = null) {
    const targetScene = scene || globalThis.canvas?.scene;
    if (!targetScene || !actor) return [];

    const maxModels = Math.max(1, Number(actor.system?.models?.max ?? 1));
    const aliveModels = Math.max(1, Math.min(maxModels, Number(actor.system?.models?.value ?? maxModels)));
    const halfModels = Math.max(1, Math.ceil(maxModels / 2));

    const widthMm = Number(actor.system?.base?.widthMm ?? 32);
    const heightMm = Number(actor.system?.base?.heightMm ?? widthMm);
    const widthIn = Number(actor.prototypeToken?.width || widthMm / MM_PER_INCH || 1.26);
    const heightIn = Number(actor.prototypeToken?.height || heightMm / MM_PER_INCH || 1.26);

    const safeName = foundry.utils.escapeHTML(actor.name);
    const quickButtons = [
      `<button type="button" class="aos-sm-btn" data-sq-preset="1">1 隻</button>`,
      maxModels >= 4
        ? `<button type="button" class="aos-sm-btn" data-sq-preset="${halfModels}">半編 (${halfModels})</button>`
        : "",
      aliveModels !== maxModels && aliveModels > 1
        ? `<button type="button" class="aos-sm-btn primary" data-sq-preset="${aliveModels}">存活 (${aliveModels})</button>`
        : "",
      `<button type="button" class="aos-sm-btn gold" data-sq-preset="${maxModels}">滿編 (${maxModels} 隻)</button>`
    ]
      .filter(Boolean)
      .join("");

    const choice = await DialogV2.wait({
      window: {
        title: `一次部署多模型 — ${actor.name}`,
        icon: "fa-solid fa-users"
      },
      position: { width: 440 },
      content: `
        <div class="aos-form-grid">
          <p class="aos-rule-hint" style="margin:0 0 6px;">
            <strong>${safeName}</strong> 為多模型單位（滿編 <strong>${maxModels}</strong> 隻，目前存活 <strong>${aliveModels}</strong> 隻）。請選擇這次要一次放到場上的模型數量與陣型：
          </p>
          <div class="form-group">
            <label>放置模型數量 (1 ～ ${maxModels})</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input type="range" name="countRange" min="1" max="${maxModels}" value="${aliveModels}" style="flex:1;" />
              <input type="number" name="count" min="1" max="${maxModels}" value="${aliveModels}" style="width:68px;text-align:center;font-weight:800;" />
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;">
              ${quickButtons}
            </div>
          </div>
          <div class="form-group">
            <label>隊形排列 Formation（自動保持 0.15" 間距，符合 0.5" 凝聚力）</label>
            <select name="formation">
              <option value="twoRows" selected>雙排縱陣 (2 Vertical Ranks) — 推薦（左右對峙）</option>
              <option value="line">單排縱列 (Single Vertical Line)</option>
              <option value="cluster">緊密圓陣／叢聚 (Cluster)</option>
            </select>
          </div>
          <label style="display:flex;align-items:center;gap:6px;">
            <input type="checkbox" name="numberModels" checked />
            為每個模型自動編號（例：${safeName} #1、#2…）
          </label>
          <label style="display:flex;align-items:center;gap:6px;">
            <input type="checkbox" name="selectAfter" checked />
            放置後自動全選這批模型（方便一次拖曳移動佈陣）
          </label>
        </div>
      `,
      render: (ev, dialog) => {
        const root = dialog?.element || ev?.target?.element;
        if (!root) return;
        const rangeEl = root.querySelector('input[name="countRange"]');
        const numEl = root.querySelector('input[name="count"]');
        const sync = (val) => {
          const clamped = Math.max(1, Math.min(maxModels, Number(val) || 1));
          if (rangeEl) rangeEl.value = String(clamped);
          if (numEl) numEl.value = String(clamped);
        };
        rangeEl?.addEventListener("input", () => sync(rangeEl.value));
        numEl?.addEventListener("input", () => sync(numEl.value));
        root.querySelectorAll("[data-sq-preset]").forEach((btn) => {
          btn.addEventListener("click", () => sync(btn.dataset.sqPreset));
        });
      },
      buttons: [
        {
          action: "spawn",
          label: "一次放到場上",
          icon: "fa-solid fa-wand-magic-sparkles",
          default: true,
          callback: (ev, btn) => {
            const f = btn.form.elements;
            return {
              count: Math.max(1, Math.min(maxModels, Math.floor(Number(f.count.value) || aliveModels))),
              formation: f.formation.value || "twoRows",
              numberModels: Boolean(f.numberModels.checked),
              selectAfter: Boolean(f.selectAfter.checked)
            };
          }
        },
        { action: "cancel", label: "取消" }
      ]
    });

    if (!choice || typeof choice !== "object") return [];

    const ppi = Number(targetScene.grid?.size || SPEARHEAD_BOARD.pixelsPerInch);
    const wPx = widthIn * ppi;
    const hPx = heightIn * ppi;
    const offsets = computeSquadFormationOffsets(
      choice.count,
      widthIn,
      heightIn,
      ppi,
      choice.formation,
      0.15
    );

    const maxX = Math.max(0, Number(targetScene.width || 3000) - wPx);
    const maxY = Math.max(0, Number(targetScene.height || 2240) - hPx);

    const tokenDocs = [];
    for (let i = 0; i < offsets.length; i++) {
      const off = offsets[i];
      // FVTT Token x,y is top-left corner; center each model around dropX + off.x, dropY + off.y
      const tx = Math.round(Math.max(0, Math.min(maxX, dropX + off.x - wPx / 2)));
      const ty = Math.round(Math.max(0, Math.min(maxY, dropY + off.y - hPx / 2)));
      const baseData = { x: tx, y: ty };
      if (choice.numberModels && choice.count > 1) {
        baseData.name = `${actor.name} #${i + 1}`;
      }
      const td = await actor.getTokenDocument(baseData);
      tokenDocs.push(td.toObject());
    }

    const created = await targetScene.createEmbeddedDocuments("Token", tokenDocs);

    if (choice.selectAfter && created?.length && globalThis.canvas?.tokens?.get) {
      globalThis.canvas.tokens.releaseAll?.();
      created.forEach((doc, idx) => {
        const placeable = globalThis.canvas.tokens.get(doc.id);
        placeable?.control?.({ releaseOthers: idx === 0 });
      });
    }

    globalThis.ui?.notifications?.info?.(
      `已一次將 ${created.length} 隻【${actor.name}】模型放置到場上！`
    );
    return created;
  }
}
