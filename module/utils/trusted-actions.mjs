/**
 * Actions a Trusted Player asks the active GM to perform (private battlefield, private force import).
 *
 * These go through `CONFIG.queries`: the querying user is supplied by Foundry core as `{ user }`,
 * so the GM client never relies on an id written into the request data.
 */
import { SYSTEM_ID } from "../constants.mjs";
import { BattlefieldGenerator } from "../apps/battlefield-generator.mjs";
import { DataPackManager } from "../apps/datapack-manager.mjs";

const QUERY_TIMEOUT_MS = 5 * 60 * 1000;

function assertAllowed(user) {
  if (!game.user.isGM) throw new Error("此操作僅能由 GM 端執行。");
  if (!user?.isGM && !user?.isTrusted) {
    throw new Error("僅限 GM 或受信玩家（Trusted Player）可執行此操作。");
  }
}

const text = (value, fallback) =>
  typeof value === "string" && value ? value.slice(0, 100) : fallback;

export function registerTrustedQueries() {
  CONFIG.queries[`${SYSTEM_ID}.trustedCreateBattlefield`] = async ({ options = {} } = {}, { user } = {}) => {
    assertAllowed(user);
    const scene = await BattlefieldGenerator.generateScene({
      tableId: text(options.tableId, "table-1"),
      sceneName: text(options.sceneName, "先鋒軍戰場 Spearhead"),
      battlepackId: text(options.battlepackId, null),
      realm: text(options.realm, "aqshy"),
      boardId: text(options.boardId, "auto"),
      deployment: options.deployment === "diagonal" ? "diagonal" : "horizontal",
      spawnTerrain: Boolean(options.spawnTerrain),
      ownerUserId: user.id,
      privateToOwner: !user.isGM
    });
    return { sceneId: scene.id, name: scene.name };
  };

  CONFIG.queries[`${SYSTEM_ID}.trustedImportForces`] = async (
    { forceKeys = [], options = {} } = {},
    { user } = {}
  ) => {
    assertAllowed(user);
    const keys = (Array.isArray(forceKeys) ? forceKeys : []).filter((k) =>
      DataPackManager.registeredForces.has(k)
    );
    return DataPackManager.importForces(keys, {
      overrideSide: ["attacker", "defender"].includes(options.overrideSide) ? options.overrideSide : "default",
      tablePrefix: text(options.tablePrefix, ""),
      ownerUserId: user.id,
      privateToOwner: !user.isGM
    });
  };
}

/**
 * Send one of the actions above to the active GM.
 * Resolves with the GM's result, or `null` after showing the reason it failed.
 */
export async function requestTrustedAction(action, data) {
  const gm = game.users.activeGM;
  if (!gm) {
    ui.notifications.warn("目前沒有 GM 在線上，無法送出請求。");
    return null;
  }
  try {
    return await gm.query(`${SYSTEM_ID}.${action}`, data, { timeout: QUERY_TIMEOUT_MS });
  } catch (err) {
    ui.notifications.error(`操作失敗：${err.message}`);
    return null;
  }
}
