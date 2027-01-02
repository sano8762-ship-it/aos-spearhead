import { SYSTEM_ID, TURN_PHASES } from "../constants.mjs";
import { BATTLEMAT_BOARDS, BattlefieldGenerator } from "./battlefield-generator.mjs";
import { BattleTrackerApp } from "./battle-tracker.mjs";
import { TableManager } from "./table-manager.mjs";

const HUD_ID = "aos-spearhead-round-hud";

/**
 * Persistent top-center canvas HUD bar displaying the viewer's active Table's:
 * - Battle Round (`第 X/4 輪`) & Turn (`回合 1/2`)
 * - Active Side & live VP scoreboard (clickable to switch turn)
 * - Interactive 7-Phase Stepper (`回合開始 → 英雄 → 移動 → 射擊 → 衝鋒 → 近戰 → 回合結束`)
 * - One-click Start-of-Round Roll & Card Draw (`🎲 開輪擲骰抽牌`)
 * - Live GM Battlemat Board switcher (`烈焰荒原 / 碧玉苔原 / 黃沙古墓 / 寒霜凍土 / 線框圖`)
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
          <span class="aos-hud-round">第 <strong>${state.round}/${state.maxRounds}</strong> 輪 · T${state.turnInRound}</span>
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

    const curBg = BattlefieldGenerator.getSceneBackgroundSrc(globalThis.canvas?.scene);
    const isGM = Boolean(globalThis.game?.user?.isGM);
    const deployMode = state.deployment === "diagonal" ? "diagonal" : "horizontal";
    const terrainLocked = Boolean(state.terrainLocked);
    const terrainLockBtnHtml = terrainLocked
      ? `<button type="button" class="aos-hud-btn subtle" disabled style="opacity:0.65;cursor:not-allowed;" title="地形已鎖定！本場無法再變更，需等本場結束／重置至下一場部署階段才能調整">
           <i class="fa-solid fa-lock"></i> 地形已鎖
         </button>`
      : `<button type="button" class="aos-hud-btn subtle" data-aos-hud="lockTerrain" title="部署完成後按此鎖定地形；鎖定後本場無法再移動或旋轉，直到本場結束進入下一場部署階段">
           <i class="fa-solid fa-lock-open"></i> 鎖定地形
         </button>`;
    const deployBtnHtml = `<button type="button" class="aos-hud-btn subtle" data-aos-hud="toggleDeployment" title="切換部署方式：對邊 (Horizontal) / 斜邊 (Diagonal)，並即時顯示部署區域">
      <i class="fa-solid fa-diamond-turn-right"></i> ${deployMode === "diagonal" ? "斜邊" : "對邊"}
    </button><button type="button" class="aos-hud-btn subtle" data-aos-hud="toggleDeploymentOverlay" title="顯示或隱藏戰場上的可部署區域與 6\" 中立緩衝帶">
      <i class="fa-solid fa-border-all"></i> 部署區
    </button>${terrainLockBtnHtml}`;
    const boardSwitcherHtml = `<select class="aos-hud-board-select" data-aos-hud-board title="即時切換本場 30×22.4 戰場底板（後攻／防守方選定場地）">${BATTLEMAT_BOARDS.map((b) => {
      const sel =
        (b.src && curBg === b.src) || (!b.src && curBg.endsWith(".svg")) ? "selected" : "";
      const shortLbl = b.label.split(" (")[0];
      return `<option value="${esc(b.id)}" ${sel}>${esc(shortLbl)}</option>`;
    }).join("")}</select>`;

    const twistBanner = twistName
      ? `<div class="aos-hud-twist" title="${esc(twistSummary)}"><i class="fa-solid fa-hurricane"></i> <strong>轉折：</strong>${esc(twistName)}</div>`
      : `<div class="aos-hud-twist is-empty"><i class="fa-solid fa-circle-info"></i> 尚未抽轉折卡 — 第 1 輪先點「比先後攻」選場地與部署區，再點「開輪擲骰抽牌」</div>`;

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
          ${deployBtnHtml}
          ${boardSwitcherHtml}
          <button type="button" class="aos-hud-btn" data-aos-hud="rollOff" title="戰前擲骰比先後攻 (1D6 vs 1D6) → 後攻選擇場地、底板與部署方式（對邊／斜邊）">
            <i class="fa-solid fa-dice-d6"></i> 比先後攻
          </button>
          <button type="button" class="aos-hud-btn gold" data-aos-hud="startRound" title="一鍵執行每輪開始：先攻擲骰 (1D6 vs 1D6) + 判定劣勢方 + 抽轉折卡 + 雙方戰術卡補滿 3 張">
            <i class="fa-solid fa-dice"></i> 開輪擲骰抽牌
          </button>
          <button type="button" class="aos-hud-btn purple" data-aos-hud="endTurn" title="結束本方回合（下半回合結束後自動進入下一輪並擲骰抽牌）">
            <i class="fa-solid fa-forward-step"></i> 結束回合
          </button>
          ${game.user.isGM ? `<button type="button" class="aos-hud-btn subtle" data-aos-hud="opponent" title="電腦對手（規則型，逐步確認）"><i class="fa-solid fa-robot"></i></button>` : ""}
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

    el.querySelector("[data-aos-hud-board]")?.addEventListener("change", async (ev) => {
      await BattlefieldGenerator.switchCurrentSceneBoard(ev.target.value);
    });

    el.querySelectorAll("[data-aos-hud]").forEach((btn) => {
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const act = btn.dataset.aosHud;
        const tid = TableManager.getUserTableId();
        if (act === "toggleCollapse") {
          RoundPhaseHud.toggleCollapse();
        } else if (act === "opponent") {
          game.aosSpearhead.openOpponent();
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
        } else if (act === "rollOff") {
          await BattleTrackerApp.runPriorityRollOff(tid);
        } else if (act === "startRound") {
          await BattleTrackerApp.runStartOfRoundSequence(tid);
        } else if (act === "toggleDeployment") {
          const cur = BattleTrackerApp.getState(tid)?.deployment === "diagonal" ? "diagonal" : "horizontal";
          await BattleTrackerApp.setDeployment(cur === "diagonal" ? "horizontal" : "diagonal", tid);
        } else if (act === "toggleDeploymentOverlay") {
          const { DeploymentOverlay } = await import("../canvas/deployment-overlay.mjs");
          const shown = DeploymentOverlay.toggleVisibility();
          globalThis.ui?.notifications?.info?.(shown ? "已顯示可部署區域與 6\" 中立緩衝帶！" : "已隱藏部署區域疊圖。");
        } else if (act === "lockTerrain") {
          const confirmed = await foundry.applications.api.DialogV2.confirm({
            window: { title: "🔒 鎖定本場地形", icon: "fa-solid fa-lock" },
            content: `<p>確定要<strong>鎖定本場地形</strong>嗎？</p><p>鎖定後本場遊戲期間<strong>無法再移動或旋轉任何地形</strong>，直到本場結束、重置進入下一場部署階段才會自動解鎖。</p>`
          });
          if (confirmed) {
            await BattleTrackerApp.lockTerrain(tid);
          }
        }
      });
    });
  }
}
