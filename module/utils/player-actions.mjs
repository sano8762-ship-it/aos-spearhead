/**
 * Writes a non-GM player asks the active GM to make (seats, battle state, chat cards, board, roll-off).
 *
 * These go through `CONFIG.queries`: Foundry core supplies the asking user as `{ user }`,
 * so the GM client never relies on an id written into the request data.
 *
 * Seat rule: a spectator of a table, or anyone else when both of its seats are taken, cannot change it.
 */
import { SYSTEM_ID } from "../constants.mjs";
import { TableManager } from "../apps/table-manager.mjs";
import { BattleTrackerApp } from "../apps/battle-tracker.mjs";
import { BattlefieldGenerator, BATTLEMAT_BOARDS } from "../apps/battlefield-generator.mjs";

const QUERY_TIMEOUT_MS = 60 * 1000;

const deny = (reason = "你沒有權限變更這張對戰桌。") => {
  throw new Error(reason);
};

function assertPlayer(user) {
  if (!game.user.isGM) deny("此操作僅能由 GM 端執行。");
  if (!user) deny("無法確認請求者身分。");
}

const isSeated = (table, userId) =>
  table?.attackerUserId === userId || table?.defenderUserId === userId;

function canActOnTable(user, tableId) {
  if (user.isGM) return true;
  const id = String(tableId || "");
  if (id.startsWith("scene:")) return Boolean(game.scenes.get(id.slice(6))?.testUserPermission(user, "OBSERVER"));
  const tables = TableManager.getConfig().tables;
  if (!Object.hasOwn(tables, id)) return false;
  const table = tables[id];
  if (isSeated(table, user.id)) return true;
  if (table.spectatorIds?.includes(user.id)) return false;
  return !(table.attackerUserId && table.defenderUserId);
}

/** A player may leave, fill an empty seat, or swap sides / confirm roles at their own table. */
function assertSeatChangesOnly(user, current, next) {
  const ids = Object.keys(current.tables);
  if (!next?.tables || Object.keys(next.tables).length !== ids.length) deny("僅限 GM 可新增或刪除桌次。");
  for (const id of ids) {
    const a = current.tables[id];
    const b = next.tables[id];
    if (!b) deny("僅限 GM 可新增或刪除桌次。");
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (["attackerUserId", "defenderUserId", "spectatorIds", "rolesDecided"].includes(key)) continue;
      if (!foundry.utils.objectsEqual({ v: a[key] }, { v: b[key] })) deny("僅限 GM 可修改桌次設定。");
    }

    const seated = isSeated(a, user.id);
    const swapped =
      seated && b.attackerUserId === a.defenderUserId && b.defenderUserId === a.attackerUserId;
    if (!swapped) {
      for (const seat of ["attackerUserId", "defenderUserId"]) {
        const from = a[seat] || "";
        const to = b[seat] || "";
        if (from === to) continue;
        const leaving = from === user.id && to === "";
        // An empty seat may be filled with yourself, or with an opponent at a table you sit at
        const joining = from === "" && (to === user.id || isSeated(b, user.id));
        if (!leaving && !joining) deny("不能變更其他玩家的座位。");
      }
    }

    const others = (list) => (list || []).filter((u) => u !== user.id).sort().join();
    if (others(a.spectatorIds) !== others(b.spectatorIds)) deny("不能變更其他玩家的觀戰身分。");
    if (a.rolesDecided !== b.rolesDecided && !seated) deny();
  }
}

const handlers = {
  async updateTablesConfig({ config } = {}, user) {
    if (!user.isGM) assertSeatChangesOnly(user, TableManager.getConfig(), config);
    await game.settings.set(SYSTEM_ID, "tablesConfig", config);
  },

  async updateBattleState({ tableId, state } = {}, user) {
    if (!state?.sides || !canActOnTable(user, tableId)) deny();
    const wasLocked = Boolean(BattleTrackerApp.getState(tableId).terrainLocked);
    await BattleTrackerApp.updateState((s) => {
      for (const key of Object.keys(s)) delete s[key];
      Object.assign(s, state);
    }, tableId);
    // A player's battle reset clears the lock but cannot unlock the tokens themselves.
    if (wasLocked && !state.terrainLocked) await BattleTrackerApp.unlockTerrainTokens(tableId);
  },

  async lockTerrain({ tableId } = {}, user) {
    if (!canActOnTable(user, tableId)) deny();
    await BattleTrackerApp.lockTerrain(tableId, { requesterName: user.name });
  },

  async markChatCardResolved({ messageId } = {}, user) {
    const message = game.messages.get(messageId);
    if (!message) return;
    const visible = !message.whisper.length || message.whisper.includes(user.id) || message.author?.id === user.id;
    if (!visible) deny("你看不到這張聊天卡片。");
    if (!message.flags?.[SYSTEM_ID]?.resolved) await message.update({ [`flags.${SYSTEM_ID}.resolved`]: true });
  },

  async switchSceneBoard({ boardId, sceneId } = {}, user) {
    const scene = game.scenes.get(sceneId);
    if (!scene?.testUserPermission(user, "OBSERVER")) deny("你看不到這張戰場。");
    if (!BATTLEMAT_BOARDS.some((b) => b.id === boardId)) deny("沒有這個場地底板。");
    const tableId = TableManager.getBoundTableIdForScene(sceneId) || `scene:${sceneId}`;
    if (!canActOnTable(user, tableId)) deny();
    await BattlefieldGenerator.switchCurrentSceneBoard(boardId, { scene });
  },

  async rollOffSubmit({ messageId, side, value, both } = {}, user) {
    const message = game.messages.get(messageId);
    const rollOff = message?.flags?.[SYSTEM_ID]?.rollOff;
    if (!rollOff) deny("找不到這次擲骰。");
    const tableId = rollOff.tableId;
    if (!canActOnTable(user, tableId)) deny();
    const die = (v) => (Number.isInteger(v) && v >= 1 && v <= 6 ? v : deny("骰值不合法。"));
    const payload = { rollerName: user.name, rollerUserId: user.id, isGM: user.isGM };
    if (both) {
      payload.both = {
        attacker: die(both.attacker),
        defender: die(both.defender),
        rollerName: user.name,
        rollerUserId: user.id
      };
    } else {
      if (side !== "attacker" && side !== "defender") deny("座位不合法。");
      const seatUserId = TableManager.getTable(tableId)?.[`${side}UserId`];
      if (!user.isGM && seatUserId && seatUserId !== user.id) deny("這不是你的座位。");
      payload.side = side;
      payload.value = die(value);
    }
    await BattleTrackerApp.applyRollOffResult(message, payload);
  }
};

export function registerPlayerQueries() {
  for (const [name, handler] of Object.entries(handlers)) {
    CONFIG.queries[`${SYSTEM_ID}.${name}`] = async (data, { user } = {}) => {
      assertPlayer(user);
      await handler(data, user);
      return true;
    };
  }
}

/** Ask the active GM to make a write. Resolves `false` after showing why it failed. */
export async function requestGM(name, data) {
  const gm = game.users.activeGM;
  if (!gm) {
    ui.notifications.warn("目前沒有 GM 在線上，無法送出請求。");
    return false;
  }
  try {
    await gm.query(`${SYSTEM_ID}.${name}`, data, { timeout: QUERY_TIMEOUT_MS });
    return true;
  } catch (err) {
    ui.notifications.error(`操作失敗：${err.message}`);
    return false;
  }
}
