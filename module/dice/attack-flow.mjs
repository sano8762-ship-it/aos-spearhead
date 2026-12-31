import { SYSTEM_ID } from "../constants.mjs";
import { measureEdgeToEdgeInches } from "../canvas/measurement.mjs";

const { DialogV2 } = foundry.applications.api;

/**
 * Helper to resolve an Actor or Token Actor from a UUID string.
 */
async function resolveActorFromUuid(uuid) {
  if (!uuid) return null;
  const doc = await foundry.utils.fromUuid(uuid);
  if (!doc) return null;
  if (doc.documentName === "Token") return doc.actor;
  if (doc.documentName === "Actor") return doc;
  return null;
}

/**
 * Render die pips HTML with color highlights for Crits (6), Successes, and Fails.
 */
function formatDicePips(results, targetValue, { highlightSixAsCrit = false } = {}) {
  return results
    .map((r) => {
      let cls = "fail";
      if (r === 6 && highlightSixAsCrit) cls = "crit";
      else if (r === 6 || (r !== 1 && r >= targetValue)) cls = "hit";
      return `<span class="die-pip ${cls}">${r}</span>`;
    })
    .join("");
}

/**
 * Evaluate a Damage expression (e.g. "2", "d3", "d6+1") N times and return total + roll breakdown.
 */
async function evaluateRepeatedDamage(damageExpr, count, bonusPerHit = 0) {
  if (count <= 0) return { total: 0, rolls: [], detail: "0" };
  const clean = String(damageExpr || "1").trim().toLowerCase();
  const numericFixed = Number(clean);

  if (Number.isFinite(numericFixed)) {
    const perHit = Math.max(1, numericFixed + bonusPerHit);
    return {
      total: perHit * count,
      rolls: [],
      detail: `${count} × ${perHit} = ${perHit * count}`
    };
  }

  // Dice formula per hit, e.g.count * (d3 + bonus)
  const terms = Array.from({ length: count }, () =>
    bonusPerHit !== 0 ? `(${clean} + ${bonusPerHit})` : `(${clean})`
  ).join(" + ");
  const roll = await new foundry.dice.Roll(terms).evaluate();
  return {
    total: Math.max(0, roll.total),
    rolls: [roll],
    detail: `${count} × (${clean}${bonusPerHit ? `+${bonusPerHit}` : ""}) = ${roll.total}`
  };
}

/**
 * Full AoS 4th Edition Spearhead Attack Sequence & Interactive Save/Ward/Damage Resolver.
 */
