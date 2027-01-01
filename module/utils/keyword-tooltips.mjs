import { formatKeywordZh } from "../constants.mjs";

/**
 * Copyright-clean Traditional Chinese glossary of common skirmish wargame keywords,
 * weapon traits, and core rules terms.
 * Companion modules may extend this via KeywordTooltips.registerGlossary().
 */
export const KEYWORD_GLOSSARY = [
  // Combat & Weapon Traits (longer phrases first)
  {
    keys: ["Crit (Auto-wound)", "Auto-wound", "暴擊（自動造傷）", "自動造傷"],
    title: "暴擊（自動造傷） Crit (Auto-wound)",
    desc: "命中骰擲出未修正的 6 時，該次攻擊自動造成造傷（無須再擲造傷骰），對手仍需進行豁免。"
  },
  {
    keys: ["Crit (2 Hits)", "2 Hits", "暴擊（雙倍命中）", "雙倍命中"],
    title: "暴擊（雙倍命中） Crit (2 Hits)",
    desc: "命中骰擲出未修正的 6 時，該顆骰子改計為 2 次命中，接著一併擲造傷骰。"
  },
  {
    keys: ["Crit (Mortals)", "暴擊（致命傷）"],
    title: "暴擊（致命傷） Crit (Mortals)",
    desc: "命中骰擲出未修正的 6 時，直接造成等同武器傷害值的致命傷（跳過造傷與豁免），攻擊序列結束。"
  },
  {
    keys: ["Shoot in Combat", "近戰射擊"],
    title: "近戰射擊 Shoot in Combat",
    desc: "即使此單位目前位於敵方近戰範圍（3\"）內，仍可在射擊階段對「與其處於近戰中」的敵軍射擊。"
  },
  {
    keys: ["Anti-Infantry", "Anti-infantry", "反步兵"],
    title: "反步兵 Anti-Infantry",
    desc: "攻擊目標具備【步兵】關鍵字時，此武器的穿甲值（Rend）額外獲得 +1（數值更低／更強）。"
  },
  {
    keys: ["Anti-Cavalry", "Anti-cavalry", "反騎兵"],
    title: "反騎兵 Anti-Cavalry",
    desc: "攻擊目標具備【騎兵】關鍵字時，此武器的穿甲值（Rend）額外獲得 +1。"
  },
  {
    keys: ["Anti-Hero", "Anti-hero", "反英雄"],
    title: "反英雄 Anti-Hero",
    desc: "攻擊目標具備【英雄】關鍵字時，此武器的穿甲值（Rend）額外獲得 +1。"
  },
  {
    keys: ["Anti-Monster", "Anti-monster", "反巨獸"],
    title: "反巨獸 Anti-Monster",
    desc: "攻擊目標具備【巨獸】關鍵字時，此武器的穿甲值（Rend）額外獲得 +1。"
  },
  {
    keys: ["Anti-Charge", "Anti-charge", "反衝鋒"],
    title: "反衝鋒 Anti-Charge",
    desc: "本回合曾經執行過衝鋒（Charge）的單位攻擊此單位，或此武器攻擊本回合曾衝鋒之敵軍時，穿甲值 +1。"
  },
  {
    keys: ["Anti-Fly", "Anti-fly", "反飛行"],
    title: "反飛行 Anti-Fly",
    desc: "攻擊目標具備【飛行】關鍵字時，此武器的穿甲值（Rend）額外獲得 +1。"
  },
  {
    keys: ["Strike-first", "Strike-First", "先攻"],
    title: "先攻 Strike-First",
    desc: "近戰階段最優先順位：所有具「先攻」的單位會在「一般」單位之前交替結算近戰攻擊。"
  },
  {
    keys: ["Strike-last", "Strike-Last", "後攻"],
    title: "後攻 Strike-Last",
    desc: "近戰階段最後順位：所有具「後攻」的單位須等所有「先攻」與「一般」單位都戰鬥完畢後才能攻擊。"
  },
  {
    keys: ["Companion", "夥伴"],
    title: "夥伴 Companion",
    desc: "代表坐騎或隨行野獸的武器，通常不會受到針對指揮官或友方單位的增益效果影響。"
  },
  {
    keys: ["Mortal damage", "Mortal wounds", "致命傷"],
    title: "致命傷 Mortal Damage",
    desc: "跳過命中、造傷與豁免檢定直接造成的傷害，但仍可嘗試使用【守護 (Ward)】骰抵擋。"
  },
  {
    keys: ["Ward", "守護"],
    title: "守護 Ward (X+)",
    desc: "每次即將分配 1 點傷害（包含致命傷）給此單位時，可額外擲 1D6；若達標（X+）則免疫該點傷害。"
  },
  // Core Actions & Movement
  {
    keys: ["Pile-in", "Pile in", "推進"],
    title: "推進 Pile-in (3\")",
    desc: "近戰階段發動戰鬥技能前，單位可額外移動最多 3\"，且結束時必須更接近（或同樣接近）最近的敵軍。"
  },
  {
    keys: ["Reinforcements", "增援"],
    title: "增援 Reinforcements",
    desc: "此單位被全滅後，可於之後我方移動階段以滿編狀態從友方領土且距離戰場邊緣 6\" 內（距敵 > 6\"）重新部署（每場限一次）。"
  },
  {
    keys: ["Coherency", "凝聚力"],
    title: "凝聚力 Coherency (0.5\")",
    desc: "多模型單位內每個模型在移動結束時，必須距離至少 1 個同單位其他模型 0.5\" 以內。"
  },
  {
    keys: ["Retreat", "撤退"],
    title: "撤退 Retreat",
    desc: "位於敵方近戰範圍（3\"）內的單位可於移動階段脫離戰鬥，但必須承受 D3 點致命傷，且本回合禁止射擊與衝鋒。"
  },
  {
    keys: ["Charge", "衝鋒"],
    title: "衝鋒 Charge (2D6\")",
    desc: "未奔跑或撤退且不在近戰中的單位擲 2D6\"，移動結束時必須位於至少 1 支敵軍 0.5\" 以內才算成功。"
  },
  {
    keys: ["Run", "奔跑"],
    title: "奔跑 Run (+D6\")",
    desc: "於移動階段額外擲 1D6\" 加至本回合移動力上限，但本回合禁止射擊與衝鋒。"
  },
  {
    keys: ["Fight", "近戰"],
    title: "近戰 Fight",
    desc: "近戰階段核心技能：若單位位於敵軍 3\" 內，可先推進 3\" 並使用所有近戰武器發動攻擊。"
  },
  {
    keys: ["Shoot", "射擊"],
    title: "射擊 Shoot",
    desc: "射擊階段核心技能：未奔跑或撤退且不在近戰中的單位，可對射程內可見敵軍使用遠程武器攻擊。"
  },
  {
    keys: ["Core", "CORE", "核心"],
    title: "核心 Core",
    desc: "每個單位在每個階段最多只能使用 1 個帶有【核心】關鍵字的技能（例如移動、奔跑、撤退、射擊、衝鋒、近戰）。"
  },
  // Terrain & Objectives
  {
    keys: ["Obscuring", "遮蔽"],
    title: "遮蔽 Obscuring",
    desc: "當非【巨獸】、非【戰爭機器】且無【飛行】單位的所有模型皆位於此地形 1\" 內時：僅有距離其近戰範圍（3\"）內之敵軍可見該單位，且該單位遠程武器射程減半（無條件捨去至整數吋）。"
  },
  {
    keys: ["Cover", "掩護"],
    title: "掩護 Cover",
    desc: "位於此地形後方或完全位於地形上之單位，被攻擊時命中骰 -1（但該單位本回合若曾衝鋒，或具備【飛行】關鍵字，則不享有掩護）。"
  },
  {
    keys: ["Unstable", "不穩定"],
    title: "不穩定 Unstable",
    desc: "模型可移動穿越此地形，但不可部署於、或結束任何移動於高度超過 1\" 的部位上。"
  },
  {
    keys: ["Underdog", "劣勢方"],
    title: "劣勢方 Underdog",
    desc: "每輪開始時 VP 總分較低的一方。落後達 5 VP 以上時，即使奪取先手雙回合仍可豁免禁抽戰術卡懲罰。"
  },
  {
    keys: ["Control Score", "控制分數"],
    title: "控制分數 Control Score",
    desc: "目標點 3\" 內雙方單位所有存活模型的控制值總和（加總後較高者控制該目標點）。"
  },
  // Unit Role / Type Keywords
  {
    keys: ["HERO", "Hero", "英雄"],
    title: "英雄 Hero",
    desc: "指揮官級別的關鍵單位，通常可攜帶強化、發動特殊英雄階段技能，且可能被戰術卡（如斬首將領）指定。"
  },
  {
    keys: ["INFANTRY", "Infantry", "步兵"],
    title: "步兵 Infantry",
    desc: "一般徒步作戰兵種，會受到【反步兵】武器效果額外穿甲（Rend +1）影響。"
  },
  {
    keys: ["CAVALRY", "Cavalry", "騎兵"],
    title: "騎兵 Cavalry",
    desc: "高速機動騎乘單位，通常移動力較高，會受到【反騎兵】武器效果額外穿甲影響。"
  },
  {
    keys: ["MONSTER", "Monster", "巨獸"],
    title: "巨獸 Monster",
    desc: "大型強悍生物，常擁有專屬【暴走】技能，但也會受到【反巨獸】武器效果影響。"
  },
  {
    keys: ["WAR MACHINE", "War Machine", "戰爭機器"],
    title: "戰爭機器 War Machine",
    desc: "砲兵、戰車或大型機械單位，通常具備強大遠程火力或特殊衝撞效果。"
  },
  {
    keys: ["FLY", "Fly", "飛行"],
    title: "飛行 Fly",
    desc: "移動與衝鋒時可直接飛越地形與其他單位模型，無須繞路或計算垂直攀爬距離。"
  },
  {
    keys: ["WIZARD", "Wizard", "巫師"],
    title: "巫師 Wizard",
    desc: "可於英雄階段施放【法術】技能（先鋒模式無敵方解咒，亦無施法反噬風險）。"
  },
  {
    keys: ["PRIEST", "Priest", "祭司"],
    title: "祭司 Priest",
    desc: "可於英雄階段頌唱【祈禱】技能，為友方提供祝福或對敵軍造成神罰。"
  },
  {
    keys: ["CHAMPION", "Champion", "隊長", "勇士"],
    title: "隊長（勇士） Champion",
    desc: "多模型單位中的精英小隊長，其近戰武器攻擊次數（Attacks）通常額外 +1。"
  },
  {
    keys: ["Rend", "穿甲", "破甲"],
    title: "穿甲（破甲） Rend",
    desc: "攻擊成功造傷後，扣減目標的豁免（保護）擲骰結果；例如穿甲 1 會使對手豁免骰 -1。"
  },
  {
    keys: ["Save", "豁免", "保護", "保護骰"],
    title: "豁免（保護） Save",
    desc: "受到造傷後擲 1D6 嘗試擋下傷害的數值（扣除攻擊方穿甲值後，仍須 ≥ 豁免值才算擋下）。"
  },
  {
    keys: ["Control", "控制值", "占點值"],
    title: "控制值（占點值） Control",
    desc: "先鋒模式中，目標點 3\" 內每名存活模型貢獻的控制數值，加總後較高的一方控制該目標點。"
  },
  {
    keys: ["MUSICIAN", "Musician", "樂手"],
    title: "樂手 Musician",
    desc: "提升單位士氣與機動的輔助模型（實際效果依該單位先鋒戰爭卷軸記載為準）。"
  },
  {
    keys: ["STANDARD BEARER", "Standard Bearer", "旗手"],
    title: "旗手 Standard Bearer",
    desc: "提升單位佔點能力或控制分數的輔助模型（通常讓單位控制值額外 +1）。"
  },
  {
    keys: ["SPELL", "Spell", "法術"],
    title: "法術 Spell（先鋒規則）",
    desc: "由【巫師】於英雄階段擲 2D6 檢定施放的魔法技能（先鋒模式無解咒、無施法反噬，也無獨立顯化單位）。"
  },
  {
    keys: ["PRAYER", "Prayer", "祈禱"],
    title: "祈禱 Prayer（先鋒規則）",
    desc: "由【祭司】於英雄階段擲骰檢定頌唱的信仰技能（先鋒模式無解咒與反噬）。"
  },
  {
    keys: ["RAMPAGE", "Rampage", "暴走"],
    title: "暴走 Rampage",
    desc: "通常由【巨獸】於近戰階段發動的強大破壞性技能（同一階段通常限選一個暴走）。"
  },
  {
    keys: ["REACTION", "Reaction", "反應"],
    title: "反應 Reaction",
    desc: "可在對手行動或符合特定觸發條件時即時宣告插隊發動的特殊技能。"
  },
  {
    keys: ["PASSIVE", "Passive", "被動"],
    title: "被動 Passive",
    desc: "持續生效的常駐效果，無須主動宣告即可在符合條件時自動套用。"
  },
  // Grand Alliances
  {
    keys: ["ORDER", "秩序"],
    title: "秩序 Order",
    desc: "大陣營關鍵字：守護文明與城邦的諸勢力。"
  },
  {
    keys: ["CHAOS", "渾沌"],
    title: "渾沌 Chaos",
    desc: "大陣營關鍵字：效忠於闇黑諸神與腐化力量的諸勢力。"
  },
  {
    keys: ["DEATH", "死亡"],
    title: "死亡 Death",
    desc: "大陣營關鍵字：亡靈、幽魂與不死王朝諸勢力。"
  },
  {
    keys: ["DESTRUCTION", "毀滅"],
    title: "毀滅 Destruction",
    desc: "大陣營關鍵字：崇尚力量與掠奪的狂野諸勢力。"
  }
];

