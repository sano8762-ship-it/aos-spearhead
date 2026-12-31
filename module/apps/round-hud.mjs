import { SYSTEM_ID, TURN_PHASES } from "../constants.mjs";
import { BattleTrackerApp } from "./battle-tracker.mjs";
import { TableManager } from "./table-manager.mjs";

const HUD_ID = "aos-spearhead-round-hud";

/**
 * Persistent top-center canvas HUD bar displaying the viewer's active Table's:
 * - Battle Round (`第 X/4 輪`) & Turn (`回合 1/2`)
 * - Active Side & live VP scoreboard (clickable to switch turn)
 * - Interactive 7-Phase Stepper (`英雄 → 移動 → 射擊 → 衝鋒 → 近戰 → 回合末 → 計分`)
 * - One-click Start-of-Round Roll & Card Draw (`🎲 開輪擲骰抽牌`)
 * - Quick Prev / Next Phase, End Turn, Expand Tracker, and Collapse/Expand toggle
 */
export class RoundPhaseHud {
  static collapsed = false;
  static hidden = false;
  static _hooksBound = false;

  static registerHooks() {
    if (RoundPhaseHud._hooksBound) return;
    RoundPhaseHud._hooksBound = true;

    const refresh = () => RoundPhaseHud.render();
    Hooks.on("ready", refresh);
    Hooks.on("canvasReady", refresh);
    Hooks.on("aosBattleStateChanged", refresh);
    Hooks.on("aosTableChanged", refresh);
  }

  static toggleVisibility() {
    RoundPhaseHud.hidden = !RoundPhaseHud.hidden;
    RoundPhaseHud.render();
    return !RoundPhaseHud.hidden;
  }

  static toggleCollapse() {
    RoundPhaseHud.collapsed = !RoundPhaseHud.collapsed;
    RoundPhaseHud.render();
  }