export class AttackFlow {
  /**
   * Open the Attack Configuration Dialog and execute Hit & Wound rolls.
   */
  static async promptAndRoll(attackerActor, weaponItem, options = {}) {
    const wSys = weaponItem.system;
    const aSys = attackerActor.system;

    // Warn on Run / Retreat restrictions
    if (wSys.weaponType === "ranged" && (aSys.turnState?.ran || aSys.turnState?.retreated)) {
      ui.notifications.warn(`提醒：【${attackerActor.name}】本回合已奔跑或撤退，通常不可進行射擊！`);
    }

    // Detect Target Token if selected by user ("T" key)
    const targetToken = game.user?.targets?.first() ?? null;
    const targetActor = targetToken?.actor ?? null;
    const attackerToken =
      attackerActor.token?.object ??
      canvas?.tokens?.controlled?.find((t) => t.actor?.id === attackerActor.id) ??
      canvas?.tokens?.placeables?.find((t) => t.actor?.id === attackerActor.id) ??
      null;

    let distanceInfo = "";
    if (attackerToken && targetToken) {
      const dist = measureEdgeToEdgeInches(attackerToken, targetToken);
      const inRange = dist <= wSys.range + 0.05;
      distanceInfo = `
        <div class="aos-range-banner ${inRange ? "ok" : "out"}">
          <i class="fa-solid fa-ruler-horizontal"></i>
          底盤邊緣距離：<strong>${dist.toFixed(2)}"</strong> ／ 武器射程 <strong>${wSys.range}"</strong>
          （${inRange ? "射程內 In Range" : "超出射程 Out of Range!"}）
        </div>
      `;
    }

    // Default model count = min(weapon equipped models, living models in unit)
    const aliveModels = Math.max(1, aSys.models?.value ?? 1);
    const defaultModels = Math.min(aliveModels, Math.max(1, wSys.equippedModels ?? 1));
    const defaultChampion = Boolean(wSys.hasChampionBonus && !wSys.abilities.companion);
    const defaultCharged = Boolean(aSys.turnState?.charged);

    // Auto-detect Anti-X (+1 Rend) against target keywords or CHARGE state
    const antiKw = (wSys.abilities.antiKeyword || "").trim().toUpperCase();
    let defaultAntiTriggered = false;
    if (antiKw && targetActor?.type === "unit") {
      if (antiKw === "CHARGE") {
        defaultAntiTriggered = Boolean(targetActor.system.turnState?.charged);
      } else {
        defaultAntiTriggered = (targetActor.system.keywords || []).some(
          (k) => k.toUpperCase() === antiKw
        );
      }
    }

    const targetFlyOrCharged =
      targetActor?.type === "unit" &&
      (targetActor.system.hasKeywordFly || targetActor.system.turnState?.charged);

    const dialogContent = `
      <div class="aos-attack-dialog">
        <div class="aos-weapon-banner">
          <div>
            <strong>${weaponItem.name}</strong>
            <span class="sub">(${wSys.weaponType === "ranged" ? "遠程射擊 Ranged" : "近戰攻擊 Melee"} · ${wSys.range}")</span>
          </div>
          <div class="stats-line">
            攻擊 <b>${wSys.attacks}</b> ｜ 命中 <b>${wSys.hit}+</b> ｜ 造傷 <b>${wSys.wound}+</b> ｜ 穿甲 <b>${wSys.rendDisplay}</b> ｜ 傷害 <b>${wSys.damage}</b>
          </div>
          ${wSys.abilityTags.length ? `<div class="w-tags">${wSys.abilityTags.map((t) => `<span class="w-tag">${t}</span>`).join("")}</div>` : ""}
        </div>

        ${
          targetActor
            ? `<div class="aos-target-banner">
                 <span><i class="fa-solid fa-crosshairs"></i> 目標：<strong>${targetToken.name}</strong></span>
                 <span>豁免 Save <b>${targetActor.system.saveDisplay ?? "-"}</b> ｜ 守護 Ward <b>${targetActor.system.wardDisplay ?? "-"}</b></span>
               </div>`
            : `<div class="aos-target-banner muted">
                 <i class="fa-solid fa-circle-info"></i> 尚未按 <b>T</b> 指定目標 Token（仍可直接擲骰，之後由防守方選取 Token 擲豁免）。
               </div>`
        }
        ${distanceInfo}

        <div class="aos-form-grid two-col" style="margin-top:10px;">
          <div class="form-group">
            <label>參與攻擊模型數 Models</label>
            <input type="number" name="attackingModels" value="${defaultModels}" min="1" max="60" />
          </div>
          <div class="form-group">
            <label>每模型額外攻擊修正 (+/- Atk)</label>
            <input type="number" name="extraAttacks" value="0" ${wSys.abilities.companion ? 'title="夥伴武器不受友方增益影響"' : ""} />
          </div>
          <div class="form-group">
            <label>額外命中修正 Hit Mod (總和上限 ±1)</label>
            <input type="number" name="customHitMod" value="0" min="-3" max="3" />
          </div>
          <div class="form-group">
            <label>造傷修正 Wound Mod (總和上限 ±1)</label>
            <input type="number" name="customWoundMod" value="0" min="-3" max="3" />
          </div>
          <div class="form-group">
            <label>額外穿甲修正 Extra Rend</label>
            <input type="number" name="extraRend" value="0" min="0" max="4" />
          </div>
          <div class="form-group">
            <label>額外每發傷害修正 Extra Damage</label>
            <input type="number" name="extraDamage" value="0" min="-2" max="5" />
          </div>
        </div>

        <div class="aos-checkbox-grid" style="margin-top:10px;">
          <label>
            <input type="checkbox" name="championBonus" ${defaultChampion ? "checked" : ""} />
            冠軍模型額外 +1 次攻擊 (Champion +1 Atk)
          </label>
          <label>
            <input type="checkbox" name="allOutAttack" ${wSys.abilities.companion ? "disabled" : ""} />
            全力攻擊 All-out Attack (+1 Hit)${wSys.abilities.companion ? " [夥伴武器不適用]" : ""}
          </label>
          <label>
            <input type="checkbox" name="targetInCover" />
            目標位於掩體 Cover (-1 Hit)${targetFlyOrCharged ? " [目標具 FLY 或已衝鋒，通常無掩體]" : ""}
          </label>
          <label>
            <input type="checkbox" name="guardedHero" />
            目標為受護英雄 Guarded Hero (-1 Hit)
          </label>
          <label>
            <input type="checkbox" name="attackerCharged" ${defaultCharged ? "checked" : ""} />
            攻擊方本回合已衝鋒 Charged${wSys.abilities.chargePlusDamage ? " (觸發 +1 傷害!)" : ""}
          </label>
          ${
            antiKw
              ? `<label>
                   <input type="checkbox" name="antiTriggered" ${defaultAntiTriggered ? "checked" : ""} />
                   觸發反制 Anti-${antiKw} (+1 穿甲 Rend)
                 </label>`
              : ""
          }
        </div>
      </div>
    `;

    return DialogV2.wait({
      window: {
        title: `攻擊擲骰 — ${attackerActor.name}：${weaponItem.name}`,
        icon: "fa-solid fa-dice-d6"
      },
      position: { width: 520 },
      content: dialogContent,
      buttons: [
        {
          action: "roll",
          label: "擲命中與造傷骰 Roll Hit & Wound",
          icon: "fa-solid fa-dice",
          default: true,
          callback: async (event, button) => {
            const f = button.form.elements;
            return AttackFlow.executeAttack({
              attackerActor,
              weaponItem,
              targetToken,
              targetActor,
              attackingModels: Math.max(1, Number(f.attackingModels.value) || 1),
              extraAttacks: Number(f.extraAttacks.value) || 0,
              customHitMod: Number(f.customHitMod.value) || 0,
              customWoundMod: Number(f.customWoundMod.value) || 0,
              extraRend: Math.max(0, Number(f.extraRend.value) || 0),
              extraDamage: Number(f.extraDamage.value) || 0,
              championBonus: Boolean(f.championBonus?.checked),
              allOutAttack: Boolean(f.allOutAttack?.checked),
              targetInCover: Boolean(f.targetInCover?.checked),
              guardedHero: Boolean(f.guardedHero?.checked),
              attackerCharged: Boolean(f.attackerCharged?.checked),
              antiTriggered: Boolean(f.antiTriggered?.checked)
            });
          }
        },
        {
          action: "cancel",
          label: "取消 Cancel"
        }
      ]
    });
  }