const EXTRA_GLOSSARY = [];
let _lookupCache = null;

function rebuildCache() {
  const entries = [...EXTRA_GLOSSARY, ...KEYWORD_GLOSSARY];
  const keyMap = new Map();
  const allKeys = [];
  for (const e of entries) {
    for (const k of e.keys || []) {
      const clean = String(k || "").trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (!keyMap.has(lower)) {
        keyMap.set(lower, e);
        allKeys.push(clean);
      }
    }
  }
  // Sort longest keys first so "暴擊（自動造傷）" matches before "造傷" and "Anti-Infantry" before "Infantry"
  allKeys.sort((a, b) => b.length - a.length);
  const escaped = allKeys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = escaped.length ? new RegExp(`(${escaped.join("|")})`, "gi") : null;
  _lookupCache = { keyMap, pattern };
}

function getCache() {
  if (!_lookupCache) rebuildCache();
  return _lookupCache;
}

function escapeAttr(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Look up a concise Traditional Chinese description for a single keyword (English or Chinese).
 */
export function getKeywordDescription(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const { keyMap } = getCache();
  const zh = formatKeywordZh(s);
  const found =
    keyMap.get(s.toLowerCase()) ||
    keyMap.get(zh.toLowerCase()) ||
    keyMap.get(s.toLowerCase().replace(/\s*\([^)]*\)$/, "").trim());
  if (found) return `${found.title}\n${found.desc}`;
  return "";
}

