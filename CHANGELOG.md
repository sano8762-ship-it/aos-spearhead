# Changelog

All notable changes to `aos-spearhead` (Foundry VTT v14) are documented in this file.

## [Unreleased]

## [2.1.0] - 2027-01-02
- Computer opponent, first step (`module/ai/`): a GM window (robot button in the top bar) plans deployment and movement toward objectives for one force, one unit at a time, with confirm and undo. It does not retreat, shoot, charge, fight or handle reinforcements.
- Computer opponent: every model of a unit is set up, moved and undone together. Same-named units are numbered.
- Trusted Player requests (private battlefield, private force import) now use `CONFIG.queries`, so the GM client identifies the requester from Foundry itself and re-checks their role.
- Battlefield generation only reuses objective / terrain actors from its own utility folder, so a public battlefield no longer picks up a Trusted Player's private actors.
- Terrain tokens are clickable only on their rotated L / rectangle footprint, so units beside a wall can be selected and dragged.
- Worlds where a public battlefield was already generated after a private one keep the old links; delete that public scene and the `[玩家名] 先鋒軍戰場物件` actors it used, then generate again.

## [1.9.18] - 2027-01-01
- Removed the empty **「矮靈專區 Duardin」** filter button from `templates/apps/datapack-manager.hbs` and the `duardin` journal group from `module/apps/rules-journal.mjs` (all Duardin Spearhead forces are grouped under **Order 秩序**).

## [1.9.17] - 2027-01-01
- **Removed giant outer `3"` objective halo** (`module/canvas/auras.mjs`, `module/apps/battlefield-generator.mjs`):
  - Previously, reused `objective` actors kept `system.contestRangeInches = 3`, causing Foundry to draw a huge `12"` diameter halo around the `6"` objective disc.
  - `auras.mjs` now renders **only the exact `6"` printed Spearhead objective circle** (`rx, ry`), and `generateScene` updates reused `objective` and `terrain` actors to the latest `baseMm: 152.4, contestRangeInches: 0` and terrain dimensions.
- **Replaced `assets/terrain/terrain-large.webp` with an elongated top-down L-wall (`1145×346 RGBA`, aspect `3.31`)** so it fills the `6.1" × 1.6"` footprint edge-to-edge without square letterboxing.

## [1.9.16] - 2027-01-01
- **Strict Spearhead-Only Rules Cleanup**:
  - Replaced leftover `全力防禦 +1 Save` checkbox label in `module/dice/attack-flow.mjs` with `豁免 +1（技能／特質／環境增益）`.
  - Removed remaining `全力防禦` and `大桌 40mm + 3"` references from `module/apps/rules-journal.mjs`.
  - Updated `system.json` description and `README.md` to reference Spearhead **`6"` printed objective circles (`3"` radius)** instead of `40mm + 3"`.

## [1.9.15] - 2027-01-01
- **Physical Spearhead Objective Layouts & 6" Printed Circles** (`module/apps/battlefield-generator.mjs`, `module/data/actor-models.mjs`, `module/canvas/auras.mjs`):
  - Replaced rectangular grid objectives with realm-aware `getObjectivesLayoutForRealm(realm)`:
    - **Aqshy (Red)**: center `(15.0", 11.2")` + corners `(3.5", 3.5")`, `(25.25", 3.5")`, `(4.75", 18.9")`, `(26.5", 18.9")`.
    - **Ghyran (Green)**: center `(15.0", 11.2")` + `(7.5", 3.5")`, `(22.5", 18.9")`, and short-edge midline `(0.8", 11.2")`, `(29.2", 11.2")`.
  - Changed objective defaults from full-scale `40mm + 3"` (`7.57"` diameter) to exact Spearhead printed **`6.0"` diameter (`3.0"` radius)** circles (`baseMm: 152.4, contestRangeInches: 0`). Fixed `auras.mjs` `|| 3` fallback to `?? 0` so `contestRangeInches = 0` renders accurately.
- **Physical Terrain Proportions & City of Ash Exception**:
  - Updated default terrain tokens from `4.0" × 4.0"` square to physical **Skaventide / Fire & Jade** proportions: Large L-wall **`6.1" × 1.6"`**, Small wall **`3.1" × 1.25"`**.
  - Disabled `obscuring` on `city_of_ash` battlepack terrain (`Cover + Unstable` only, per official City of Ash rules).