  static escapeHtml(str) {
    if (typeof globalThis.foundry?.utils?.escapeHTML === "function") {
      return globalThis.foundry.utils.escapeHTML(String(str ?? ""));
    }
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  static buildHtml() {
    const tid = TableManager.getUserTableId();
    const tbl = TableManager.getTable(tid) || TableManager.getCurrentUserTable();
    const tableLabel = (tbl?.name || tid).split(" (")[0];
    const state = BattleTrackerApp.getState(tid);
    const currentPhase = TURN_PHASES[state.phaseIndex] ?? TURN_PHASES[0];
    const esc = RoundPhaseHud.escapeHtml;

    const isAtk = state.activeSide === "attacker";
    const atkVp = state.sides.attacker.vp ?? 0;
    const defVp = state.sides.defender.vp ?? 0;
    const twistName = state.activeTwist?.name || "";
    const twistSummary = state.activeTwist?.summary || "";

    if (RoundPhaseHud.collapsed) {
      return `
        <div class="aos-hud-bar is-collapsed">
          <span class="aos-hud-table">${esc(tableLabel)}</span>
          <span class="aos-hud-round">第 <strong>${state.round}/${state.maxRounds}</strong> 輪 · R${state.turnInRound}</span>
          <span class="aos-hud-phase-pill" style="background:${currentPhase.color};">${esc(currentPhase.short)}</span>
          <button type="button" class="aos-hud-btn gold" data-aos-hud="startRound" title="一鍵執行本輪開始：先攻擲骰 + 抽轉折卡 + 雙方補滿 3 張戰術卡">
            <i class="fa-solid fa-dice"></i> 開輪
          </button>
          <button type="button" class="aos-hud-btn" data-aos-hud="nextPhase" title="進入下一階段">
            <i class="fa-solid fa-chevron-right"></i>
          </button>
          <button type="button" class="aos-hud-btn subtle" data-aos-hud="toggleCollapse" title="展開輪次與階段列">
            <i class="fa-solid fa-chevron-down"></i>
          </button>
        </div>
      `;
    }

    const phaseChips = TURN_PHASES.map((p, idx) => {
      const cls =
        idx === state.phaseIndex ? "active" : idx < state.phaseIndex ? "done" : "";
      return `
        <button
          type="button"
          class="aos-hud-phase ${cls}"
          style="--phase-color:${p.color};"
          data-aos-hud="setPhase"
          data-index="${idx}"
          title="${esc(p.label)} — ${esc(p.reminder)}"
        >${esc(p.short)}</button>
      `;
    }).join("");

    const twistBanner = twistName
      ? `<div class="aos-hud-twist" title="${esc(twistSummary)}"><i class="fa-solid fa-hurricane"></i> <strong>轉折：</strong>${esc(twistName)}</div>`
      : `<div class="aos-hud-twist is-empty"><i class="fa-solid fa-circle-info"></i> 尚未抽轉折卡 — 點右側「開輪擲骰抽牌」一鍵開局</div>`;

    return `
      <div class="aos-hud-bar">
        <div class="aos-hud-left">
          <span class="aos-hud-table" title="目前顯示的對戰桌次">${esc(tableLabel)}</span>
          <span class="aos-hud-round">第 <strong>${state.round}/${state.maxRounds}</strong> 輪 <small>T${state.turnInRound}/2</small></span>
          <button type="button" class="aos-hud-side atk ${isAtk ? "active" : ""}" data-aos-hud="switchSide" data-side="attacker" title="點擊切換由進攻方行動">
            🔵 ${atkVp}
          </button>
          <button type="button" class="aos-hud-side def ${!isAtk ? "active" : ""}" data-aos-hud="switchSide" data-side="defender" title="點擊切換由防守方行動">
            🔴 ${defVp}
          </button>
        </div>

        <div class="aos-hud-phases" role="group" aria-label="回合七大階段">
          <button type="button" class="aos-hud-btn subtle" data-aos-hud="prevPhase" title="上一階段">
            <i class="fa-solid fa-chevron-left"></i>
          </button>
          ${phaseChips}
          <button type="button" class="aos-hud-btn primary" data-aos-hud="nextPhase" title="下一階段（自動廣播至本桌聊天）">
            <i class="fa-solid fa-chevron-right"></i>
          </button>
        </div>

        <div class="aos-hud-actions">
          <button type="button" class="aos-hud-btn gold" data-aos-hud="startRound" title="一鍵執行每輪開始：先攻擲骰 (1D6 vs 1D6) + 判定劣勢方 + 抽轉折卡 + 雙方戰術卡補滿 3 張">
            <i class="fa-solid fa-dice"></i> 開輪擲骰抽牌
          </button>
          <button type="button" class="aos-hud-btn purple" data-aos-hud="endTurn" title="結束本方回合（下半回合結束後自動進入下一輪並擲骰抽牌）">
            <i class="fa-solid fa-forward-step"></i> 結束回合
          </button>
          <button type="button" class="aos-hud-btn subtle" data-aos-hud="openTracker" title="開啟完整戰局與手牌面板">
            <i class="fa-solid fa-chess-rook"></i>
          </button>
          <button type="button" class="aos-hud-btn subtle" data-aos-hud="toggleCollapse" title="收合輪次列">
            <i class="fa-solid fa-chevron-up"></i>
          </button>
        </div>
      </div>
      ${twistBanner}
    `;
  }

  static render() {
    const doc = globalThis.document;
    if (!doc?.body) return;

    let el = doc.getElementById(HUD_ID);
    if (RoundPhaseHud.hidden) {
      el?.remove();
      return;
    }
    if (!el) {
      el = doc.createElement("aside");
      el.id = HUD_ID;
      el.className = "aos-round-hud";
      el.setAttribute("aria-label", "先鋒戰棋輪次與階段導覽列");
      doc.body.appendChild(el);
    }

    el.innerHTML = RoundPhaseHud.buildHtml();

    el.querySelectorAll("[data-aos-hud]").forEach((btn) => {
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const act = btn.dataset.aosHud;
        const tid = TableManager.getUserTableId();
        if (act === "toggleCollapse") {
          RoundPhaseHud.toggleCollapse();
        } else if (act === "openTracker") {
          BattleTrackerApp.open(tid);
        } else if (act === "setPhase") {
          await BattleTrackerApp.setPhase(Number(btn.dataset.index || 0), tid);
        } else if (act === "prevPhase") {
          await BattleTrackerApp.prevPhase(tid);
        } else if (act === "nextPhase") {
          await BattleTrackerApp.nextPhase(tid);
        } else if (act === "switchSide") {
          await BattleTrackerApp.switchActiveSide(btn.dataset.side, tid);
        } else if (act === "endTurn") {
          await BattleTrackerApp.endTurn(tid);
        } else if (act === "startRound") {
          await BattleTrackerApp.runStartOfRoundSequence(tid);
        }
      });
    });
  }
}