  /**
   * Core AoS 4e Hit & Wound Roll Engine.
   */
  static async executeAttack(cfg) {
    const { attackerActor, weaponItem, targetToken, targetActor } = cfg;
    const wSys = weaponItem.system;
    const allRolls = [];

    // Mark shot / fought state
    if (attackerActor.type === "unit") {
      if (wSys.weaponType === "ranged") {
        await attackerActor.update({ "system.turnState.shot": true });
      } else {
        await attackerActor.update({ "system.turnState.fought": true });
      }
    }

    // 1. Determine Total Attacks
    const rawAtkExpr = String(wSys.attacks || "1").trim();
    const fixedAtk = Number(rawAtkExpr);
    const effectiveExtraAtk = wSys.abilities.companion && cfg.extraAttacks > 0 ? 0 : cfg.extraAttacks;
    const champAdd = cfg.championBonus && !wSys.abilities.companion ? 1 : 0;

    let totalAttacks = 0;
    let attacksBreakdown = "";

    if (Number.isFinite(fixedAtk)) {
      const perModel = Math.max(1, fixedAtk + effectiveExtraAtk);
      totalAttacks = perModel * cfg.attackingModels + champAdd;
      attacksBreakdown = `${cfg.attackingModels} 模型 × ${perModel}${champAdd ? " + 1 (冠軍)" : ""} = ${totalAttacks}`;
    } else {
      const modelTerms = Array.from({ length: cfg.attackingModels }, () => `(${rawAtkExpr})`).join(" + ");
      const flatBonus = effectiveExtraAtk * cfg.attackingModels + champAdd;
      const fullFormula = flatBonus !== 0 ? `${modelTerms} + ${flatBonus}` : modelTerms;
      const atkRoll = await new foundry.dice.Roll(fullFormula).evaluate();
      allRolls.push(atkRoll);
      totalAttacks = Math.max(0, atkRoll.total);
      attacksBreakdown = `擲骰 (${fullFormula}) = ${totalAttacks}`;
    }

    if (totalAttacks <= 0) {
      ui.notifications.warn("總攻擊次數為 0，未擲出攻擊骰。");
      return;
    }

    // 2. Effective Modifiers (AoS 4e Hit & Wound net modifier capped at [-1, +1])
    let rawHitMod = cfg.customHitMod;
    if (cfg.allOutAttack && !wSys.abilities.companion) rawHitMod += 1;
    if (cfg.targetInCover) rawHitMod -= 1;
    if (cfg.guardedHero) rawHitMod -= 1;
    if (wSys.abilities.companion && rawHitMod > 0) rawHitMod = 0;

    const netHitMod = Math.min(1, Math.max(-1, rawHitMod));
    const effectiveHitTarget = Math.min(6, Math.max(2, wSys.hit - netHitMod));

    const netWoundMod = Math.min(1, Math.max(-1, cfg.customWoundMod));
    const effectiveWoundTarget = Math.min(6, Math.max(2, wSys.wound - netWoundMod));

    const effectiveRend =
      wSys.rend + cfg.extraRend + (cfg.antiTriggered ? 1 : 0);

    const damageBonus =
      cfg.extraDamage + (cfg.attackerCharged && wSys.abilities.chargePlusDamage ? 1 : 0);

    // 3. Roll Hits
    const hitRoll = await new foundry.dice.Roll(`${totalAttacks}d6`).evaluate();
    allRolls.push(hitRoll);
    const hitResults = hitRoll.dice[0]?.results?.map((r) => r.result) ?? [];

    let critCount = 0;
    let normalHitCount = 0;
    for (const r of hitResults) {
      if (r === 6) critCount++;
      else if (r !== 1 && r >= effectiveHitTarget) normalHitCount++;
    }

    // 4. Apply Weapon Crit Traits
    let woundDiceCount = 0;
    let autoWounds = 0;
    let critMortalHits = 0;
    let critNote = "";

    if (wSys.abilities.critMortal) {
      critMortalHits = critCount;
      woundDiceCount = normalHitCount;
      if (critCount > 0) critNote = `暴擊(致命傷) Crit (Mortal)：${critCount} 發直接轉為致命傷！`;
    } else if (wSys.abilities.critAutoWound) {
      autoWounds = critCount;
      woundDiceCount = normalHitCount;
      if (critCount > 0) critNote = `暴擊(自動造傷) Crit (Auto-wound)：${critCount} 發自動造傷！`;
    } else if (wSys.abilities.crit2Hits) {
      woundDiceCount = normalHitCount + critCount * 2;
      if (critCount > 0) critNote = `暴擊(雙重命中) Crit (2 Hits)：${critCount} 顆 6 產生 ${critCount * 2} 次命中！`;
    } else {
      woundDiceCount = normalHitCount + critCount;
    }

    // 5. Roll Wounds
    let woundResults = [];
    let rolledWounds = 0;
    if (woundDiceCount > 0) {
      const woundRoll = await new foundry.dice.Roll(`${woundDiceCount}d6`).evaluate();
      allRolls.push(woundRoll);
      woundResults = woundRoll.dice[0]?.results?.map((r) => r.result) ?? [];
      for (const r of woundResults) {
        if (r === 6 || (r !== 1 && r >= effectiveWoundTarget)) rolledWounds++;
      }
    }

    const totalWoundsToSave = rolledWounds + autoWounds;

    // 6. Evaluate Crit Mortal Damage if any
    let critMortalDamage = 0;
    let critMortalDetail = "";
    if (critMortalHits > 0) {
      const mRes = await evaluateRepeatedDamage(wSys.damage, critMortalHits, damageBonus);
      allRolls.push(...mRes.rolls);
      critMortalDamage = mRes.total;
      critMortalDetail = mRes.detail;
    }

    const targetUuid = targetToken?.document?.uuid ?? targetActor?.uuid ?? "";
    const targetName = targetToken?.name ?? targetActor?.name ?? "（由防守方選取目標 Token）";
    const damageLabel =
      damageBonus !== 0 ? `${wSys.damage}${damageBonus > 0 ? `+${damageBonus}` : damageBonus}` : `${wSys.damage}`;

    const hasPendingResolution = totalWoundsToSave > 0 || critMortalDamage > 0;

    const cardContent = `
      <div class="aos-chat-card aos-attack-card">
        <header class="aos-card-header ${wSys.weaponType === "ranged" ? "phase-blue" : "phase-red"}">
          <span class="phase-tag">${wSys.weaponType === "ranged" ? "遠程射擊 Shooting" : "近戰攻擊 Combat"} · ${attackerActor.name}</span>
          <h4>${weaponItem.name} <span class="vs-arrow">➔</span> ${targetName}</h4>
        </header>

        <div class="aos-card-body">
          <div class="aos-roll-step">
            <div class="step-head">
              <span><strong>1. 命中擲骰 Hit Roll</strong>（目標 <b>${effectiveHitTarget}+</b>${netHitMod ? `，淨修正 ${netHitMod > 0 ? `+${netHitMod}` : netHitMod}` : ""}）</span>
              <span>攻擊數：${attacksBreakdown}</span>
            </div>
            <div class="dice-tray">${formatDicePips(hitResults, effectiveHitTarget, { highlightSixAsCrit: true })}</div>
            <div class="step-summary">
              一般命中 <b>${normalHitCount}</b> ｜ 暴擊(6) <b>${critCount}</b>
              ${critNote ? `<div class="crit-callout">${critNote}</div>` : ""}
            </div>
          </div>

          ${
            woundDiceCount > 0
              ? `<div class="aos-roll-step">
                   <div class="step-head">
                     <span><strong>2. 造傷擲骰 Wound Roll</strong>（目標 <b>${effectiveWoundTarget}+</b>${netWoundMod ? `，淨修正 ${netWoundMod > 0 ? `+${netWoundMod}` : netWoundMod}` : ""}）</span>
                     <span>擲 ${woundDiceCount} 顆</span>
                   </div>
                   <div class="dice-tray">${formatDicePips(woundResults, effectiveWoundTarget)}</div>
                   <div class="step-summary">
                     擲骰造傷 <b>${rolledWounds}</b>${autoWounds ? ` + 暴擊自動造傷 <b>${autoWounds}</b>` : ""}
                   </div>
                 </div>`
              : autoWounds > 0
                ? `<div class="aos-roll-step"><div class="step-summary">暴擊自動造傷：<b>${autoWounds}</b> 發</div></div>`
                : ""
          }

          <div class="aos-attack-outcome">
            <div>待豁免成功造傷：<strong>${totalWoundsToSave} 發</strong>（穿甲 Rend <strong>${effectiveRend || "-"}</strong>，每發傷害 <strong>${damageLabel}</strong>）</div>
            ${
              critMortalDamage > 0
                ? `<div class="mortal-line">附加暴擊致命傷：<strong>${critMortalDamage} 點致命傷</strong>（${critMortalDetail}，無視一般豁免，仍可擲守護 Ward）</div>`
                : ""
            }
          </div>

          ${
            hasPendingResolution
              ? `<div class="aos-defender-box">
                   <label class="aod-check">
                     <input type="checkbox" class="aos-aod-toggle" />
                     防守方使用「全力防禦 All-out Defence (+1 Save)」
                   </label>
                   <div class="aos-chat-actions">
                     <button type="button" class="aos-chat-btn primary" data-aos-action="resolveSave">
                       <i class="fa-solid fa-shield-halved"></i> 防守方擲豁免並計算傷害池 (Roll Save)
                     </button>
                   </div>
                 </div>`
              : `<p class="aos-rule-hint" style="text-align:center;margin-top:6px;">本次攻擊未造成任何傷害。</p>`
          }
        </div>
      </div>
    `;

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: attackerActor }),
      rolls: allRolls,
      flags: {
        [SYSTEM_ID]: {
          cardType: "attackRoll",
          attackerUuid: attackerActor.uuid,
          weaponName: weaponItem.name,
          targetUuid,
          woundsToSave: totalWoundsToSave,
          rend: effectiveRend,
          damageExpr: wSys.damage,
          damageBonus,
          critMortalDamage,
          resolved: !hasPendingResolution
        }
      },
      content: cardContent
    });
  }

  /**
   * Resolve Defender Save Roll + Weapon Damage Evaluation, posting a Save & Damage Pool Card.
   */
  static async handleResolveSave(message, htmlElement) {
    const flags = message.flags?.[SYSTEM_ID];
    if (!flags) return;

    // Locate defender: saved targetUuid OR currently controlled canvas token
    let defenderActor = await resolveActorFromUuid(flags.targetUuid);
    if (!defenderActor) {
      const controlled = canvas?.tokens?.controlled?.[0];
      defenderActor = controlled?.actor ?? null;
    }
    if (!defenderActor || defenderActor.type !== "unit") {
      ui.notifications.warn("請先在戰場上點選防守方單位的 Token，再點擊「擲豁免骰」！");
      return;
    }

    const allOutDefence = Boolean(htmlElement.querySelector(".aos-aod-toggle")?.checked);
    const saveBonus = allOutDefence ? 1 : 0; // AoS 4e positive save modifier cap is +1
    const baseSave = defenderActor.system.save ?? 7;
    const rend = Number(flags.rend) || 0;
    const woundsToSave = Number(flags.woundsToSave) || 0;
    const rolls = [];

    let savedCount = 0;
    let failedSaves = woundsToSave;
    let saveRollHTML = "";

    if (woundsToSave > 0) {
      const neededSave = baseSave + rend - saveBonus;
      if (baseSave >= 7 || neededSave > 6) {
        saveRollHTML = `<p class="aos-damage-alert">修正後豁免門檻為 <strong>${baseSave >= 7 ? "無豁免 (-)" : `${neededSave}+ (>6+)`}</strong>，全部 <strong>${woundsToSave}</strong> 發無法豁免！</p>`;
      } else {
        const targetVal = Math.max(2, neededSave); // Unmodified 1 always fails
        const saveRoll = await new foundry.dice.Roll(`${woundsToSave}d6`).evaluate();
        rolls.push(saveRoll);
        const results = saveRoll.dice[0]?.results?.map((r) => r.result) ?? [];
        for (const r of results) {
          if (r !== 1 && r >= targetVal) savedCount++;
        }
        failedSaves = woundsToSave - savedCount;
        saveRollHTML = `
          <div class="aos-roll-step">
            <div class="step-head">
              <span><strong>豁免擲骰 Save Roll</strong>（基礎 ${baseSave}+ / 穿甲 -${rend}${saveBonus ? " / 全力防禦 +1" : ""} ➔ 需 <b>${targetVal}+</b>）</span>
              <span>成功擋下 <b>${savedCount}</b> ／ 未擋下 <b>${failedSaves}</b></span>
            </div>
            <div class="dice-tray">${formatDicePips(results, targetVal)}</div>
          </div>
        `;
      }
    }

    // Calculate normal damage from failed saves + pending Crit Mortal damage
    let normalDamage = 0;
    let normalDamageDetail = "0";
    if (failedSaves > 0) {
      const dmgRes = await evaluateRepeatedDamage(
        flags.damageExpr,
        failedSaves,
        Number(flags.damageBonus) || 0
      );
      rolls.push(...dmgRes.rolls);
      normalDamage = dmgRes.total;
      normalDamageDetail = dmgRes.detail;
    }

    const mortalDamage = Number(flags.critMortalDamage) || 0;
    const totalDamagePool = normalDamage + mortalDamage;
    const ward = defenderActor.system.ward || 0;

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: defenderActor }),
      rolls,
      flags: {
        [SYSTEM_ID]: {
          cardType: "mortalPool",
          targetActorUuid: defenderActor.token?.uuid ?? defenderActor.uuid,
          pendingDamage: totalDamagePool,
          ward,
          resolved: totalDamagePool === 0
        }
      },
      content: `
        <div class="aos-chat-card aos-save-card">
          <header class="aos-card-header phase-green">
            <span class="phase-tag">豁免與傷害池結算 Save & Damage Pool</span>
            <h4>${defenderActor.name} 承受【${flags.weaponName}】</h4>
          </header>
          <div class="aos-card-body">
            ${saveRollHTML}
            <div class="aos-attack-outcome">
              ${failedSaves > 0 ? `<div>未豁免傷害：<b>${normalDamage}</b>（${normalDamageDetail}）</div>` : ""}
              ${mortalDamage > 0 ? `<div class="mortal-line">暴擊致命傷：<b>${mortalDamage}</b></div>` : ""}
              <div class="pool-total">待分配總傷害池 Damage Pool：<strong>${totalDamagePool} 點</strong></div>
            </div>

            ${
              totalDamagePool > 0
                ? `<div class="aos-chat-actions">
                     ${
                       ward >= 2
                         ? `<button type="button" class="aos-chat-btn primary" data-aos-action="rollMortalWard">
                              <i class="fa-solid fa-shield-heart"></i> 擲守護豁免 Ward (${ward}+) 並套用
                            </button>`
                         : ""
                     }
                     <button type="button" class="aos-chat-btn" data-aos-action="rollTempWard5" title="如使用『英勇守護 Heroic Ward』戰術卡指揮技能">
                       <i class="fa-solid fa-sparkles"></i> 臨時守護 (5+)
                     </button>
                     <button type="button" class="aos-chat-btn danger" data-aos-action="applyPoolDamage">
                       <i class="fa-solid fa-heart-crack"></i> 套用 ${totalDamagePool} 點傷害扣血
                     </button>
                   </div>`
                : `<p class="aos-rule-hint" style="text-align:center;">成功擋下所有攻擊，無傷害！</p>`
            }
          </div>
        </div>
      `
    });
  }

  /**
   * Roll Ward saves (1D6 per point in Damage Pool) and apply remaining damage!
   */
  static async handleWardAndApply(message, overrideWard = null) {
    const flags = message.flags?.[SYSTEM_ID];
    if (!flags) return;
    const defenderActor = await resolveActorFromUuid(flags.targetActorUuid);
    if (!defenderActor) {
      ui.notifications.warn("找不到目標單位，請直接於角色卡扣血。");
      return;
    }

    const pool = Math.max(0, Number(flags.pendingDamage) || 0);
    const wardTarget = overrideWard ?? Number(flags.ward) ?? 0;
    if (pool <= 0 || wardTarget < 2) return;

    const wardRoll = await new foundry.dice.Roll(`${pool}d6`).evaluate();
    const results = wardRoll.dice[0]?.results?.map((r) => r.result) ?? [];
    let prevented = 0;
    for (const r of results) {
      if (r !== 1 && r >= wardTarget) prevented++;
    }

    const finalDamage = Math.max(0, pool - prevented);
    const casualty = await defenderActor.applyDamage(finalDamage);

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: defenderActor }),
      rolls: [wardRoll],
      content: `
        <div class="aos-chat-card aos-ward-card">
          <header class="aos-card-header phase-green">
            <span class="phase-tag">守護豁免與傷害套用 Ward (${wardTarget}+)</span>
            <h4>${defenderActor.name}</h4>
          </header>
          <div class="aos-card-body">
            <div class="dice-tray">${formatDicePips(results, wardTarget)}</div>
            <p>守護成功抵銷 <strong>${prevented}</strong> 點 ／ 實際承受 <strong>${finalDamage}</strong> 點傷害！</p>
            ${AttackFlow.formatCasualtySummary(defenderActor, casualty)}
          </div>
        </div>
      `
    });
  }

  /**
   * Directly apply pending Damage Pool without Ward roll.
   */
  static async handleApplyPoolDamage(message) {
    const flags = message.flags?.[SYSTEM_ID];
    if (!flags) return;
    const defenderActor = await resolveActorFromUuid(flags.targetActorUuid);
    if (!defenderActor) {
      ui.notifications.warn("找不到目標單位！");
      return;
    }
    const pool = Math.max(0, Number(flags.pendingDamage) || 0);
    const casualty = await defenderActor.applyDamage(pool);

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: defenderActor }),
      content: `
        <div class="aos-chat-card">
          <header class="aos-card-header phase-red">
            <span class="phase-tag">傷害結算 Damage Allocated</span>
            <h4>${defenderActor.name} 承受 ${pool} 點傷害</h4>
          </header>
          <div class="aos-card-body">
            ${AttackFlow.formatCasualtySummary(defenderActor, casualty)}
          </div>
        </div>
      `
    });
  }

  static formatCasualtySummary(actor, casualty) {
    if (!casualty) return "";
    if (casualty.destroyed) {
      const reinfHint =
        actor.system.isReinforcements && !actor.system.reinforcementUsed
          ? `<div class="crit-callout">此單位具備【增援 Reinforcements】，可在你的移動階段點擊「呼叫增援」免費部署滿編替代單位一次！</div>`
          : "";
      return `<p class="aos-damage-alert"><strong>單位全滅 Destroyed！</strong>（扣除 ${casualty.damageApplied} 點生命）</p>${reinfHint}`;
    }
    return `
      <p class="aos-highlight-stat">
        剩餘總生命：<strong>${casualty.newHealth} / ${actor.system.health.max}</strong>
        ｜ 存活模型：<strong>${casualty.remainingModels} / ${actor.system.models.max}</strong>
        ${casualty.slainModels > 0 ? `<span class="slain-badge">（陣亡移除 ${casualty.slainModels} 名模型！）</span>` : ""}
      </p>
    `;
  }

  /**
   * Bind chat card button listeners in Foundry VTT v14 (renderChatMessageHTML).
   */
  static bindChatListeners(message, html) {
    const root = html instanceof HTMLElement ? html : html[0];
    if (!root) return;

    root.querySelectorAll("[data-aos-action]").forEach((btn) => {
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        const action = btn.dataset.aosAction;
        if (action === "resolveSave") {
          await AttackFlow.handleResolveSave(message, root);
        } else if (action === "rollMortalWard") {
          await AttackFlow.handleWardAndApply(message);
        } else if (action === "rollTempWard5") {
          await AttackFlow.handleWardAndApply(message, 5);
        } else if (action === "applyPoolDamage") {
          await AttackFlow.handleApplyPoolDamage(message);
        }
      });
    });
  }
}