- **December 2026 `Obscuring` Errata & Full Rules Audit** (`templates/actor/actor-sheet.hbs`, `module/utils/keyword-tooltips.mjs`, `module/apps/rules-journal.mjs`):
  - Unified `Obscuring` wording across terrain sheet, keyword tooltip, and Rules Journal to the official December 2026 update: non-`FLY` units behind or wholly on this terrain cannot be targeted by shooting attacks from enemies outside their combat range (`3"`).
  - Updated `Cover` wording to `charged this turn` (`本回合有衝鋒`).
  - Removed leftover full-scale `40mm + 3"` objective wording and `全力攻擊` reference from Rules Journal & Objective sheet.
  - Audited all 48 forces / 191 units in `aos-spearhead-pack` (`0` structural issues, `0` full-scale `All-out Attack/Defence`, `Unbind/Miscast`, `Covering Fire`, `Power Through`, or points-cost leftovers).

## [1.9.14] - 2027-01-01
- Fixed dark-on-dark label and hint contrast inside FVTT v14 `DialogV2` modals (`styles/aos-spearhead.css`): labels render warm ivory (`#f3e8d2`), hints render `#d8cbb2`, and `<strong>` highlights render `#f6d57a`.
- Added **dice-rolled battlefield selection** (`module/apps/battlefield-generator.mjs`, `module/apps/battle-tracker.mjs`):
  - `BattlefieldGenerator.promptCreateScene` now defaults `packRealm` and `deployment` to `🎲 擲骰隨機決定` (with manual override still available), adds a `🎲 全部擲骰隨機建立` button, triggers `show3DDice()` when rolling, and posts the rolled result to that table's chat.
  - Round 1 Roll-Off setup dialog (`finalizePriorityRollOff`) now also offers `🎲 擲骰隨機決定` for `realm`, `boardId`, and `deployment`, plus a `🎲 擲骰決定場地與部署` button.

## [1.9.13] - 2027-01-01
- Replaced large terrain texture (`assets/terrain/terrain-large.webp`) with an original transparent RGBA **top-down L-shaped stone ruin wall** (`579×567`) matching physical Spearhead terrain silhouettes.
- Shrunk default terrain closer to physical scale and placed inside official legal terrain coordinates (`>3"` from long edges and enemy territory, clear of `40mm` objective markers): Large L-wall `4.0" × 4.0"` at `(3.4", 5.4")` / `(26.6", 17.0")`, Small wall `3.2" × 1.5"` at `(26.6", 5.6")` / `(3.4", 16.8")`.
- Softened outer `3"` objective contest aura ring (`strokeWidth: 1.5, strokeAlpha: 0.38, fillAlpha: 0.04`) and terrain bounding box outline (`strokeAlpha: 0.35, fillAlpha: 0.05`) in `module/canvas/auras.mjs` so L-wall silhouette and legal terrain placement read clearly.

## [1.9.12] - 2027-01-01
- Added **`removeScene`** option (**checked by default** in the GM Reset Table dialog) to `TableManager.resetEntireTable`: resetting a table now unbinds and deletes its linked battlefield Scene cleanly so you can generate a fresh board for the next match.

