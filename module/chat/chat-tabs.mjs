import { SYSTEM_ID } from "../constants.mjs";
import { TableManager, TableManagerApp } from "../apps/table-manager.mjs";

/**
 * Multi-Table Tabbed Chat & Dice/Ability Isolation Manager for Foundry VTT v14.
 *
 * Guarantees:
 * 1. Every dice roll, weapon attack, save/ward card, warscroll ability, core action, and phase/tactic card
 *    is strictly tagged `channel: "table"` with the originating `tableId` — NEVER leaking to other tables,
 *    muting other tables' dice sounds, floating toasts, and 3D dice!
 * 2. Plain text chat can be sent cross-table (`channel: "global"`) across all tables or table-locally (`channel: "table"`).
 * 3. Injects a native Tabbed Header (`🎲 本桌戰報`, `💬 跨桌聊天`, `📋 綜合`, plus `👁️ 全桌` for GM)
 *    with unread message badges into Foundry VTT v14's `ChatLog` (and detached chat popouts).
 */
export class TabbedChatManager {
  /** @type {"table" | "global" | "combined" | "gm-all"} */
  static activeTab = "table";

  /** @type {"table" | "global"} */
  static sendChannel = "table";

  static unreadGlobal = 0;
  static unreadTable = 0;
  static #notifyPatched = false;
  static #domListenersBound = false;

