# Model Handoff Guide — `aos-spearhead`

This document records architecture, invariants, and release conventions so another AI model or developer can resume work cleanly.

## 1. Repository Role & Strict Separation
- **Public repo**: `sano8762-ship-it/aos-spearhead` (MIT, Foundry VTT v14 system).
- **Hard constraint**: Keep this repo **100% free of third-party trademarks, official unit stats, lore, and copyrighted art**.
- All private force data, card decks, battlepacks, errata docs, and WebP miniature cutouts live exclusively in the private companion module `aos-spearhead-pack`.
- **Mode scope**: **Spearhead mode only** (4 rounds, no Command Points, `6"` neutral deployment buffer, Twist & Battle Tactic/Command cards). Do **not** merge full-scale 2000pt rules (CP, `9"` deployment, Unbind/Banish/Rally/All-out Attack/Defence).

## 2. Key Architecture & Modules
- `system.json`: Foundry VTT v14 manifest (`manifest` points to `raw.githubusercontent.com/.../main/system.json`; `download` points to `.../archive/refs/tags/vX.Y.Z.zip`).
- `module/canvas/deployment-overlay.mjs`: Draws deployment zones and the `6"` neutral buffer strip (`對邊` / `斜邊`).
- `module/canvas/squad-drop.mjs` (`SquadDropManager`): Intercepts `dropCanvasData` for multi-model units (`models.max > 1`) with count presets and 3 formations (`twoRows`, `line`, `cluster`).
- `module/chat/chat-tabs.mjs` (`TabbedChatManager`): Per-table roll/skill isolation + cross-table chat tabs. Uses **capture-phase `document` delegation** and skips `#chat-notifications`.
- `module/utils/keyword-tooltips.mjs`: Highlights rule keywords in blue (`.aos-kw-ref`) with viewport-clamped `position: fixed` floating tooltips (`#aos-kw-floating-tooltip`). Includes Traditional Chinese glossary aliases and AoS 4.0 / Spearhead terrain wording (`Obscuring`, `Cover`, `Unstable`).
- `BattlefieldGenerator`: Syncs **both** top-level `background.src` and embedded FVTT v14 `Level` documents (`scene.levels`) so battlemat floors never render blank.
- `TableManager`: Multi-table creation, custom naming (`renameTable`), and GM full-table reset (`resetEntireTable`).
- `TokenMoveLimiter`: Single-drag Move cap anchored at drag origin with PIXI Limit Ghost silhouette (tokens clamped at max Move can always be dragged back toward origin).

## 3. FVTT v14 Gotchas
1. **Scene background images live on `scene.levels`**, not only top-level `background.src`. Always update both.
2. **Chat tab bar clicks**: Keep capture-phase delegation on `document`, ignore `#chat-notifications`, and keep `pointer-events: auto !important; z-index: 50;` in `styles/aos-spearhead.css`.
3. **Flex clipping**: Keep `.aos-tracker-scroll` and card containers able to shrink/scroll properly inside `BattleTrackerApp` (`880×840`).

## 4. Release Checklist
1. Bump `version` and `download` URL in `system.json`.
2. Verify modified `.mjs` files with `node --check`.
3. Update `CHANGELOG.md` and `README.md` if user-facing behavior changed.
4. Commit, tag `vX.Y.Z`, and push `origin main --tags`.
5. Create GitHub Release (`gh release create vX.Y.Z ...`) without attaching local binaries.
6. Confirm HTTP `200` on `manifest` URL and tag archive `download` URL.