## [1.9.11] - 2027-01-01
- Applied user rule rulings (#1–#10):
  - **#2 Manual Crit choice**: When a weapon has 2+ Crit abilities (`Crit (Mortals)` / `Auto-wound` / `2 Hits`), the attack dialog now shows a `critChoice` dropdown so the attacker chooses which 1 effect applies.
  - **#3 Strict `Anti-Charge (+1 Rend)` wording**: Clarified in tooltip that it only triggers when the *target* charged this turn (countering a charging unit).
  - **#4 Removed full-scale `全力攻擊` wording**: Changed attack dialog Hit +1 checkbox label to `命中 +1 增益（技能／特質）`.
  - **#5 Removed `MUSICIAN` and `STANDARD BEARER` tooltips** from `KEYWORD_GLOSSARY`.
  - **#7 Unified `Obscuring` terrain wording**: Updated Terrain sheet checkbox description to match AoS 4.0 Core Rules (`1"` within, non-`MONSTER`/`WAR MACHINE`/`FLY`, visible only within `3"`, halved ranged range rounding down).
  - **#10 Re-roll ties on ALL rounds**: Updated `applyRollOffResult`, `runPriorityRollOff` (auto mode), and `runStartOfRoundSequence` to re-roll ties on Round 2+ as well as Round 1.

## [1.9.10] - 2027-01-01
- Clarified Round 1 Roll-Off setup dialog so the **higher-rolling winner explicitly chooses** whether they want to be **Attacker (進攻方)** or **Defender (防守方)** and who takes **First / Second Turn (先後手)**, displaying actual seated player names and computing `swapSides` automatically.

## [1.9.9] - 2027-01-01
- **Neutral Lobby Seating before Roll-Off**: Entering a table no longer forces players to pick Attacker/Defender upfront. Seats now display as neutral `玩家 A` / `玩家 B` (`入座就位`) until both players are seated, then reveal a prominent **`擲骰決定攻守與選場地`** button that triggers the interactive player Priority Roll-Off card (`Polyhedron - 3D Dice` compatible).
- Once the Round 1 Roll-Off setup dialog is confirmed, `rolesDecided` is set to `true` and seats display `進攻方` / `防守方` (with a `重新擲骰決攻守` button if needed). Resetting a table's seats or battle state resets `rolesDecided` back to `false`.

## [1.9.8] - 2027-01-01
- Unified form aesthetics across all sheets (`actor-sheet`, `item-sheet`, `battle-tracker`, `table-manager`, `datapack-manager`):
  - Enforced crisp light-parchment `input`/`select`/`textarea` styling with gold focus rings and muted `readonly`/`disabled` states (preventing FVTT v14 dark-theme contrast bleed).
  - Framed `item-sheet` body inside a subtle parchment card with consistent heading dividers and styled `<hr>`.
  - Upgraded `.aos-checkbox-grid label` into clickable, hoverable mini-cards with top-aligned checkboxes for multi-line weapon/terrain traits.
  - Standardized `.aos-sm-btn`, `.aos-primary-btn`, and `.aos-add-btn` alignment, minimum height, hover brightness, and disabled feedback.

## [1.9.7] - 2027-01-01
- Added `module/utils/integrations.mjs` for optional runtime support of **Polyhedron - 3D Dice** (`polyhedron-3d-dice`, via `Polyhedron.showRoll` with Dice So Nice `game.dice3d.showForRoll` fallback) and **Progress Tracker** (`progress-tracker`).
- Wired `show3DDice()` into the interactive Priority Roll-Off chat card so 3D physics dice roll across all clients when players click `擲 1D6` without creating duplicate chat messages.
- Documented optional module setup in `README.md` and `HANDOFF.md`.

## [1.9.6] - 2027-01-01
- **Interactive player Priority Roll-Off prompt**: Clicking `先攻` / `先攻擲骰` now posts an interactive Roll-Off prompt card to the table's chat so **Attacker and Defender each click their own `擲 1D6` button** (evaluating Dice So Nice / dice on the player's client and syncing to the active GM via `rollOffSubmit` socket).
- Round 1 ties automatically clear and prompt both players to re-roll; once resolved, the Round 1 setup dialog (or Round 2+ first-turn choice) opens automatically.
- Includes a subtle `系統代雙方擲骰` fallback button for solo testing.
- Updated remaining `6" 緩衝帶` labels inside the Round 1 setup dialog & summary card to `距中線單邊 6"（總寬 12"）緩衝帶`.

## [1.9.5] - 2027-01-01
- Fixed BattleTracker 7-phase button (`.phase-step`) overflow where FVTT v14's default fixed `<button>` height pushed icons above the border; added `height: auto !important; min-height: 46px; justify-content: center; line-height: 1.2;` and clean icon/label spacing.