/**
 * Highlight recognized keywords in an HTML string safely (modifying text nodes only, never tags/attributes).
 */
export function highlightKeywordsInHtml(input) {
  const html = String(input ?? "");
  if (!html) return "";
  const { keyMap, pattern } = getCache();
  if (!pattern) return html;

  // Split HTML into tags and text segments; skip already-wrapped .aos-kw-ref spans
  const parts = html.split(/(<[^>]+>)/g);
  let skipDepth = 0;

  return parts
    .map((part) => {
      if (!part) return "";
      if (part.startsWith("<")) {
        if (/^<span[^>]*class="[^"]*aos-kw-ref/i.test(part)) skipDepth++;
        else if (skipDepth > 0 && /^<\/span/i.test(part)) skipDepth--;
        else if (/^<(?:script|style|button|option|title|input|textarea)/i.test(part)) skipDepth++;
        else if (skipDepth > 0 && /^<\/(?:script|style|button|option|title|input|textarea)/i.test(part)) skipDepth--;
        return part;
      }
      if (skipDepth > 0) return part;

      return part.replace(pattern, (match) => {
        const entry = keyMap.get(match.toLowerCase());
        if (!entry) return match;
        // Avoid matching ASCII words embedded inside larger English words (e.g., "RUN" inside "RUNE")
        if (/^[A-Za-z]/.test(match)) {
          const idx = part.indexOf(match);
          const before = idx > 0 ? part[idx - 1] : "";
          const after = part[idx + match.length] || "";
          if (/[A-Za-z]/.test(before) || /[A-Za-z]/.test(after)) return match;
        }
        const tip = escapeAttr(`${entry.title}\n${entry.desc}`);
        return `<span class="aos-kw-ref" data-kw-tip="${tip}" tabindex="0">${match}</span>`;
      });
    })
    .join("");
}

