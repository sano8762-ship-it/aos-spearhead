/**
 * Optional runtime integrations for third-party Foundry VTT v14 modules.
 * All modules are completely optional — aos-spearhead works cleanly with or without them.
 *
 * Supported optional modules:
 * - Polyhedron - 3D Dice (`polyhedron-3d-dice`): https://wiki.theripper93.com/premium/polyhedron-3d-dice
 * - Progress Tracker (`progress-tracker`): https://wiki.theripper93.com/premium/progress-tracker
 * - Dice So Nice (`dice-so-nice`, fallback via `game.dice3d`)
 */

export function isPolyhedronActive() {
  return Boolean(globalThis.game?.modules?.get?.("polyhedron-3d-dice")?.active);
}

export function isProgressTrackerActive() {
  return Boolean(globalThis.game?.modules?.get?.("progress-tracker")?.active);
}

export function getIntegrationsStatus() {
  return {
    polyhedron3dDice: isPolyhedronActive(),
    progressTracker: isProgressTrackerActive(),
    diceSoNice: Boolean(globalThis.game?.modules?.get?.("dice-so-nice")?.active)
  };
}

/**
 * Trigger a 3D physics roll animation on all clients without posting an extra ChatMessage.
 * Prefers Polyhedron - 3D Dice API (`Polyhedron.showRoll`), then falls back to `game.dice3d.showForRoll`.
 * @param {Roll} roll Evaluated Foundry Roll instance
 */
export async function show3DDice(roll) {
  if (!roll) return;
  try {
    const mod = globalThis.game?.modules?.get?.("polyhedron-3d-dice");
    const polyApi = mod?.active ? (mod.API ?? globalThis.Polyhedron) : null;
    if (typeof polyApi?.showRoll === "function") {
      await polyApi.showRoll(roll);
      return;
    }
    if (typeof globalThis.game?.dice3d?.showForRoll === "function") {
      await globalThis.game.dice3d.showForRoll(roll, globalThis.game.user, true);
    }
  } catch (err) {
    console.warn("[aos-spearhead] 3D dice animation skipped:", err);
  }
}

/**
 * Post a one-line GM readiness summary to console when optional modules are detected.
 */
export function logIntegrationsStatus() {
  const status = getIntegrationsStatus();
  const enabled = [];
  if (status.polyhedron3dDice) enabled.push("Polyhedron - 3D Dice");
  if (status.progressTracker) enabled.push("Progress Tracker");
  if (status.diceSoNice) enabled.push("Dice So Nice");
  if (enabled.length) {
    console.log(`[aos-spearhead] Detected optional module integrations: ${enabled.join(", ")}`);
  }
}