## [1.9.4] - 2027-01-01
- **Fixed deployment overlay misalignment**: Anchored `DeploymentOverlay` to `canvas.dimensions.sceneRect` (`x, y, width, height`) instead of `(0, 0)` so deployment boxes align 1:1 with the battlemat regardless of scene padding.
- **Fixed Spearhead neutral buffer width**: Updated `computeDeploymentZones` default `bufferIn` from `6"` (`3"` per side) to **`12"` (`6"` per side of the center line)** matching the official Spearhead rule (*wholly within friendly territory and more than 6" from enemy territory*). Label updated to `中立緩衝帶（距中線單邊 6"／總寬 12" 不可部署）`.
- Set `padding: 0` on newly generated Spearhead scenes in `BattlefieldGenerator` so objectives, terrain, battlemat, and overlay all share the exact `(0, 0)` origin.

## [1.9.3] - 2027-01-01
- Clicking a unit/objective/terrain portrait now opens a large image preview (`ImagePopout` with `DialogV2` lightbox fallback, shareable with players) instead of immediately opening the file picker.
- Added a dedicated camera icon button on editable portraits to change images, plus a zoom badge and hover glow.
- Polished the unit sheet (`860×820` default size), widened stat wheel (`214px`, `68×68` portrait), added a live color-coded HP progress bar (`healthy` / `wounded` / `critical`), zebra/hover rows on weapon tables, and blue keyword highlighting on Tab 2 Spearhead Loadout cards.

## [1.9.2] - 2027-01-01
- Aligned `Obscuring`, `Cover`, and `Unstable` terrain keyword hover tooltips in `module/utils/keyword-tooltips.mjs` with AoS 4.0 core rules (`Obscuring` 1" / excluded keywords / halved ranged range rounding down; `Cover` charge & `FLY` exceptions; `Unstable` >1" height restriction).

## [1.9.1] - 2027-01-01
- Unified Traditional Chinese Spearhead glossary aliases in `module/utils/keyword-tooltips.mjs` (`破甲 ↔ 穿甲`, `保護／保護骰 ↔ 豁免`, `占點值 ↔ 控制值`, `勇士 ↔ 隊長`) and added Spearhead-specific notes on Spell/Prayer tooltips.

## [1.9.0] - 2026-12-31
- Added `module/utils/keyword-tooltips.mjs` to highlight rule keywords in blue (`.aos-kw-ref`) with a viewport-clamped `position: fixed` floating hover tooltip (`#aos-kw-floating-tooltip`) across unit sheets, BattleTracker, chat cards, and Rules Journals.

## [1.8.1] - 2026-12-31
- Fixed unclickable `TabbedChatManager` bar buttons and dropdown by using capture-phase `document` delegation, skipping `#chat-notifications`, removing duplicate local listeners, and enforcing `pointer-events: auto !important; z-index: 50;`.

## [1.8.0] - 2026-12-31
- Added `module/canvas/squad-drop.mjs` (`SquadDropManager`) intercepting `dropCanvasData` for multi-model units (`models.max > 1`) with count slider/presets (`1`, half, alive, full), 3 formations (`twoRows`, `line`, `cluster` with `0.15"` gap), auto-numbering, and auto-selection.

## [1.7.0] - 2026-12-31
- Added immediate 1D6 vs 1D6 pre-battle roll-off (`BattleTrackerApp.runPriorityRollOff`).
- Added Defender battlefield realm/board/deployment selection with `switchSceneBoard` socket sync for non-GM Defenders.
- Added full Traditional Chinese keyword localization (`KEYWORD_ZH_MAP`, `formatKeywordZh`, `kwZh` Handlebars helper).

## [1.6.2] - 2026-12-31
- Enlarged `BattleTrackerApp` to `880×840` and fixed flex-shrink clipping on `.aos-tracker-scroll`, Twist, and Tactic cards.
- Enhanced `DeploymentOverlay` visibility with `6" 中立緩衝帶（不可部署）` label and FVTT v14 container fallback.
- Added HUD `部署區` toggle button.

## [1.6.1] - 2026-12-31
- Fixed blank battlemat floor on FVTT v14 by syncing embedded `Level` documents (`scene.levels`) via `BattlefieldGenerator.applySceneBackground()` and `getSceneBackgroundSrc()`.
- Added deployment layout choice (`對邊` / `斜邊`) on Round 1 roll-off and introduced `module/canvas/deployment-overlay.mjs`.

## [1.6.0] - 2026-12-31
- Added custom table naming (`TableManager.renameTable`) and GM full-table reset (`TableManager.resetEntireTable`).

## [1.5.0] - 2026-12-31
- Added 4 original `30"×22.4"` WebP battlemat boards with live HUD switcher and legacy SVG auto-upgrade.

## [1.4.0] - 2026-12-31
- Added persistent canvas Round / 7-Phase HUD bar and one-click Start-of-Round priority roll and Twist/Tactic draw automation.

## [1.3.3] - 2026-12-31
- Fixed `TokenMoveLimiter` locking tokens at max Move; anchored single-leg drags at origin so tokens can always be pulled back freely.

## [1.3.2] - 2026-12-31
- Fixed `DataPackManager` flex text clipping and added original top-down WebP terrain/objective textures with FVTT v14 `texture.src` auto-upgrade.

## [1.3.1] - 2026-12-31
- Synced `prototypeToken` texture in `DataPackManager` with graceful fallback when external pack assets are absent.

## [1.3.0] - 2026-12-31
- Added `TokenMoveLimiter` single-drag Move cap and PIXI Limit Ghost silhouette.

## [1.2.0] - 2026-12-31
- Added multi-table isolation (`TableManager`) and tabbed chat (`TabbedChatManager`) with per-table roll/skill isolation and cross-table text chat.

## [1.1.0] - 2026-12-31
- Added FVTT Rules Journals, double-turn draw lock, melee activation queue, and pre-battle loadout updates.

## [1.0.0] - 2026-12-31
- Initial release of `aos-spearhead` skirmish wargame system for Foundry VTT v14.