/**
 * Global hover tooltip controller using a single fixed floating card attached to document.body
 * so explanations are never clipped by overflow:hidden or scrollable containers.
 */
export class KeywordTooltips {
  static _bound = false;
  static _tooltipEl = null;

  static registerGlossary(entries = []) {
    if (!Array.isArray(entries)) return;
    EXTRA_GLOSSARY.push(...entries);
    _lookupCache = null;
  }

  static register() {
    if (KeywordTooltips._bound || !globalThis.document) return;
    KeywordTooltips._bound = true;

    const getTooltipEl = () => {
      if (KeywordTooltips._tooltipEl && document.body.contains(KeywordTooltips._tooltipEl)) {
        return KeywordTooltips._tooltipEl;
      }
      const el = document.createElement("div");
      el.id = "aos-kw-floating-tooltip";
      el.className = "aos-kw-tooltip";
      el.setAttribute("role", "tooltip");
      el.hidden = true;
      document.body.appendChild(el);
      KeywordTooltips._tooltipEl = el;
      return el;
    };

    const showFor = (target) => {
      const tipText = target?.dataset?.kwTip;
      if (!tipText) return;
      const el = getTooltipEl();
      const lines = tipText.split("\n");
      const title = lines[0] || "";
      const body = lines.slice(1).join("\n");
      el.innerHTML = `<div class="aos-kw-tip-title">${escapeAttr(title)}</div>${body ? `<div class="aos-kw-tip-body">${escapeAttr(body)}</div>` : ""}`;
      el.hidden = false;

      const rect = target.getBoundingClientRect();
      const vw = globalThis.innerWidth || 1280;
      const vh = globalThis.innerHeight || 720;
      const tipRect = el.getBoundingClientRect();

      let left = rect.left + rect.width / 2 - tipRect.width / 2;
      left = Math.max(8, Math.min(vw - tipRect.width - 8, left));

      let top = rect.top - tipRect.height - 8;
      if (top < 8) {
        top = Math.min(vh - tipRect.height - 8, rect.bottom + 8);
      }

      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(top)}px`;
    };

    const hide = () => {
      if (KeywordTooltips._tooltipEl) KeywordTooltips._tooltipEl.hidden = true;
    };

    document.addEventListener("mouseover", (ev) => {
      const node = ev.target instanceof Element ? ev.target.closest("[data-kw-tip]") : null;
      if (node) showFor(node);
    });
    document.addEventListener("mouseout", (ev) => {
      const node = ev.target instanceof Element ? ev.target.closest("[data-kw-tip]") : null;
      if (node) hide();
    });
    document.addEventListener("focusin", (ev) => {
      const node = ev.target instanceof Element ? ev.target.closest("[data-kw-tip]") : null;
      if (node) showFor(node);
    });
    document.addEventListener("focusout", (ev) => {
      const node = ev.target instanceof Element ? ev.target.closest("[data-kw-tip]") : null;
      if (node) hide();
    });
    document.addEventListener("scroll", hide, true);
  }

  /**
   * Safely decorate all text nodes inside a rendered DOM container (e.g., Journal page, Chat card, Actor sheet).
   */
  static decorateElement(rootEl) {
    if (!rootEl || !globalThis.document?.createTreeWalker) return;
    const { keyMap, pattern } = getCache();
    if (!pattern) return;

    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (
          p.closest(
            ".aos-kw-ref, script, style, button, input, textarea, select, option, [contenteditable='true']"
          )
        ) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) textNodes.push(cur);

    for (const node of textNodes) {
      const txt = node.nodeValue;
      pattern.lastIndex = 0;
      if (!pattern.test(txt)) continue;
      pattern.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      let m;
      while ((m = pattern.exec(txt)) !== null) {
        const match = m[0];
        const idx = m.index;
        // Skip ASCII substrings inside larger English words
        if (/^[A-Za-z]/.test(match)) {
          const before = idx > 0 ? txt[idx - 1] : "";
          const after = txt[idx + match.length] || "";
          if (/[A-Za-z]/.test(before) || /[A-Za-z]/.test(after)) continue;
        }
        const entry = keyMap.get(match.toLowerCase());
        if (!entry) continue;

        if (idx > lastIdx) frag.appendChild(document.createTextNode(txt.slice(lastIdx, idx)));
        const span = document.createElement("span");
        span.className = "aos-kw-ref";
        span.dataset.kwTip = `${entry.title}\n${entry.desc}`;
        span.tabIndex = 0;
        span.textContent = match;
        frag.appendChild(span);
        lastIdx = idx + match.length;
      }
      if (lastIdx > 0) {
        if (lastIdx < txt.length) frag.appendChild(document.createTextNode(txt.slice(lastIdx)));
        node.parentNode?.replaceChild(frag, node);
      }
    }
  }
}