  static bindGlobalListeners() {
    if (TabbedChatManager.#domListenersBound || !globalThis.document) return;
    TabbedChatManager.#domListenersBound = true;

    const getClosestElement = (target, selector) => {
      if (!target) return null;
      const el = target instanceof globalThis.Element ? target : target.parentElement;
      return el?.closest?.(selector) || null;
    };

    // Capture-phase delegation guarantees clicks work in FVTT v14 sidebar, popouts, and even after DOM re-renders
    document.addEventListener(
      "click",
      async (ev) => {
        const bar = getClosestElement(ev.target, ".aos-chat-multitable-bar");
        if (!bar) return;
        const btn = getClosestElement(ev.target, "[data-aos-chat-act]");
        if (!btn) return;
        ev.preventDefault();
        ev.stopPropagation();
        const act = btn.dataset.aosChatAct;
        try {
          if (act === "tab") {
            TabbedChatManager.setTab(btn.dataset.tab);
          } else if (act === "toggleSend") {
            TabbedChatManager.toggleSendChannel();
          } else if (act === "openLobby") {
            TableManagerApp.open();
          }
        } catch (err) {
          console.error(`${SYSTEM_ID} | chat tab bar click error:`, err);
          globalThis.ui?.notifications?.error?.(`聊天分頁操作失敗：${err.message || err}`);
        }
      },
      true
    );

    document.addEventListener(
      "keydown",
      (ev) => {
        if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
        const bar = getClosestElement(ev.target, ".aos-chat-multitable-bar");
        if (!bar) return;
        const tabBtn = getClosestElement(ev.target, '[role="tab"]');
        if (!tabBtn) return;
        const tabs = Array.from(bar.querySelectorAll('[role="tab"]'));
        const idx = tabs.indexOf(tabBtn);
        if (idx === -1) return;
        ev.preventDefault();
        const nextIdx =
          ev.key === "ArrowRight"
            ? (idx + 1) % tabs.length
            : (idx - 1 + tabs.length) % tabs.length;
        const nextTab = tabs[nextIdx];
        TabbedChatManager.setTab(nextTab.dataset.tab);
        const refreshed = bar.querySelector(`[role="tab"][data-tab="${nextTab.dataset.tab}"]`);
        refreshed?.focus();
      },
      true
    );

    document.addEventListener(
      "change",
      async (ev) => {
        const bar = getClosestElement(ev.target, ".aos-chat-multitable-bar");
        if (!bar) return;
        const sel = getClosestElement(ev.target, "select[data-aos-quick-table]");
        if (!sel) return;
        ev.stopPropagation();
        try {
          await TableManager.setMyActiveTable(sel.value, { viewScene: true, notify: true });
        } catch (err) {
          console.error(`${SYSTEM_ID} | quick table switch error:`, err);
          globalThis.ui?.notifications?.error?.(`切換桌次失敗：${err.message || err}`);
        }
      },
      true
    );
  }

  static registerHooks() {
    TabbedChatManager.bindGlobalListeners();
    Hooks.on("preCreateChatMessage", TabbedChatManager.#onPreCreateChatMessage);
    Hooks.on("createChatMessage", TabbedChatManager.#onCreateChatMessage);
    Hooks.on("renderChatLog", (app, element) => {
      TabbedChatManager.mountIntoChatLog(app, element);
    });
    Hooks.on("renderChatMessageHTML", (message, html) => {
      TabbedChatManager.decorateAndFilterMessageElement(message, html);
    });
    Hooks.on("canvasReady", () => {
      // Scene switch automatically aligns active table if the new Scene belongs to a table
      TableManager.syncActiveTableWithCanvas();
      TabbedChatManager.refreshAllChatViews();
    });
    Hooks.on("aosTableChanged", () => {
      TabbedChatManager.unreadTable = 0;
      TabbedChatManager.refreshAllChatViews();
    });

    // Optional 3D Dice (Dice So Nice!) cross-table isolation if module is installed
    Hooks.on("diceSoNiceRollStart", (messageId, context) => {
      const msg = globalThis.game?.messages?.get(messageId);
      if (!msg) return;
      const meta = TableManager.classifyMessage(msg);
      const myTableId = TableManager.getUserTableId();
      if (meta.channel === "table" && meta.tableId !== myTableId && TabbedChatManager.activeTab !== "gm-all") {
        context.blind = true;
      }
    });
  }

  /**
   * Patch `ui.chat.notify` on `ready` so dice clatter & floating toast notifications from OTHER tables
   * never disturb players on this table, while cross-table global text chat notifies everyone!
   */
  static patchChatNotify() {
    if (TabbedChatManager.#notifyPatched || !globalThis.ui?.chat?.notify) return;
    const origNotify = ui.chat.notify.bind(ui.chat);
    ui.chat.notify = function patchedAosNotify(message, options = {}) {
      try {
        if (message) {
          const meta = TableManager.classifyMessage(message);
          const myTableId = TableManager.getUserTableId();
          if (
            meta.channel === "table" &&
            meta.tableId !== myTableId &&
            TabbedChatManager.activeTab !== "gm-all"
          ) {
            // Suppress audio ping, sidebar pip, and floating card notification from other tables!
            return;
          }
        }
      } catch (err) {
        console.error(`${SYSTEM_ID} | notify filter error:`, err);
      }
      return origNotify(message, options);
    };
    TabbedChatManager.#notifyPatched = true;
  }

  /**
   * Intercept every outgoing ChatMessage before creation to stamp `channel` and `tableId`.
   */
  static #onPreCreateChatMessage(doc, data, options, userId) {
    if (userId && globalThis.game?.user?.id && userId !== game.user.id) return;

    const existingFlags = foundry.utils.deepClone(doc.flags?.[SYSTEM_ID] || {});
    let content = String(doc.content ?? data?.content ?? "");

    // Check explicit text prefixes: `/g `, `/all `, `/跨桌 ` vs `/t `, `/table `, `/本桌 `
    let forcedTextChannel = null;
    const globalPrefixMatch = content.match(/^(?:<p>)?\s*\/(?:g|all|global|跨桌)\s+/i);
    const tablePrefixMatch = content.match(/^(?:<p>)?\s*\/(?:t|table|本桌)\s+/i);

    if (globalPrefixMatch) {
      forcedTextChannel = "global";
      content = content.startsWith("<p>")
        ? "<p>" + content.slice(globalPrefixMatch[0].length)
        : content.slice(globalPrefixMatch[0].length);
    } else if (tablePrefixMatch) {
      forcedTextChannel = "table";
      content = content.startsWith("<p>")
        ? "<p>" + content.slice(tablePrefixMatch[0].length)
        : content.slice(tablePrefixMatch[0].length);
    }

    const hasRolls = Boolean(
      (doc.rolls && doc.rolls.length > 0) ||
        (data?.rolls && data.rolls.length > 0)
    );
    const isSystemCard = Boolean(
      existingFlags.cardType ||
        content.includes("aos-chat-card") ||
        content.includes("dice-roll")
    );
    const isRollOrSkill = hasRolls || isSystemCard;

    // Resolve originating Table ID
    let tableId = existingFlags.tableId || "";
    if (!tableId) {
      const speakerScene = doc.speaker?.scene || data?.speaker?.scene;
      if (speakerScene) {
        tableId = TableManager.getTableIdForScene(speakerScene) || "";
      }
    }
    if (!tableId) {
      tableId = TableManager.getUserTableId();
    }

    const tbl = TableManager.getTable(tableId);
    const tableName = tbl?.name?.split(" (")[0] || tableId;

    // STRICT INVARIANT: Dice rolls and skill/system cards are ALWAYS isolated to "table"!
    let channel = "table";
    if (!isRollOrSkill) {
      if (forcedTextChannel) {
        channel = forcedTextChannel;
      } else if (existingFlags.channel === "table" || existingFlags.channel === "global") {
        channel = existingFlags.channel;
      } else if (TabbedChatManager.activeTab === "global") {
        channel = "global";
      } else {
        channel = TabbedChatManager.sendChannel || "table";
      }
    }

    const updatePayload = {
      [`flags.${SYSTEM_ID}.channel`]: channel,
      [`flags.${SYSTEM_ID}.tableId`]: tableId,
      [`flags.${SYSTEM_ID}.tableName`]: tableName
    };

    if (forcedTextChannel) {
      updatePayload.content = content;
    }

    // Mute default dice sound property for other tables? Wait: `sound` is broadcast to all clients,
    // and our patched `ui.chat.notify` on receiving clients already blocks audio on other tables while keeping audio on the active table!
    doc.updateSource(updatePayload);
  }

  /**
   * Track unread badges and auto-focus own rolls if rolled while viewing Global Chat tab.
   */
  static #onCreateChatMessage(message) {
    const meta = TableManager.classifyMessage(message);
    const myTableId = TableManager.getUserTableId();
    const isMine = message.author?.id === globalThis.game?.user?.id;

    if (isMine) {
      // If player rolled dice or used an ability while looking at pure Global text tab, switch to Table tab so they see their roll!
      if (meta.isRollOrSkill && TabbedChatManager.activeTab === "global") {
        TabbedChatManager.setTab("table");
      }
      return;
    }

    if (meta.channel === "global" && TabbedChatManager.activeTab === "table") {
      TabbedChatManager.unreadGlobal++;
      TabbedChatManager.updateAllTabBars();
    } else if (
      meta.channel === "table" &&
      meta.tableId === myTableId &&
      TabbedChatManager.activeTab === "global"
    ) {
      TabbedChatManager.unreadTable++;
      TabbedChatManager.updateAllTabBars();
    }
  }

  /**
   * Determine whether a given ChatMessage should be visible in the ChatLog under the current tab & table.
   */
  static isMessageVisibleInCurrentTab(message, { forNotificationToast = false } = {}) {
    const myuid = globalThis.game?.user?.id;
    const isDirectWhisper =
      Array.isArray(message.whisper) &&
      message.whisper.length > 0 &&
      (message.whisper.includes(myuid) || message.author?.id === myuid);

    const meta = TableManager.classifyMessage(message);
    const myTableId = TableManager.getUserTableId();

    // Floating notification toasts (#chat-notifications): show own table + global text chat, NEVER other tables!
    if (forNotificationToast) {
      if (isDirectWhisper) return true;
      if (meta.channel === "global") return true;
      return meta.tableId === myTableId;
    }

    const tab = TabbedChatManager.activeTab;
    if (tab === "gm-all" && globalThis.game?.user?.isGM) {
      return true;
    }
    if (isDirectWhisper) {
      return true;
    }
    if (tab === "table") {
      return meta.channel === "table" && meta.tableId === myTableId;
    }
    if (tab === "global") {
      return meta.channel === "global";
    }
    // "combined": own table rolls/skills/chat + cross-table global text chat (other tables' rolls/skills still hidden!)
    return meta.channel === "global" || meta.tableId === myTableId;
  }

  /**
   * Decorate a rendered `<li class="chat-message">` with table/channel badge and apply visibility filter.
   */
  static decorateAndFilterMessageElement(message, html) {
    const el = html instanceof HTMLElement ? html : html?.[0];
    if (!el || !message) return;

    const meta = TableManager.classifyMessage(message);
    el.dataset.aosChannel = meta.channel;
    el.dataset.aosTableId = meta.tableId;

    // Add a compact channel/table badge into message header if not already added
    const headerMeta = el.querySelector(".message-header .message-metadata") || el.querySelector(".message-header");
    if (headerMeta && !el.querySelector(".aos-msg-channel-pill")) {
      const pill = document.createElement("span");
      pill.className = `aos-msg-channel-pill ${meta.channel === "global" ? "is-global" : "is-table"}`;
      if (meta.channel === "global") {
        pill.innerHTML = `<i class="fa-solid fa-earth-asia"></i> 跨桌`;
        pill.title = "跨桌全體文字聊天";
      } else {
        pill.style.borderColor = meta.tableColor;
        pill.innerHTML = `<i class="fa-solid fa-dice-d6"></i> ${foundry.utils.escapeHTML(meta.tableName)}`;
        pill.title = `桌內專屬訊息 (${meta.tableName})`;
      }
      headerMeta.prepend(pill);
    }

    const inNotifications = Boolean(el.closest("#chat-notifications"));
    const visible = TabbedChatManager.isMessageVisibleInCurrentTab(message, {
      forNotificationToast: inNotifications
    });
    el.classList.toggle("aos-chat-hidden", !visible);
  }

  /**
   * Switch active chat tab and re-filter all rendered messages instantly.
   */
  static setTab(tab) {
    TabbedChatManager.activeTab = tab;
    if (tab === "global") {
      TabbedChatManager.unreadGlobal = 0;
      TabbedChatManager.sendChannel = "global";
    } else if (tab === "table") {
      TabbedChatManager.unreadTable = 0;
      TabbedChatManager.sendChannel = "table";
    } else if (tab === "combined") {
      TabbedChatManager.unreadGlobal = 0;
      TabbedChatManager.unreadTable = 0;
    }
    TabbedChatManager.refreshAllChatViews({ scrollBottom: true });
  }

  static toggleSendChannel() {
    if (TabbedChatManager.activeTab === "global") {
      TabbedChatManager.sendChannel = "global";
    } else {
      TabbedChatManager.sendChannel = TabbedChatManager.sendChannel === "global" ? "table" : "global";
    }
    TabbedChatManager.updateAllTabBars();
  }

  /**
   * Inject or update the Multi-Table Tab Bar inside FVTT v14 `ChatLog` (sidebar & popout).
   */
  static mountIntoChatLog(app, rootElement = app?.element) {
    const el = rootElement instanceof HTMLElement ? rootElement : rootElement?.[0];
    if (!el) return;
    // Never mount interactive controls inside the floating #chat-notifications overlay
    if (el.id === "chat-notifications" || el.closest?.("#chat-notifications")) return;

    TabbedChatManager.bindGlobalListeners();

    let bar = el.querySelector(".aos-chat-multitable-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "aos-chat-multitable-bar";

      const scrollContainer =
        el.querySelector(".chat-scroll") ||
        el.querySelector(".chat-log") ||
        el.firstElementChild;
      if (scrollContainer?.parentElement) {
        scrollContainer.parentElement.insertBefore(bar, scrollContainer);
      } else {
        el.prepend(bar);
      }
    }

    TabbedChatManager.renderBarContents(bar);
    TabbedChatManager.filterContainerMessages(el);
  }

  static renderBarContents(bar) {
    const myTable = TableManager.getCurrentUserTable();
    const allTables = TableManager.getTablesList();
    const tab = TabbedChatManager.activeTab;
    const isGM = Boolean(globalThis.game?.user?.isGM);
    const effectiveSend = tab === "global" ? "global" : TabbedChatManager.sendChannel;

    const tableOptions = allTables
      .map(
        (t) =>
          `<option value="${foundry.utils.escapeHTML(t.id)}" ${t.id === myTable.id ? "selected" : ""}>🪑 ${foundry.utils.escapeHTML(t.name.split(" (")[0])}</option>`
      )
      .join("");

    const extraAdhocOption = !allTables.some((t) => t.id === myTable.id)
      ? `<option value="${foundry.utils.escapeHTML(myTable.id)}" selected>🪑 ${foundry.utils.escapeHTML(myTable.name)}</option>`
      : "";

    bar.innerHTML = `
      <div class="aos-chat-table-row">
        <select data-aos-quick-table aria-label="切換目前所在對戰桌次" title="快速切換目前所在對戰桌次（將同步切換戰場地圖、戰報與戰局面板）">
          ${tableOptions}${extraAdhocOption}
        </select>
        <button type="button" class="aos-chat-lobby-btn" data-aos-chat-act="openLobby" title="開啟分桌對戰大廳與座位設定">
          <i class="fa-solid fa-table-cells-large"></i> 分桌大廳
        </button>
      </div>

      <div class="aos-chat-tab-strip" role="tablist" aria-label="聊天室分桌頻道分頁">
        <button type="button" role="tab" aria-selected="${tab === "table"}" tabindex="${tab === "table" ? "0" : "-1"}" class="${tab === "table" ? "active" : ""}" data-aos-chat-act="tab" data-tab="table" title="僅顯示本桌的擲骰、武器攻防卡片與技能訊息（完全屏蔽其他桌次）">
          <span>🎲 本桌戰報</span>
          ${TabbedChatManager.unreadTable > 0 ? `<span class="aos-unread-pip">${TabbedChatManager.unreadTable}</span>` : ""}
        </button>
        <button type="button" role="tab" aria-selected="${tab === "global"}" tabindex="${tab === "global" ? "0" : "-1"}" class="${tab === "global" ? "active" : ""}" data-aos-chat-act="tab" data-tab="global" title="所有桌次互通的純文字大廳聊天室（無任何骰子與技能洗版）">
          <span>💬 跨桌聊天</span>
          ${TabbedChatManager.unreadGlobal > 0 ? `<span class="aos-unread-pip">${TabbedChatManager.unreadGlobal}</span>` : ""}
        </button>
        <button type="button" role="tab" aria-selected="${tab === "combined"}" tabindex="${tab === "combined" ? "0" : "-1"}" class="${tab === "combined" ? "active" : ""}" data-aos-chat-act="tab" data-tab="combined" title="同時顯示本桌戰報＋跨桌文字聊天（仍隱藏其他桌的擲骰與技能）">
          <span>📋 綜合</span>
        </button>
        ${
          isGM
            ? `<button type="button" role="tab" aria-selected="${tab === "gm-all"}" tabindex="${tab === "gm-all" ? "0" : "-1"}" class="${tab === "gm-all" ? "active" : ""}" data-aos-chat-act="tab" data-tab="gm-all" title="GM 裁判專用：同時監看全場所有桌次的擲骰與對話">
                 <span>👁️ 全桌</span>
               </button>`
            : ""
        }
      </div>

      <div class="aos-chat-send-indicator">
        <span>文字發話：</span>
        ${
          tab === "global"
            ? `<strong class="send-pill global"><i class="fa-solid fa-earth-asia"></i> 跨桌全體聊天</strong>`
            : `<button type="button" class="send-pill ${effectiveSend === "global" ? "global" : "table"}" data-aos-chat-act="toggleSend" title="點擊切換打字發送至『本桌』或『跨桌全體』（註：擲骰與技能永遠自動鎖定於本桌！）">
                 ${
                   effectiveSend === "global"
                     ? `<i class="fa-solid fa-earth-asia"></i> 跨桌全體文字 (點此改本桌)`
                     : `<i class="fa-solid fa-chair"></i> 僅限${foundry.utils.escapeHTML(myTable.name.split(" (")[0])}文字 (點此改跨桌)`
                 }
               </button>`
        }
      </div>
    `;
  }

  static filterContainerMessages(containerEl) {
    if (!containerEl || !globalThis.game?.messages) return;
    containerEl.querySelectorAll(".chat-message[data-message-id]").forEach((li) => {
      const msg = game.messages.get(li.dataset.messageId);
      if (!msg) return;
      TabbedChatManager.decorateAndFilterMessageElement(msg, li);
    });
  }

  static updateAllTabBars() {
    globalThis.document?.querySelectorAll(".aos-chat-multitable-bar").forEach((bar) => {
      TabbedChatManager.renderBarContents(bar);
    });
  }

  static refreshAllChatViews({ scrollBottom = false } = {}) {
    if (globalThis.ui?.chat?.element) {
      TabbedChatManager.mountIntoChatLog(ui.chat, ui.chat.element);
      if (scrollBottom) ui.chat.scrollBottom?.();
    }
    if (globalThis.ui?.chat?.popout?.element) {
      TabbedChatManager.mountIntoChatLog(ui.chat.popout, ui.chat.popout.element);
      if (scrollBottom) ui.chat.popout.scrollBottom?.();
    }
    const notif = globalThis.document?.getElementById("chat-notifications");
    if (notif) {
      TabbedChatManager.filterContainerMessages(notif);
    }
  }
}
