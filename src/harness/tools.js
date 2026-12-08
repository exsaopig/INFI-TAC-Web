/**
 * Deterministic Harness Tools exposed to DeepSeek Function Calling.
 * Includes:
 *  - Match state overview & live reveal tracking
 *  - Lieutenant & open-weapon elimination analyzer
 *  - Single & Multi-Marker Combination Solver + Marker Nature Diagnosis
 *  - Bilingual local unit/skill/weapon search across enemy or any faction
 *  - Offline N5.3 & ITS18 rules search + Live Infinity Wiki N5 search
 */

import { getFactionData, getGlossary, flattenFactionOptions, resolveFaction } from '../data/db.js';
import {
  computeBudgetSnapshot,
  getOptionAvaRemaining,
  isDeploymentPhaseCombatJump,
  isIllegalLoneGJumper,
} from '../engine/match-state.js';
import { analyzeLieutenants, isOpenSignatureCompatible } from '../engine/lt-analyzer.js';
import { solveMarkerQuery, extractPerimeterDeployables } from '../engine/marker-solver.js';
import { searchRulesAndMissions } from '../engine/rules-search.js';
import { vectorSearch, stripDiacritics, compactKey } from '../engine/vector-search.js';

// Colloquial Chinese tactical slang -> English search terms for unit/skill lookup
const SLANG_TO_EN = [
  ['迷彩', 'camouflage'],
  ['隐身', 'camouflage'],
  ['无拟态', 'mimetism0'],
  ['拟态', 'mimetism'],
  ['布雷', 'minelayer'],
  ['地雷', 'mine'],
  ['雷手', 'minelayer'],
  ['诱饵', 'decoy'],
  ['假标', 'decoy'],
  ['狂怒捕手', 'madtraps'],
  ['疯夹', 'madtraps'],
  ['考拉', 'crazykoala'],
  ['鹦鹉', 'wildparrot'],
  ['中继器', 'repeater'],
  ['快熊猫', 'fastpanda'],
  ['炮台', 'armed turret'],
  ['胸雷', 'chest mine'],
  ['空投熊', 'drop bears'],
  ['迪斯科', 'disco baller'],
  ['布雷器', 'mine dispenser'],
  ['警戒', 'perimeter'],
  ['全息幻影', 'holoprojector'],
  ['全息投影', 'holoprojector'],
  ['全息伪装', 'holomask'],
  ['全息', 'holo'],
  ['冒充', 'impersonation'],
  ['隐藏部署', 'hidden deployment'],
  ['隐蔽部署', 'hidden deployment'],
  ['桌下', 'hidden deployment'],
  ['空降', 'combat jump'],
  ['伞兵', 'parachutist'],
  ['伞降', 'parachutist'],
  ['跳伞', 'parachutist'],
  ['前布', 'forward deployment'],
  ['深入部署', 'forward deployment'],
  ['渗透', 'infiltration'],
  ['指挥链', 'chain of command'],
  ['反情报', 'counterintelligence'],
  ['多光谱', 'multispectral visor'],
  ['多光', 'multispectral visor'],
  ['传感器', 'sensor'],
  ['生物目镜', 'biometric visor'],
  ['生体识别', 'biometric visor'],
  ['狙击', 'sniper'],
  ['狙', 'sniper'],
  ['机枪', 'machine gun'],
  ['吐火', 'spitfire'],
  ['速射', 'spitfire'],
  ['霰弹', 'shotgun'],
  ['冲锋枪', 'submachine gun'],
  ['喷火', 'flamethrower'],
  ['导弹', 'missile launcher'],
  ['火箭', 'rocket'],
  ['黑客', 'hacker'],
  ['医生', 'doctor'],
  ['军医', 'paramedic'],
  ['工程', 'engineer'],
  ['观测', 'forward observer'],
  ['尉官', 'lieutenant'],
  // High-frequency Chinese unit nicknames (DeepSeek handles all 46 factions semantically!)
  ['雷公', 'lei gong'],
  ['虎兵', 'tiger soldiers'],
  ['鬼狼', 'guilang'],
  ['浑沌', 'hundun'],
  ['混沌', 'hundun'],
  ['龙牙', 'long ya'],
  ['道匪', 'daofei'],
  ['黑道', 'hac tao'],
  ['古丹', 'gudan'],
  ['孤胆', 'gudan'],
  ['苏尔萨', 'sulsa'],
  ['天狗', 'tian gou'],
  ['陆端', 'lu duan'],
  ['鹿端', 'lu duan'],
  ['银蛇', 'silver snakes'],
  ['野兽猎人', 'beasthunters'],
  ['高强', 'qiang gao'],
  ['辟邪', 'bixie'],
  ['少林', 'shaolin'],
  ['梁凯', 'liang kai'],
  ['差役', 'chaiyi'],
  ['鬼怪', 'dokkaebi'],
  ['暗鸦', 'shadowcrow'],
  ['黑鸦', 'shadowcrow'],
  ['耕月', 'moonraker'],
  ['月耕', 'moonraker'],
  ['夜影', 'nightshade'],
  ['剃刀', 'razor'],
  ['鸦眼', 'raveneye'],
  ['宁录', 'nimrod'],
  ['埃普西隆', 'epsilon'],
  ['黑衣', 'ment agent'],
  ['匪帮', 'gangbuster'],
  ['天狼星', 'sirius'],
  ['赛博幽灵', 'cyberghost'],
  ['瓦兰吉', 'varangian'],
  ['阿雅尔', 'ayyar'],
  ['法赞', 'farzan'],
  ['费达伊', 'fiday'],
  ['戴拉米', 'daylami'],
  ['巴里德', 'barid'],
  ['狮身人面', 'sphinx'],
  ['斯芬克斯', 'sphinx'],
  ['裹尸布', 'shrouded'],
  ['夜魔', 'noctifer'],
  ['卡利班', 'caliban'],
  ['娜迦', 'naga'],
  ['达修', 'dasyu'],
  ['阿修罗', 'asura'],
  ['后人类', 'post humans'],
  ['达特', 'dart'],
  ['斯特列洛克', 'streloks'],
  ['坦克猎手', 'tankhunters'],
  ['老兵哥萨克', 'veteran kazaks'],
  ['华莱士', 'wallace'],
  ['萨拉丁', 'saladin'],
  ['目付', 'metsuke'],
  ['阿依达', 'aida'],
];

const SIDEARM_WEAPON_RE = /^(?:pistol|heavy pistol|breaker pistol|viral pistol|stun pistol|ap heavy pistol|cc weapon|shock cc weapon|ap cc weapon|knife|flash pulse|smoke grenades|eclipse grenades|grenades|d-charges|para cc weapon)$/i;

function pickKeyWeapons(weapons, limit = 4) {
  const list = [...new Set(weapons || [])];
  const primary = list.filter((w) => !SIDEARM_WEAPON_RE.test(w.trim()));
  const sidearms = list.filter((w) => SIDEARM_WEAPON_RE.test(w.trim()));
  return [...primary, ...sidearms].slice(0, limit);
}

function buildOptionRoleTags(o) {
  const f = o?.flags || {};
  const tags = [];
  if (f.lt) tags.push(f.ltExtra ? `Lt(${f.ltExtra})` : 'Lt');
  if (f.coc) tags.push('CoC');
  if (f.hiddenDeploy) tags.push('HD');
  if (f.camo) tags.push(f.camoOneUse ? 'Camo(1Use)' : 'Camo');
  if (f.seedEmbryo) tags.push('Hatching');
  if (f.decoy > 0) tags.push(`Decoy(${f.decoy})`);
  if (f.holoprojector) tags.push('Holoprojector');
  if (f.holomask) tags.push('HoloMask');
  if (f.impersonation) tags.push(f.impersonation);
  if (f.minelayer) {
    const mlCnt = f.minelayerCount || 1;
    const mlItems = f.mines?.length ? f.mines.join('/') : (extractPerimeterDeployables(o).join('/') || 'Mine');
    tags.push(`${mlCnt > 1 ? `Minelayer(${mlCnt})` : 'Minelayer'}:${mlItems}`);
  }
  if (f.infiltration) tags.push(f.superiorInfil ? 'Superior Infil' : f.inferiorInfil ? 'Inferior Infil' : 'Infil');
  else if (f.fdInches > 0) tags.push(`FD+${f.fdInches}"`);
  if (isDeploymentPhaseCombatJump(f, o.unitId)) tags.push('Deploy-Phase CJ (T1 Order)');
  else if (f.combatJump) tags.push('Combat Jump');
  else if (f.parachutist) tags.push('Parachutist');
  if (f.tacticalAwareness) tags.push('TA+1');
  if (f.nco) tags.push('NCO');
  if (f.camo || f.seedEmbryo || f.hiddenDeploy || f.decoy > 0) {
    if ((f.mimetism || 0) <= -6) tags.push('Mim-6');
    else if ((f.mimetism || 0) <= -3) tags.push('Mim-3');
    else tags.push('Mim-0');
  }
  return tags;
}

function collectMarkerMeta(rec, f, opt = null) {
  if (f.camo) rec.markerRoles.add(f.camoOneUse ? 'Camo (1 Use)' : 'Camo');
  if (f.seedEmbryo) rec.markerRoles.add('Hatching (S2 Camo)');
  if (f.camo || f.seedEmbryo || f.hiddenDeploy || f.decoy > 0) {
    if ((f.mimetism || 0) <= -6) rec.markerRoles.add('Mim-6');
    else if ((f.mimetism || 0) <= -3) rec.markerRoles.add('Mim-3');
    else rec.markerRoles.add('Mim-0');
  }
  if (f.minelayer) {
    const mlCnt = f.minelayerCount || 1;
    const mines = f.mines?.length ? f.mines : [];
    const perims = extractPerimeterDeployables(opt || { flags: f });
    if (mines.length) {
      rec.markerRoles.add(`Minelayer${mlCnt > 1 ? `(${mlCnt})` : ''} (${mines.join('/')})`);
    } else if (perims.length) {
      rec.markerRoles.add(`Opening Deploy${mlCnt > 1 ? `(${mlCnt})` : ''} (${perims.join('/')} · Open)`);
    } else {
      rec.markerRoles.add(`Minelayer${mlCnt > 1 ? `(${mlCnt})` : ''}`);
    }
  }
  if (f.decoy > 0) rec.markerRoles.add(`Decoy(${f.decoy})`);
  if (f.holoprojector) rec.markerRoles.add('Holoprojector (3x)');
  if (f.holomask) rec.markerRoles.add('HoloMask');
  if (f.impersonation) rec.markerRoles.add(`IMP (${f.impersonation})`);
  if (f.hiddenDeploy) rec.markerRoles.add('Hidden Deployment');
  if (f.fdInches > 0) rec.markerRoles.add(`FD +${f.fdInches}"`);
  if (f.infiltration) rec.markerRoles.add(f.superiorInfil ? 'Superior Infil' : f.inferiorInfil ? 'Inferior Infil' : 'Infiltration');
  if (isDeploymentPhaseCombatJump(f, opt?.unitId)) rec.markerRoles.add('Deploy-Phase Drop Beacon (T1 Order)');
  else if (f.combatJump) rec.markerRoles.add('Combat Jump');
  else if (f.parachutist) rec.markerRoles.add('Parachutist');

  const mlCnt = f.minelayer && (f.mines?.length || 0) > 0 ? (f.minelayerCount || 1) : 0;
  let m = 1;
  if (f.camo || f.seedEmbryo) m = 1 + (f.decoy || 0) + mlCnt;
  else if (f.decoy > 0) m = 1 + f.decoy + mlCnt;
  else if (f.holoprojector) m = 3;
  else if (f.impersonation) m = 1 + mlCnt;
  else if (mlCnt > 0) m = mlCnt;
  if (m > rec.maxMarkersPerCopy) rec.maxMarkersPerCopy = m;
}

/**
 * Bilingual search over a faction's units/options (100% space-, case-, diacritic-,
 * and punctuation-insensitive, supporting Chinese slang + English names/weapons/skills).
 */
export async function searchFactionUnits(factionData, query, { includeMercs = false } = {}) {
  const glossary = await getGlossary();
  const raw = stripDiacritics(query).trim().toLowerCase();
  const rawCompact = compactKey(query);
  const opts = flattenFactionOptions(factionData, {
    includeMercs,
    includeSpecOps: false,
    includeTeamOps: true,
  });

  // Detect exact Mim-0 stealth/camo queries ("无拟态", "camo0", "迷彩0", "mimetism0") so "拟态" substring never pollutes them!
  const isStrictMim0Query = /^(?:无拟态|没拟态|0拟态|camo\s*0|迷彩\s*0|mimetism\s*0|mim\s*0)$/i.test(raw);

  // Expand Chinese & compact English query into equivalents
  const expandedTerms = new Set();
  if (isStrictMim0Query) {
    expandedTerms.add('mimetism0');
    expandedTerms.add('无拟态');
  } else {
    if (raw) expandedTerms.add(raw);
    if (rawCompact) expandedTerms.add(rawCompact);
    for (const tok of raw.split(/[\s,，/]+/).filter(Boolean)) {
      expandedTerms.add(tok);
      const tokC = compactKey(tok);
      if (tokC) expandedTerms.add(tokC);
      const hasNoMim = /无拟态|没拟态|0拟态|mimetism\s*0|camo\s*0|迷彩\s*0/i.test(tok);
      for (const [zh, en] of SLANG_TO_EN) {
        if (zh === '拟态' && hasNoMim) continue; // Prevent "无拟态" from matching generic "拟态" -> mimetism!
        if (tok.includes(zh) || rawCompact.includes(compactKey(zh))) {
          expandedTerms.add(en);
          expandedTerms.add(compactKey(en));
        }
      }
      for (const dict of [glossary.skills, glossary.equipment, glossary.weapons, glossary.types]) {
        for (const [zh, en] of Object.entries(dict || {})) {
          const zhC = compactKey(zh);
          if (zhC === '拟态' && hasNoMim) continue;
          if ((zhC && tokC.includes(zhC)) || (zhC && zhC.includes(tokC) && tokC.length >= 2)) {
            expandedTerms.add(en.toLowerCase());
            expandedTerms.add(compactKey(en));
          }
        }
      }
    }
  }

  const terms = [...expandedTerms].filter((t) => t.length >= 2);
  const byUnit = new Map();

  for (const o of opts) {
    const f = o.flags;
    if (isStrictMim0Query) {
      const isStealthMim0 = (f.mimetism || 0) === 0 && (f.camo || f.seedEmbryo || f.hiddenDeploy || f.decoy > 0);
      if (!isStealthMim0) continue;
    }
    const extraTags = [];
    if (f.camo) extraTags.push('camouflage camo 迷彩');
    if (f.seedEmbryo) extraTags.push('seed embryo transmutation hatching camo 迷彩 孵卵');
    if (f.camo || f.seedEmbryo || f.hiddenDeploy || f.decoy > 0) {
      if ((f.mimetism || 0) <= -6) extraTags.push('mimetism-6 mim-6 拟态-6');
      else if ((f.mimetism || 0) <= -3) extraTags.push('mimetism-3 mim-3 拟态-3');
      else extraTags.push('mimetism0 mim0 无拟态');
    }
    if (f.minelayer) extraTags.push('minelayer 布雷 地雷');
    if (extractPerimeterDeployables(o).length > 0) extraTags.push('perimeter deployable 警戒 部署物');
    if (f.decoy > 0) extraTags.push(`decoy 诱饵 假标 decoy(${f.decoy})`);
    if (f.holoprojector) extraTags.push('holoprojector holoecho holo 全息 幻影');
    if (f.holomask) extraTags.push('holomask holo 全息伪装 壳子');
    if (f.impersonation) extraTags.push(`impersonation imp 冒充 ${f.impersonation}`);
    if (f.hiddenDeploy) extraTags.push('hidden deployment hd 隐藏部署 桌下');
    if (f.combatJump || f.parachutist) extraTags.push('combat jump parachutist airborne 空降 伞兵');
    if (f.fdInches > 0) extraTags.push(`forward deployment fd+${f.fdInches} 前布`);
    if (f.infiltration) extraTags.push('infiltration 渗透');
    if (f.lt) extraTags.push('lieutenant lt 尉官');
    if (f.coc) extraTags.push('chain of command coc 指挥链');

    const blobRaw = [o.unitName, o.groupName, o.optionName, o.type, ...o.weapons, ...o.skills, ...o.equip, ...extraTags].join(' ');
    const blob = stripDiacritics(blobRaw).toLowerCase();
    const blobCompact = compactKey(blobRaw);

    let score = 0;
    if (!terms.length) {
      score = 1;
    } else {
      const uLower = stripDiacritics(o.unitName).toLowerCase();
      const uCompact = compactKey(o.unitName);
      const oLower = stripDiacritics(`${o.groupName || ''} ${o.optionName || ''}`).toLowerCase();
      const oCompact = compactKey(`${o.groupName || ''} ${o.optionName || ''}`);
      if (rawCompact.length >= 2) {
        if (uCompact === rawCompact) score += 40;
        else if (oCompact === rawCompact) score += 32;
        else if (uCompact.includes(rawCompact) || rawCompact.includes(uCompact) && uCompact.length >= 4) score += 20;
        else if (oCompact.includes(rawCompact)) score += 16;
      }
      for (const t of terms) {
        const tCompact = compactKey(t);
        if (uLower.includes(t) || (tCompact.length >= 2 && uCompact.includes(tCompact))) score += 12;
        else if (oLower.includes(t) || (tCompact.length >= 2 && oCompact.includes(tCompact))) score += 8;
        else if (blob.includes(t) || (tCompact.length >= 2 && blobCompact.includes(tCompact))) score += 3;
      }
    }
    if (score <= 0) continue;

    if (!byUnit.has(o.unitId)) {
      byUnit.set(o.unitId, {
        unitId: o.unitId,
        unitName: o.unitName,
        type: o.type,
        ava: o.ava != null && Number(o.ava) >= 200 ? 'Total' : o.ava,
        stats: o.stats,
        baseSkills: o.baseSkills,
        baseEquip: o.baseEquip,
        markerRoles: new Set(),
        maxMarkersPerCopy: 1,
        bestScore: 0,
        options: [],
      });
    }
    const rec = byUnit.get(o.unitId);
    if (score > rec.bestScore) rec.bestScore = score;
    collectMarkerMeta(rec, f, o);

    const hasCarryMineWeapon = (o.weapons || []).some((w) => /\bmine\b|\bmines\b|cybermine/i.test(w));
    rec.options.push({
      groupId: o.groupId,
      groupName: o.groupName,
      optionId: o.optionId,
      optionName: o.optionName,
      pts: o.pts,
      swc: o.swc,
      weapons: o.weapons,
      skills: o.skills,
      optionSkills: o.optionSkills,
      equip: o.equip,
      flags: o.flags,
      roleTags: buildOptionRoleTags(o),
      isLt: f.lt,
      isMinelayer: f.minelayer,
      canDeployMineAtStart: Boolean(f.minelayer && (f.mines?.length || 0) > 0),
      mineDeployNote: !f.minelayer && hasCarryMineWeapon ? 'Carries Mine weapon only — NO Minelayer (cannot deploy pre-game)' : undefined,
    });
  }

  // If exact/slang/compactKey matching returns hits, OR if this was a strict Mim-0 filter (0 hits = genuine 0 Mim-0 units!), return directly
  if (byUnit.size > 0 || isStrictMim0Query) {
    return [...byUnit.values()]
      .sort((a, b) => b.bestScore - a.bestScore || a.unitName.localeCompare(b.unitName))
      .map((u) => ({
        ...u,
        markerRoles: [...u.markerRoles],
      }));
  }

  // Fallback: pure vector cosine similarity over all units in faction (with full markerRoles/maxMarkersPerCopy!)
  const groupedAll = new Map();
  for (const o of opts) {
    if (!groupedAll.has(o.unitId)) {
      groupedAll.set(o.unitId, {
        unitId: o.unitId,
        unitName: o.unitName,
        type: o.type,
        ava: o.ava != null && Number(o.ava) >= 200 ? 'Total' : o.ava,
        stats: o.stats,
        baseSkills: o.baseSkills,
        baseEquip: o.baseEquip,
        markerRoles: new Set(),
        maxMarkersPerCopy: 1,
        options: [],
        docParts: [o.unitName, o.groupName || '', o.type, ...(o.baseSkills || []), ...(o.baseEquip || [])],
      });
    }
    const g = groupedAll.get(o.unitId);
    collectMarkerMeta(g, o.flags, o);
    const hasCarryMineWeaponFb = (o.weapons || []).some((w) => /\bmine\b|\bmines\b|cybermine/i.test(w));
    g.options.push({
      groupId: o.groupId,
      groupName: o.groupName,
      optionId: o.optionId,
      optionName: o.optionName,
      pts: o.pts,
      swc: o.swc,
      weapons: o.weapons,
      skills: o.skills,
      optionSkills: o.optionSkills,
      equip: o.equip,
      flags: o.flags,
      roleTags: buildOptionRoleTags(o),
      isLt: o.flags.lt,
      isMinelayer: o.flags.minelayer,
      canDeployMineAtStart: Boolean(o.flags.minelayer && (o.flags.mines?.length || 0) > 0),
      mineDeployNote: !o.flags.minelayer && hasCarryMineWeaponFb ? 'Carries Mine weapon only — NO Minelayer (cannot deploy pre-game)' : undefined,
    });
    g.docParts.push(o.optionName, ...(o.weapons || []), ...(o.optionSkills || []), ...(o.equip || []));
  }
  const docs = [...groupedAll.values()].map((u) => ({
    id: u.unitId,
    text: u.docParts.join(' '),
    payload: u,
  }));
  return vectorSearch(docs, raw || query, 10).map((r) => {
    const { docParts, ...clean } = r.payload;
    return {
      ...clean,
      markerRoles: [...clean.markerRoles],
    };
  });
}

/**
 * Build a compact, complete Hidden Threat & Tactical Index of an entire faction
 * filtered by remaining budget/AVA — used by BOTH the Intel Radar UI and DeepSeek!
 */
export function buildFactionTacticalIndex(
  factionData,
  enemyList = null,
  enemyRevealed = [],
  observedOrders = null
) {
  if (!factionData) return null;
  const budget = computeBudgetSnapshot(enemyList, enemyRevealed, factionData, observedOrders);
  const hasList = Boolean(enemyList);
  const opts = flattenFactionOptions(factionData, {
    includeMercs: false,
    includeSpecOps: false,
    includeTeamOps: true,
  });

  const buckets = {
    hiddenDeployment: new Map(),
    camoAndInfil: new Map(),
    minelayers: new Map(),
    decoysAndHolo: new Map(),
    impersonators: new Map(),
    airborne: new Map(),
    deploymentPhaseDrops: new Map(),
  };

  const addTo = (map, o, { ignoreAvaAndBudget = false, extraTag = null } = {}) => {
    const avaRem = getOptionAvaRemaining(o, budget, hasList);
    if (!ignoreAvaAndBudget && hasList && avaRem <= 0) return;
    const fitsDirect =
      ignoreAvaAndBudget || !hasList || (o.pts <= budget.remainingPtsMax && o.swc <= budget.remainingSwcMax + 0.01);
    const fitsOnlyViaHoloMask =
      !fitsDirect &&
      hasList &&
      (budget.holomaskPtsSlackMax > 0 || budget.holomaskSwcSlackMax > 0) &&
      o.pts <= (budget.holomaskAdjustedPtsMax ?? budget.remainingPtsMax) &&
      o.swc <= (budget.holomaskAdjustedSwcMax ?? budget.remainingSwcMax) + 0.01;
    if (!fitsDirect && !fitsOnlyViaHoloMask) return;
    const effExtraTag = extraTag || (fitsOnlyViaHoloMask ? '🎭 via HoloMask budget slack' : null);

    const mapKey = budget?.multiGroupUnitIds?.has?.(o.unitId) ? `${o.unitId}:${o.groupId}` : String(o.unitId);
    const displayName =
      budget?.multiGroupUnitIds?.has?.(o.unitId) && o.optionName && o.optionName !== o.unitName
        ? `${o.unitName} · ${o.optionName}`
        : o.unitName;

    if (!map.has(mapKey)) {
      map.set(mapKey, {
        unitId: o.unitId,
        groupId: o.groupId,
        unitName: displayName,
        type: o.type,
        avaRemaining: avaRem,
        s: o.flags.seedEmbryo ? 2 : (o.stats?.s ?? null),
        minPts: o.pts,
        maxPts: o.pts,
        minSwc: o.swc,
        maxSwc: o.swc,
        tags: new Set(),
        weapons: new Set(),
      });
    }
    const r = map.get(mapKey);
    r.minPts = Math.min(r.minPts, o.pts);
    r.maxPts = Math.max(r.maxPts, o.pts);
    r.minSwc = Math.min(r.minSwc, o.swc);
    r.maxSwc = Math.max(r.maxSwc, o.swc);
    if (o.flags.strategicDeployment) r.tags.add('StrategicDeploy(+4")');
    else if (o.flags.fdInches > 0) r.tags.add(`FD+${o.flags.fdInches}"`);
    if (o.flags.superiorInfil) r.tags.add('Superior Infil');
    else if (o.flags.inferiorInfil) r.tags.add('Inferior Infil');
    else if (o.flags.infiltration) {
      const iExtra = o.flags.infilPh ? `(PH=${o.flags.infilPh})` : o.flags.infilReRoll ? '(ReRoll)' : '';
      r.tags.add(`Infiltration${iExtra}`);
    }
    if (o.flags.camo) r.tags.add(o.flags.camoOneUse ? 'Camo(1Use)' : 'Camo');
    if (o.flags.seedEmbryo) r.tags.add('Hatching(S2)');
    if (o.flags.hiddenDeploy) r.tags.add('HD');
    if (o.flags.camo || o.flags.seedEmbryo || o.flags.hiddenDeploy || o.flags.decoy > 0) {
      if ((o.flags.mimetism || 0) <= -6) r.tags.add('Mim-6');
      else if ((o.flags.mimetism || 0) <= -3) r.tags.add('Mim-3');
      else r.tags.add('Mim-0');
    }
    if (o.flags.minelayer) {
      const mlCnt = o.flags.minelayerCount || 1;
      const mlZoneTag = o.flags.impersonation
        ? 'IMP anywhere outside enemy DZ'
        : o.flags.infiltration
          ? 'Infil Zone'
          : o.flags.fdInches > 0
            ? `0–${12 + o.flags.fdInches}"`
            : 'DZ Only (0–12")';
      const mlPrefix = mlCnt > 1 ? `Minelayer(${mlCnt})` : 'Minelayer';
      if (o.flags.mines?.length) {
        r.tags.add(`${mlPrefix}(${o.flags.mines.join('/')} · Mim-3, ${mlZoneTag})`);
      } else {
        r.tags.add(`${mlPrefix}(${(o.flags.deployables || []).join('/') || 'Deployable'} · Open S1, ${mlZoneTag})`);
      }
    }
    if (o.flags.decoy > 0) r.tags.add(`Decoy(${o.flags.decoy})`);
    if (o.flags.holoprojector) r.tags.add('Holoprojector(3x)');
    if (o.flags.holomask) r.tags.add('HoloMask');
    if (o.flags.impersonation) r.tags.add(o.flags.impersonation);
    if (isDeploymentPhaseCombatJump(o.flags, o.unitId)) r.tags.add('Deploy-Phase CJ (T1 Order)');
    else if (o.flags.combatJump) r.tags.add('Combat Jump');
    else if (o.flags.parachutist) r.tags.add('Parachutist');
    if (o.flags.irregular) r.tags.add('Irregular');
    if (o.flags.tacticalAwareness) r.tags.add('TA+1');
    if (o.flags.impetuous) r.tags.add('Impetuous');
    if (o.flags.strategos) r.tags.add(`Strategos L${o.flags.strategos}`);
    if (o.flags.inspiringLeadership) r.tags.add('InspiringLeadership');
    if (o.flags.gJumper) r.tags.add('G:Jumper');
    if (o.flags.lt) r.tags.add(o.flags.ltExtra ? `Lt(${o.flags.ltExtra})` : 'Lt Option');
    if (o.flags.coc) r.tags.add('CoC');
    if (effExtraTag) r.tags.add(effExtraTag);
    for (const w of pickKeyWeapons(o.weapons, 3)) r.weapons.add(w);
  };

  const visEntries = (enemyList?.entries || []).filter((e) => !e.isPeripheralCompanion);
  const excludedVisibleMinelayers = new Set();

  const isVisibleOnTableWithCompat = (o) => {
    const sameUnitEntries = visEntries.filter((e) => e.unitId === o.unitId);
    if (!sameUnitEntries.length) return { onTable: false, compat: false };
    const compat = sameUnitEntries.some((e) => {
      const canCheck =
        e.matchMethod === 'army_code' ||
        e.matchMethod === 'stat_fingerprint' ||
        e.matchMethod === 'stat_plus_ai' ||
        e.matchMethod === 'deepseek_semantic' ||
        e.hasOpenWeaponsInSource;
      return !canCheck || isOpenSignatureCompatible(e, o);
    });
    return { onTable: true, compat };
  };

  const classifyMinelayerForList = (o) => {
    const isStealthBody =
      o.flags.camo ||
      o.flags.hiddenDeploy ||
      o.flags.holomask ||
      o.flags.holoprojector ||
      o.flags.decoy > 0 ||
      Boolean(o.flags.impersonation) ||
      o.flags.seedEmbryo;
    if (isStealthBody) return { allowed: true, visibleAlready: false };
    if (!hasList) return { allowed: true, visibleAlready: false };
    // Non-stealth Minelayer (e.g. Silver Snake Boarding Shotgun) MUST appear on Courtesy List with compatible weapons!
    const { onTable, compat } = isVisibleOnTableWithCompat(o);
    if (!onTable) return { allowed: false, visibleAlready: false };
    if (!compat) {
      excludedVisibleMinelayers.add(`${o.unitName} (visible weapons exclude Minelayer)`);
      return { allowed: false, visibleAlready: false };
    }
    return { allowed: true, visibleAlready: true };
  };

  for (const o of opts) {
    const f = o.flags;
    if (hasList && isIllegalLoneGJumper(o, opts, enemyList, enemyRevealed)) continue;
    if (f.hiddenDeploy) addTo(buckets.hiddenDeployment, o);
    // When enemy Courtesy List is imported, NEVER leak pure open-info Infiltration units (no Camo/HD/HoloMask/IMP,
    // e.g. OSS Andromeda) into the hidden dark pool — open troopers MUST appear on the Courtesy List!
    const isHiddenCamoOrInfil = hasList
      ? Boolean(f.camo || f.seedEmbryo)
      : Boolean(f.camo || f.seedEmbryo || f.infiltration);
    if (isHiddenCamoOrInfil) addTo(buckets.camoAndInfil, o);
    if (f.minelayer) {
      const mlState = classifyMinelayerForList(o);
      if (mlState.allowed) {
        addTo(buckets.minelayers, o, {
          ignoreAvaAndBudget: mlState.visibleAlready,
          extraTag: mlState.visibleAlready ? 'Visible on table · 0 extra pts' : null,
        });
      }
    }
    if (f.decoy > 0 || f.holoprojector || f.holomask) {
      const isStealthHiddenHolo = Boolean(
        f.camo || f.hiddenDeploy || f.holomask || f.impersonation || f.seedEmbryo || f.combatJump || f.parachutist
      );
      const isVisOpenHolo = hasList && !isStealthHiddenHolo && isVisibleOnTableWithCompat(o).onTable;
      addTo(buckets.decoysAndHolo, o, {
        ignoreAvaAndBudget: isVisOpenHolo,
        extraTag: isVisOpenHolo
          ? 'Visible on table · echoes/decoys active'
          : hasList && !isStealthHiddenHolo
            ? 'Open multi-model shell (not Camo / not off-table)'
            : null,
      });
    }
    if (f.impersonation) addTo(buckets.impersonators, o);
    if (isDeploymentPhaseCombatJump(f, o.unitId)) {
      addTo(buckets.deploymentPhaseDrops, o);
    } else if (f.combatJump || f.parachutist) {
      addTo(buckets.airborne, o);
    }
  }

  const fmt = (map) =>
    [...map.values()]
      .map((r) => ({
        unitId: r.unitId,
        groupId: r.groupId ?? null,
        unitName: r.unitName,
        type: r.type,
        s: r.s,
        avaRemaining: r.avaRemaining,
        ptsRange: r.minPts === r.maxPts ? `${r.minPts}` : `${r.minPts}-${r.maxPts}`,
        swcRange: r.minSwc === r.maxSwc ? `${r.minSwc}` : `${r.minSwc}-${r.maxSwc}`,
        tags: [...r.tags],
        keyWeapons: pickKeyWeapons([...r.weapons], 4),
      }))
      .sort((a, b) => Number(a.ptsRange.split('-')[0]) - Number(b.ptsRange.split('-')[0]));

  return {
    factionId: factionData.id,
    factionName: factionData.name,
    budget: hasList
      ? {
          remainingPts: `${budget.remainingPtsMin}-${budget.remainingPtsMax}`,
          remainingSwc: `${budget.remainingSwcMin}-${budget.remainingSwcMax}`,
          holomaskPtsSlackMax: budget.holomaskPtsSlackMax || 0,
          holomaskAdjustedPtsMax: budget.holomaskAdjustedPtsMax ?? budget.remainingPtsMax,
          holomaskAdjustedSwcMax: budget.holomaskAdjustedSwcMax ?? budget.remainingSwcMax,
          holomaskUnitSummaries: budget.holomaskUnitSummaries || [],
          isOrderPoolObserved: Boolean(budget.isOrderPoolObserved),
          turnObservationMode: budget.turnObservationMode || 'going_first_blind',
          strategosExtraRegular: budget.strategosExtraRegular || 0,
          strategosExtraRegularRange: budget.strategosExtraRegularRange || null,
          orderGapTotal: budget.orderGapTotal,
          orderGapSource: budget.orderGapSource,
          observedTotalOrders: budget.observedTotalOrders,
          observedG1: budget.observedG1,
          observedG2: budget.observedG2,
          observedIrregular: budget.observedIrregular,
          observedLtOrders: budget.observedLtOrders,
          observedTacAware: budget.observedTacAware,
          observedImpetuous: budget.observedImpetuous,
          visibleCount: budget.visibleCount,
          visibleOrderGeneratingCount: budget.visibleOrderGeneratingCount,
          visibleNonOrderPeripheralCount: budget.visibleNonOrderPeripheralCount || 0,
          visibleRegularCount: budget.visibleRegularCount,
          visibleIrregularCount: budget.visibleIrregularCount,
          visibleTacAwareCount: budget.visibleTacAwareCount,
          visibleImpetuousCount: budget.visibleImpetuousCount,
          itsSlotsRemaining: budget.itsSlotsRemaining,
          specialOrderInsights: budget.specialOrderInsights,
          groupGaps: budget.groupGaps,
          deploymentPhaseDropUnits: budget.deploymentPhaseDropUnits,
          lockedLtUnit: budget.lockedLtUnit,
        }
      : null,
    hiddenDeployment: fmt(buckets.hiddenDeployment),
    camoAndInfil: fmt(buckets.camoAndInfil),
    minelayers: fmt(buckets.minelayers),
    excludedVisibleMinelayers: [...excludedVisibleMinelayers],
    decoysAndHolo: fmt(buckets.decoysAndHolo),
    impersonators: fmt(buckets.impersonators),
    airborne: fmt(buckets.airborne),
    deploymentPhaseDrops: fmt(buckets.deploymentPhaseDrops),
  };
}

export const HARNESS_TOOL_SCHEMAS = [
  {
    type: 'function',
    function: {
      name: 'get_match_overview',
      description: 'Read live match state: both factions, ITS18 mission, enemy visible units, revealed mid-game troopers, remaining hidden PTS/SWC, and order gaps.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyze_enemy_lieutenants',
      description: 'Deterministically deduce enemy Lieutenant candidates (weapon lock/exclusion, Shell Game count, SWC bounds, stealth/HoloMask Lts, CoC/HoloMask/Counterintelligence/NCO alerts). Set target="my_self_audit" to audit the player\'s own list from an opponent\'s perspective.',
      parameters: {
        type: 'object',
        properties: {
          target: {
            type: 'string',
            enum: ['enemy', 'my_self_audit'],
            description: 'Defaults to "enemy". Use "my_self_audit" to audit the player\'s own list.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'solve_marker_or_zone',
      description: 'Deterministically solve marker(s) by deployment zone, marker type, silhouette, Discover Mimetism mod, marker count, 8" ZoC proximity, and remaining PTS/SWC/AVA. Returns marker nature diagnosis, multi-marker combinations, direct unit candidates, boundary tolerances, faction extra possibilities, and player counter-tools. Always pass accurate clusterCount when multiple markers are mentioned!',
      parameters: {
        type: 'object',
        properties: {
          zone: {
            type: 'string',
            enum: ['dz', 'fd4', 'fd8', 'mid_own', 'outside_dz', 'enemy_half', 'airborne', 'any'],
            description: 'dz=0-12" (enemy DZ), fd4=12-16" (FD+4 strip, incl. pulled-back FD+8/own-half Infil), fd8=16-20" (FD+8 strip, incl. own-half Infil), mid_own=20-24" (own-half Infiltration), outside_dz=12-24" (wide midfield), enemy_half=>24" (crossed midline), airborne=Parachutist/Combat Jump, any=0-48" whole table.',
          },
          markerType: {
            type: 'string',
            enum: ['camo', 'decoy', 'perimeter', 'hd', 'holo', 'imp', 'airborne', 'any'],
            description: 'camo=Camo marker, decoy=Decoy (open or Camo), perimeter=Open S1 deployables (MadTrap/CrazyKoala/WildParrot/Repeater/Turret), hd=Hidden Deployment, holo=Holoprojector/HoloMask, imp=Impersonation, airborne=AD, any=unrestricted.',
          },
          silhouette: {
            type: 'integer',
            description: 'Silhouette value S (0-8; Mines in Camo state & Hatching markers are S2; MadTrap/Koala are S1; Long Ya S3; Sphinx S6; Cutters S7). Default 2 for standard Camo markers; omit/null if mixed or unknown.',
          },
          mimetism: {
            type: 'integer',
            enum: [0, -3, -6],
            description: 'Optional Discover Mimetism modifier: 0 (100% eliminates -3 Mines!), -3 (includes -3 bodies/decoys and all Mines), -6 (100% eliminates Mines, locks heavy stealth). Omit if unknown.',
          },
          clusterCount: {
            type: 'integer',
            description: 'Total marker count observed (1-24). Critical for multi-marker combo solver (e.g. 4 markers -> bodies + Minelayer/Decoy skeletons).',
          },
          proximityMode: {
            type: 'string',
            enum: ['unknown', 'clustered', 'dispersed'],
            description: '8" ZoC spacing between markers: unknown (real-table default when unmeasured), clustered (<8" tight cluster — allows Mines/Decoys AND independent stacked bodies), dispersed (>8" confirmed far apart — excludes same-trooper body+mine/decoy pairings).',
          },
          respectBudget: {
            type: 'boolean',
            description: 'Filter by remaining enemy PTS/SWC/AVA (default true).',
          },
        },
        required: ['zone'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_faction_tactical_index',
      description: 'Fetch the complete budget- & AVA-filtered stealth/hidden threat index for the opponent faction (HD, Camo, Minelayer, Decoy/Holo, IMP, Deployment-Phase Drops, Airborne).',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'lookup_faction_unit',
      description: 'Search enemy (or any specified) faction for units, weapons, skills, or stealth tricks (e.g. "Minelayer", "Decoy", "Razor", "MSV", "Fiday"), returning exact profiles and max markers per copy.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Unit name, weapon, skill, or trick keyword.',
          },
          factionQuery: {
            type: 'string',
            description: 'Optional faction/sectorial name or ID; defaults to current opponent faction.',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_n5_rules_and_its18',
      description: 'Search built-in offline Infinity N5.3 rules reference and ITS Season 18 (Overheat) 20 tournament missions.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Rule or mission keyword (e.g. "Discover", "Minelayer", "Double Bind", "N5.3").',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_infinity_wiki_live',
      description: 'Query official Infinity Wiki (infinitythewiki.com) live when an obscure N5 skill or edge-case interaction is not covered in the local quick reference.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Official English Infinity rule or skill name.',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'record_enemy_reveal',
      description: 'Log, refine, or undo an enemy hidden trooper revealed/dropped/suspected mid-game (supports exact profile, fuzzy PTS/SWC range when weapon is unknown, refining an existing fuzzy entry, and removal) while automatically deducting PTS/SWC/AVA/Order gaps.',
      parameters: {
        type: 'object',
        properties: {
          unitQuery: {
            type: 'string',
            description: 'Official English trooper name (e.g. "FIDAY", "TIGER SOLDIERS", "GUILANG", "MOONRAKERS").',
          },
          loadoutHint: {
            type: 'string',
            description: 'Optional known weapon/skill clue (e.g. "Minelayer", "Spitfire", "MULTI Sniper", "Hacker"). Leave blank for fuzzy range.',
          },
          mode: {
            type: 'string',
            enum: ['auto', 'fuzzy_all', 'update_existing', 'remove'],
            description: 'auto (default): add new copy; fuzzy_all: force full option range; update_existing: refine existing fuzzy entry with newly seen weapon; remove: undo latest entry for this unit.',
          },
          quantity: {
            type: 'integer',
            description: 'Number of copies to record at once (1-4, default 1; e.g. 2 for 2x Netrods).',
          },
          status: {
            type: 'string',
            enum: ['confirmed', 'suspected'],
            description: 'confirmed (default) or suspected (tentative placeholder).',
          },
          offTableAtStart: {
            type: 'boolean',
            description: 'True if unit started off-table in Hidden Deployment or Active-Turn Airborne (0 Turn-1 table Orders); false if revealed from an on-table Camo marker.',
          },
          note: {
            type: 'string',
            description: 'Short note (e.g. "Dropped T1 flank", "Revealed from FD+8 camo").',
          },
        },
        required: ['unitQuery'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_enemy_table_orders',
      description: 'Record opponent\'s observed table Main Orders (Regular + Irregular ONLY — strictly exclude Lt, Tactical Awareness, and Impetuous!) plus any observed special Orders (ltOrders, tacAware, impetuous, irregular). Incrementally merges fields and returns instant special-order deductions.',
      parameters: {
        type: 'object',
        properties: {
          total: {
            type: 'integer',
            description: 'Optional total observed Main Orders (Regular + Irregular ONLY; exclude Lt/TA/Impetuous and off-table HD/AD).',
          },
          g1: { type: 'integer', description: 'Optional Combat Group 1 Main Orders.' },
          g2: { type: 'integer', description: 'Optional Combat Group 2 Main Orders.' },
          irregular: { type: 'integer', description: 'Optional observed Irregular Orders.' },
          ltOrders: { type: 'integer', description: 'Optional observed Lieutenant Orders (0 locks Strategos; 2 locks Lt +1 Order!).' },
          tacAware: { type: 'integer', description: 'Optional observed Tactical Awareness Orders.' },
          impetuous: { type: 'integer', description: 'Optional observed Impetuous Orders.' },
          note: { type: 'string', description: 'Optional brief note.' },
        },
      },
    },
  },
];

async function queryInfinityWikiLive(query) {
  const q = String(query || '').trim();
  if (!q) return { error: 'Search query is empty.' };
  try {
    const searchUrl =
      `https://infinitythewiki.com/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=3&format=json&origin=*`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const resp = await fetch(searchUrl, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!resp.ok) return { error: `Infinity Wiki HTTP ${resp.status}` };
    const data = await resp.json();
    const hits = (data?.query?.search || []).map((s) => ({
      title: s.title,
      snippet: String(s.snippet || '').replace(/<[^>]+>/g, ''),
      url: `https://infinitythewiki.com/${encodeURIComponent(s.title.replace(/\s+/g, '_'))}`,
    }));
    return { source: 'infinitythewiki.com (live)', query: q, results: hits };
  } catch (err) {
    return { error: `Live Wiki lookup timed out or offline: ${err.message}` };
  }
}

export async function executeHarnessTool(name, args = {}, context) {
  const { matchState, onStateMutated } = context;

  const getEnemyFactionData = async () => {
    if (!matchState?.enemyList?.factionId) return null;
    return getFactionData(matchState.enemyList.factionId);
  };

  if (name === 'get_match_overview') {
    const enemyFactionData = await getEnemyFactionData();
    const budget = computeBudgetSnapshot(
      matchState.enemyList,
      matchState.enemyRevealed,
      enemyFactionData,
      matchState.enemyObservedOrders
    );
    return {
      mission: matchState.missionName || 'No ITS18 mission selected',
      myList: matchState.myList
        ? {
            faction: matchState.myList.factionName,
            maxPoints: matchState.myList.maxPoints,
            unitCount: matchState.myList.entries.filter((e) => !e.isPeripheralCompanion).length,
            units: matchState.myList.entries
              .filter((e) => !e.isPeripheralCompanion)
              .map((e) => `${e.unitName} (${e.pts}pt/${e.swc}swc)`),
          }
        : null,
      enemyList: matchState.enemyList
        ? {
            faction: matchState.enemyList.factionName,
            listType: matchState.enemyList.listType,
            maxPoints: matchState.enemyList.maxPoints,
            observedOrders: matchState.enemyObservedOrders || null,
            visibleUnits: matchState.enemyList.entries
              .filter((e) => !e.isPeripheralCompanion)
              .map((e) => `G${e.groupNo}: ${e.unitName}${e.ptsVisibleInSource ? ` (${e.pts}pt/${e.swc}swc)` : ''}`),
            revealedMidGame: (matchState.enemyRevealed || []).map((r) => `${r.unitName} (${r.pts}pt/${r.swc}swc) ${r.note || ''}`),
            budget,
          }
        : null,
    };
  }

  if (name === 'analyze_enemy_lieutenants') {
    const isSelf = args.target === 'my_self_audit';
    const targetList = isSelf ? matchState.myList : matchState.enemyList;
    if (!targetList?.factionId) {
      return { error: isSelf ? 'Your own army list is not loaded yet.' : 'No opponent Courtesy List or faction selected yet.' };
    }
    const fdata = await getFactionData(targetList.factionId);
    return analyzeLieutenants(
      targetList,
      fdata,
      isSelf ? [] : matchState.enemyRevealed,
      {
        simulateCourtesy: isSelf || targetList.listType === 'courtesy',
        stripPrivateUnits: isSelf,
        observedOrders: isSelf ? null : matchState.enemyObservedOrders,
      }
    );
  }

  if (name === 'solve_marker_or_zone') {
    const enemyFactionData = await getEnemyFactionData();
    if (!enemyFactionData) {
      return { error: 'No opponent Courtesy List or faction selected yet. Import a roster or pick a faction on the Import tab.' };
    }
    const res = solveMarkerQuery({
      enemyFactionData,
      enemyList: matchState.enemyList,
      enemyRevealed: matchState.enemyRevealed,
      observedOrders: matchState.enemyObservedOrders,
      myList: matchState.myList,
      zone: args.zone || 'fd8',
      markerType: args.markerType || 'camo',
      silhouette: args.silhouette != null ? Number(args.silhouette) : null,
      mimetism: args.mimetism != null ? Number(args.mimetism) : null,
      clusterCount: args.clusterCount ? Number(args.clusterCount) : 1,
      proximityMode: args.proximityMode || 'unknown',
      respectBudget: args.respectBudget !== false,
    });
    return {
      factionName: res.factionName,
      query: res.query,
      budget: res.budget
        ? {
            remainingPts: `${res.budget.remainingPtsMin}-${res.budget.remainingPtsMax}`,
            remainingSwc: `${res.budget.remainingSwcMin}-${res.budget.remainingSwcMax}`,
            holomaskPtsSlackMax: res.budget.holomaskPtsSlackMax || 0,
            holomaskAdjustedPtsMax: res.budget.holomaskAdjustedPtsMax ?? res.budget.remainingPtsMax,
            turnObservationMode: res.budget.turnObservationMode || 'going_first_blind',
            orderGapTotal: res.budget.orderGapTotal,
            observedTotalOrders: res.budget.observedTotalOrders,
            itsSlotsRemaining: res.budget.itsSlotsRemaining,
            groupGaps: res.budget.groupGaps,
            deploymentPhaseDropUnits: res.budget.deploymentPhaseDropUnits,
          }
        : null,
      natureDiagnosis: res.natureDiagnosis,
      multiMarkerCombos: res.multiMarkerCombos,
      directCandidates: res.directCandidates.slice(0, 15).map((u) => ({
        unitName: u.unitName,
        type: u.type,
        s: u.s,
        ava: u.ava,
        avaRemaining: u.avaRemaining,
        maxMarkersPerCopy: u.maxMarkersPerCopy,
        ptsRange: u.ptsRange,
        swcRange: u.swcRange,
        tags: u.tags,
        threatBadges: u.threatBadges,
        keyWeapons: u.keyWeapons,
        loadouts: (u.options || []).slice(0, 6).map((o) => {
          const perOptTags = [...new Set([...(o.tags || []), ...(o.isLt ? ['Lt'] : [])])];
          return `${o.pts}pt/${o.swc}swc: ${(o.weapons || []).slice(0, 3).join(', ')}${perOptTags.length ? ` [${perOptTags.join(', ')}]` : ''}`;
        }),
      })),
      overBudgetCandidates: res.overBudgetCandidates.slice(0, 8).map((u) => ({
        unitName: u.unitName,
        ptsRange: u.ptsRange,
        swcRange: u.swcRange,
        tags: u.tags,
      })),
      adjacentZoneNote: res.adjacentZoneNote,
      adjacentZoneCandidates: res.adjacentZoneCandidates.slice(0, 8).map((u) => ({
        unitName: u.unitName,
        ptsRange: u.ptsRange,
        swcRange: u.swcRange,
        tags: u.tags,
      })),
      extraPossibilities: res.extraPossibilities.map((ep) => ({
        category: ep.category,
        priority: ep.priority,
        headline: ep.headline,
        items: ep.items.slice(0, 8),
      })),
      myCounters: res.myCounters.slice(0, 8),
    };
  }

  if (name === 'get_faction_tactical_index') {
    const enemyFactionData = await getEnemyFactionData();
    if (!enemyFactionData) return { error: 'No opponent Courtesy List or faction selected yet.' };
    return buildFactionTacticalIndex(
      enemyFactionData,
      matchState.enemyList,
      matchState.enemyRevealed,
      matchState.enemyObservedOrders
    );
  }

  if (name === 'lookup_faction_unit') {
    let fdata = null;
    if (args.factionQuery) {
      const fmeta = await resolveFaction(args.factionQuery);
      if (fmeta) fdata = await getFactionData(fmeta.id);
    } else {
      fdata = await getEnemyFactionData();
    }
    if (!fdata) return { error: 'No faction specified and no opponent list loaded.' };
    const units = await searchFactionUnits(fdata, args.query || '');
    return {
      faction: fdata.name,
      query: args.query,
      matchCount: units.length,
      units: units.slice(0, 12),
    };
  }

  if (name === 'search_n5_rules_and_its18') {
    return searchRulesAndMissions(args.query || '', 5);
  }

  if (name === 'search_infinity_wiki_live') {
    return queryInfinityWikiLive(args.query || '');
  }

  if (name === 'record_enemy_reveal') {
    const enemyFactionData = await getEnemyFactionData();
    if (!enemyFactionData) return { error: 'No opponent Courtesy List loaded yet.' };
    const hits = await searchFactionUnits(enemyFactionData, args.unitQuery || '');
    if (!hits.length) {
      return { error: `No matching trooper found in ${enemyFactionData.name} for "${args.unitQuery}".` };
    }
    const u = hits[0];
    const mode = args.mode || 'auto';
    const status = args.status === 'suspected' ? 'suspected' : 'confirmed';

    // Handle undo / remove via chat
    if (mode === 'remove') {
      const list = [...(matchState.enemyRevealed || [])];
      let rmIdx = -1;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].unitId === u.unitId) {
          rmIdx = i;
          break;
        }
      }
      if (rmIdx < 0) {
        return { error: `${u.unitName} is not in the revealed mid-game log.` };
      }
      const [removed] = list.splice(rmIdx, 1);
      matchState.enemyRevealed = list;
      if (typeof onStateMutated === 'function') onStateMutated();
      const newBudget = computeBudgetSnapshot(
        matchState.enemyList,
        matchState.enemyRevealed,
        enemyFactionData,
        matchState.enemyObservedOrders
      );
      return {
        removed,
        updatedBudget: {
          remainingPts: `${newBudget.remainingPtsMin}-${newBudget.remainingPtsMax}`,
          remainingSwc: `${newBudget.remainingSwcMin}-${newBudget.remainingSwcMax}`,
          orderGapTotal: newBudget.orderGapTotal,
          itsSlotsRemaining: newBudget.itsSlotsRemaining,
        },
      };
    }

    const allOpts = u.options || [];
    const allPtsMin = Math.min(...allOpts.map((o) => o.pts));
    const allPtsMax = Math.max(...allOpts.map((o) => o.pts));
    const allSwcMin = Math.min(...allOpts.map((o) => o.swc));
    const allSwcMax = Math.max(...allOpts.map((o) => o.swc));

    // Match optional loadout clue — prevent unitName self-collision (e.g. "COMBINED ARMY TEAM-OPS" matching /combi/i
    // or "LIEUTENANT STEPHEN RAO" matching /lieutenant/i) by stripping unitName words from inline unitQuery clues!
    const allSkillText = (o) => [...(o.skills || []), ...(o.optionSkills || []), ...(o.equip || [])].join(' ');
    const LOADOUT_PATTERNS = [
      { re: /madtrap|狂怒捕手|疯夹/i, test: (o) => (o.weapons || []).some((w) => /madtrap/i.test(w)) || /madtrap/i.test(allSkillText(o)) },
      { re: /koala|考拉/i, test: (o) => (o.weapons || []).some((w) => /koala/i.test(w)) || /koala/i.test(allSkillText(o)) },
      { re: /布雷|minelayer/i, test: (o) => o.isMinelayer || o.flags?.minelayer },
      { re: /带雷|地雷|\bmine\b/i, test: (o) => o.flags?.minelayer || (o.flags?.mines?.length || 0) > 0 || (o.weapons || []).some((w) => /mine/i.test(w)) },
      { re: /尉官|\blt\b|lieutenant/i, test: (o) => o.isLt || o.flags?.lt },
      { re: /指挥链|\bcoc\b|chain of command/i, test: (o) => o.flags?.coc },
      { re: /伞降|伞兵|parachutist/i, test: (o) => o.flags?.parachutist },
      { re: /突降|空降|combat\s*jump/i, test: (o) => o.flags?.combatJump || o.flags?.parachutist },
      { re: /杀手黑客|\bkhd\b|killer hacker/i, test: (o) => /killer hacker/i.test(allSkillText(o)) },
      { re: /升级黑客|\bhd\+|hacking device plus/i, test: (o) => /hacking device plus/i.test(allSkillText(o)) },
      { re: /进化黑客|\bevo\b/i, test: (o) => /evo hacking/i.test(allSkillText(o)) },
      { re: /黑客|hacker/i, test: (o) => o.flags?.hacker },
      { re: /工程|engineer/i, test: (o) => /engineer/i.test(allSkillText(o)) },
      { re: /军医|paramedic/i, test: (o) => /paramedic/i.test(allSkillText(o)) },
      { re: /医生|doctor/i, test: (o) => /doctor/i.test(allSkillText(o)) },
      { re: /观测|forward observer|\bfo\b/i, test: (o) => /forward observer/i.test(allSkillText(o)) },
      { re: /导弹|missile/i, test: (o) => (o.weapons || []).some((w) => /missile/i.test(w)) },
      { re: /狙击|狙|sniper/i, test: (o) => (o.weapons || []).some((w) => /sniper/i.test(w)) },
      { re: /吐火|速射|spitfire/i, test: (o) => (o.weapons || []).some((w) => /spitfire/i.test(w)) },
      { re: /重机枪|\bhmg\b|heavy machine gun/i, test: (o) => (o.weapons || []).some((w) => /heavy machine gun/i.test(w)) },
      { re: /霰弹|shotgun/i, test: (o) => (o.weapons || []).some((w) => /shotgun/i.test(w)) },
      { re: /冲锋枪|\bsmg\b|submachine/i, test: (o) => (o.weapons || []).some((w) => /submachine/i.test(w)) },
      { re: /射手|marksman/i, test: (o) => (o.weapons || []).some((w) => /marksman/i.test(w)) },
      { re: /火箭|rocket|panzerfaust/i, test: (o) => (o.weapons || []).some((w) => /rocket|panzerfaust|flammenspeer/i.test(w)) },
      { re: /重喷|heavy flamethrower/i, test: (o) => (o.weapons || []).some((w) => /heavy flamethrower/i.test(w)) },
      { re: /喷火|flamethrower/i, test: (o) => (o.weapons || []).some((w) => /flamethrower/i.test(w)) },
      { re: /链步枪|chain rifle/i, test: (o) => (o.weapons || []).some((w) => /chain rifle/i.test(w)) },
      { re: /电浆|plasma/i, test: (o) => (o.weapons || []).some((w) => /plasma/i.test(w)) },
      { re: /病毒|viral/i, test: (o) => (o.weapons || []).some((w) => /viral/i.test(w)) },
      { re: /dazer/i, test: (o) => /dazer/i.test(allSkillText(o) + ' ' + (o.weapons || []).join(' ')) },
      { re: /multi\s*rifle|多用途步枪/i, test: (o) => (o.weapons || []).some((w) => /multi rifle/i.test(w)) },
      { re: /\bcombi\b|组合步枪/i, test: (o) => (o.weapons || []).some((w) => /combi/i.test(w)) },
      { re: /red fury|红怒/i, test: (o) => (o.weapons || []).some((w) => /red fury/i.test(w)) },
      { re: /mk12/i, test: (o) => (o.weapons || []).some((w) => /mk12/i.test(w)) },
    ];

    // Strip unitName words from inline unitQuery before applying loadout patterns (prevents self-collision!)
    const uNameWords = new Set(
      stripDiacritics(u.unitName)
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 2)
    );
    const extraFromQuery = stripDiacritics(args.unitQuery || '')
      .split(/\s+/)
      .filter((tok) => {
        const cleanTok = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
        return !cleanTok || !uNameWords.has(cleanTok);
      })
      .join(' ');
    const hintStr = `${args.loadoutHint || ''} ${extraFromQuery}`.trim();
    const rawQueryCompact = compactKey(`${args.unitQuery || ''} ${args.loadoutHint || ''}`);
    let matchedOpts = allOpts;

    if (mode !== 'fuzzy_all') {
      // 0. Exact group/option name match (e.g., "Proxy Mk.1" / "proxymk2" on multi-group units!)
      let narrowedByGroup = false;
      const distinctOptNames = new Set(allOpts.map((o) => compactKey(o.groupName || o.optionName)));
      if (distinctOptNames.size > 1 && rawQueryCompact.length >= 4) {
        const grpMatches = allOpts.filter((o) => {
          const ok1 = compactKey(o.groupName);
          const ok2 = compactKey(o.optionName);
          return (
            (ok1.length >= 4 && rawQueryCompact.includes(ok1)) ||
            (ok2.length >= 4 && rawQueryCompact.includes(ok2))
          );
        });
        if (grpMatches.length > 0 && grpMatches.length < allOpts.length) {
          matchedOpts = grpMatches;
          narrowedByGroup = true;
        }
      }

      const triggered = LOADOUT_PATTERNS.filter((p) => p.re.test(hintStr));
      if (triggered.length > 0) {
        const narrowed = matchedOpts.filter((o) => triggered.every((p) => p.test(o)));
        if (narrowed.length > 0) {
          matchedOpts = narrowed;
        } else {
          const anyNarrow = matchedOpts.filter((o) => triggered.some((p) => p.test(o)));
          if (anyNarrow.length > 0) matchedOpts = anyNarrow;
        }
      }

      // Also apply direct compactKey text match when loadoutHint contains unpatterned terms (combine, don't skip!)
      if (args.loadoutHint && args.loadoutHint.trim()) {
        const hintCompact = compactKey(args.loadoutHint);
        if (hintCompact.length >= 2) {
          const direct = matchedOpts.filter((o) =>
            compactKey(`${o.groupName || ''} ${o.optionName} ${(o.weapons || []).join(' ')} ${allSkillText(o)}`).includes(
              hintCompact
            )
          );
          if (direct.length > 0) matchedOpts = direct;
        }
      }

      // If STILL completely unnarrowed (no group match, no patterns, no text hint) -> narrow to hidden/stealth/airborne profiles
      if (!narrowedByGroup && triggered.length === 0 && !(args.loadoutHint && args.loadoutHint.trim())) {
        const isHiddenOpt = (o) =>
          Boolean(
            o.flags?.camo ||
            o.flags?.hiddenDeploy ||
            o.flags?.combatJump ||
            o.flags?.parachutist ||
            o.flags?.holomask ||
            o.flags?.holoprojector ||
            o.flags?.impersonation ||
            o.flags?.seedEmbryo
          );
        const hiddenOpts = matchedOpts.filter(isHiddenOpt);
        if (hiddenOpts.length > 0) {
          matchedOpts = hiddenOpts;
        }
      }
    }

    // AVA cap warning check (if adding a new copy exceeds unit/group AVA)
    let avaWarning = null;
    if (mode !== 'update_existing' && matchState.enemyList) {
      const curBudget = computeBudgetSnapshot(
        matchState.enemyList,
        matchState.enemyRevealed,
        enemyFactionData,
        matchState.enemyObservedOrders
      );
      const repForAva = matchedOpts[0];
      const avaRemBefore = getOptionAvaRemaining(
        { unitId: u.unitId, groupId: repForAva?.groupId, ava: u.ava === 'Total' ? 255 : u.ava },
        curBudget,
        true
      );
      if (avaRemBefore <= 0) {
        avaWarning = `⚠️ Note: ${u.unitName} has 0 remaining AVA (check for duplicates or use mode="update_existing" to refine an existing entry).`;
      }
    }

    const ptsMin = Math.min(...matchedOpts.map((o) => o.pts));
    const ptsMax = Math.max(...matchedOpts.map((o) => o.pts));
    const swcMin = Math.min(...matchedOpts.map((o) => o.swc));
    const swcMax = Math.max(...matchedOpts.map((o) => o.swc));
    const isFuzzy = matchedOpts.length > 1 && (ptsMin !== ptsMax || swcMin !== swcMax || !args.loadoutHint);

    // Off-table at Turn-1 start check (Active-Turn Airborne / HD did NOT generate Turn-1 table orders;
    // Deployment-phase Combat Jump beacons like Netrods / Ímetron land BEFORE Turn 1 and DO generate orders!)
    const noteText = `${args.note || ''} ${hintStr}`;
    const allDeploymentPhaseDrop = matchedOpts.every((o) => isDeploymentPhaseCombatJump(o.flags, o.unitId));
    const allAirborne =
      !allDeploymentPhaseDrop &&
      matchedOpts.every((o) => (o.flags?.combatJump && !isDeploymentPhaseCombatJump(o.flags, o.unitId)) || o.flags?.parachutist);
    const allHdOnly = matchedOpts.every((o) => o.flags?.hiddenDeploy && !o.flags?.camo);
    const explicitOffTable = /off[- ]?table|hidden deployment|\bhd\b|airborne|parachutist|combat jump|dropped|drop troop|桌下|隐藏部署|破隐|空降|伞降|跳下来/i.test(noteText);
    const offTableAtStart =
      args.offTableAtStart != null
        ? Boolean(args.offTableAtStart) && !allDeploymentPhaseDrop
        : !allDeploymentPhaseDrop &&
          (allAirborne ||
            allHdOnly ||
            (explicitOffTable &&
              matchedOpts.some(
                (o) =>
                  o.flags?.hiddenDeploy ||
                  (o.flags?.combatJump && !isDeploymentPhaseCombatJump(o.flags, o.unitId)) ||
                  o.flags?.parachutist
              )));

    const repOpt = matchedOpts[0];
    // For fuzzy reveals across options with different stealth/order flags (e.g. Agêma Opt 1 HD vs Opt 3 Camo+Decoy),
    // only mark boolean flags true if ALL matched options agree!
    const effectiveFlags = isFuzzy
      ? {
          ...(repOpt.flags || {}),
          hiddenDeploy: matchedOpts.every((o) => o.flags?.hiddenDeploy),
          camo: matchedOpts.every((o) => o.flags?.camo),
          combatJump: matchedOpts.every((o) => o.flags?.combatJump),
          deploymentPhaseCombatJump: allDeploymentPhaseDrop,
          parachutist: matchedOpts.every((o) => o.flags?.parachutist),
          irregular: matchedOpts.every((o) => o.flags?.irregular),
          tacticalAwareness: matchedOpts.every((o) => o.flags?.tacticalAwareness),
          impetuous: matchedOpts.every((o) => o.flags?.impetuous),
          holomask: matchedOpts.every((o) => o.flags?.holomask),
          generatesOrder: matchedOpts.some((o) => o.flags?.generatesOrder !== false),
        }
      : repOpt.flags || null;
    const ptsRangeStr = ptsMin === ptsMax ? `${ptsMin}` : `${ptsMin}-${ptsMax}`;
    const swcRangeStr = swcMin === swcMax ? `${swcMin}` : `${swcMin}-${swcMax}`;
    const replacesVisibleShell = Boolean(
      matchState.enemyList?.listType === 'courtesy' && effectiveFlags?.holomask && !offTableAtStart
    );

    const revealItem = {
      id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      unitId: u.unitId,
      unitName: u.unitName,
      s: u.stats?.s ?? null,
      groupId: isFuzzy ? null : repOpt.groupId,
      optionId: isFuzzy ? null : repOpt.optionId,
      optionName: isFuzzy
        ? `Fuzzy range (${matchedOpts.length} loadouts: ${ptsRangeStr}pt / ${swcRangeStr}swc)`
        : `${repOpt.optionName} (${(repOpt.weapons || []).slice(0, 2).join(', ')})`,
      isFuzzy,
      status,
      pts: ptsMin,
      ptsMin,
      ptsMax,
      swc: swcMin,
      swcMin,
      swcMax,
      matchedOptionCount: matchedOpts.length,
      offTableAtStart,
      replacesVisibleShell,
      flags: effectiveFlags,
      note: args.note || (status === 'suspected' ? 'Tentative placeholder' : ''),
      timestamp: Date.now(),
    };

    const nextRevealed = [...(matchState.enemyRevealed || [])];
    const qty = Math.min(4, Math.max(1, Math.floor(Number(args.quantity) || 1)));
    let actionDone = 'added';
    let distinctCopyNote = null;
    if (mode === 'update_existing') {
      let updIdx = -1;
      for (let i = nextRevealed.length - 1; i >= 0; i--) {
        if (nextRevealed[i].unitId === u.unitId && nextRevealed[i].isFuzzy) {
          updIdx = i;
          break;
        }
      }
      if (updIdx < 0) {
        for (let i = nextRevealed.length - 1; i >= 0; i--) {
          if (nextRevealed[i].unitId === u.unitId) {
            updIdx = i;
            break;
          }
        }
      }
      // Protect distinct deployment copies! If an existing entry was an ON-TABLE Camo copy
      // (`offTableAtStart === false`) and the new reveal jumped out of OFF-TABLE HD/AD (`offTableAtStart === true`)
      // while AVA still allows another copy, NEVER overwrite the on-table copy — add as a distinct 2nd copy!
      let canAddDistinct = false;
      if (updIdx >= 0 && offTableAtStart && !nextRevealed[updIdx].offTableAtStart && matchState.enemyList) {
        const curB = computeBudgetSnapshot(
          matchState.enemyList,
          matchState.enemyRevealed,
          enemyFactionData,
          matchState.enemyObservedOrders
        );
        const avaRemCheck = getOptionAvaRemaining(
          { unitId: u.unitId, groupId: repOpt?.groupId, ava: u.ava === 'Total' ? 255 : u.ava },
          curB,
          true
        );
        if (avaRemCheck > 0) canAddDistinct = true;
      }
      if (updIdx >= 0 && !canAddDistinct) {
        revealItem.id = nextRevealed[updIdx].id;
        nextRevealed[updIdx] = revealItem;
        actionDone = 'updated_existing';
      } else {
        nextRevealed.push(revealItem);
        if (canAddDistinct) {
          actionDone = 'added_distinct_copy';
          distinctCopyNote = `Detected ${u.unitName} emerging from off-table HD/Airborne as a distinct copy from the previously logged on-table Camo marker — preserved both copies!`;
        }
      }
    } else {
      for (let q = 0; q < qty; q++) {
        nextRevealed.push(
          q === 0
            ? revealItem
            : { ...revealItem, id: `rev_${Date.now()}_${q}_${Math.random().toString(36).slice(2, 6)}` }
        );
      }
      if (qty > 1) actionDone = `added_x${qty}`;
    }

    matchState.enemyRevealed = nextRevealed;
    if (typeof onStateMutated === 'function') onStateMutated();

    const newBudget = computeBudgetSnapshot(
      matchState.enemyList,
      matchState.enemyRevealed,
      enemyFactionData,
      matchState.enemyObservedOrders
    );
    return {
      action: actionDone,
      quantity: qty,
      avaWarning,
      distinctCopyNote,
      recorded: {
        unitName: revealItem.unitName,
        isFuzzy: revealItem.isFuzzy,
        status: revealItem.status,
        ptsRange: ptsRangeStr,
        swcRange: swcRangeStr,
        offTableAtStart: revealItem.offTableAtStart,
        replacesVisibleShell: revealItem.replacesVisibleShell,
        shellNote: revealItem.replacesVisibleShell
          ? 'HoloMask true body replaced a visible same-Silhouette shell — consumes 0 extra ITS slots or Orders, and budget slack is automatically freed!'
          : undefined,
        matchedOptions: matchedOpts.slice(0, 8).map((o) => ({
          optionName: o.optionName,
          pts: o.pts,
          swc: o.swc,
          weapons: (o.weapons || []).slice(0, 3),
          skills: o.optionSkills || [],
        })),
      },
      allUnitOptionsRange: `${allPtsMin === allPtsMax ? allPtsMin : `${allPtsMin}-${allPtsMax}`} PTS / ${allSwcMin === allSwcMax ? allSwcMin : `${allSwcMin}-${allSwcMax}`} SWC (${allOpts.length} profiles)`,
      updatedBudget: {
        remainingPts: `${newBudget.remainingPtsMin}-${newBudget.remainingPtsMax}`,
        remainingSwc: `${newBudget.remainingSwcMin}-${newBudget.remainingSwcMax}`,
        orderGapTotal: newBudget.orderGapTotal,
        itsSlotsRemaining: newBudget.itsSlotsRemaining,
      },
    };
  }

  if (name === 'set_enemy_table_orders') {
    const enemyFactionData = await getEnemyFactionData();
    const prev = matchState.enemyObservedOrders || {};
    const groupCount = Math.max(1, (matchState.enemyList?.combatGroups || []).length);
    const g1 = args.g1 != null ? Number(args.g1) : (args.total != null ? null : (prev.g1 ?? null));
    const g2 = args.g2 != null ? Number(args.g2) : (args.total != null ? null : (prev.g2 ?? null));
    // Only derive `total` from g1+g2 when BOTH groups are present OR the list only has 1 combat group!
    // Passing only { g1: 10 } on a 2-group list MUST NOT overwrite total to 10 (leaving G2 missing)!
    const canSumGroups = (g1 != null && g2 != null) || (groupCount <= 1 && g1 != null);
    const total =
      args.total != null
        ? Number(args.total)
        : (args.g1 != null || args.g2 != null)
          ? (canSumGroups ? (g1 || 0) + (g2 || 0) : (prev.total ?? null))
          : (prev.total ?? null);
    matchState.enemyObservedOrders = {
      total,
      g1,
      g2,
      irregular: args.irregular != null ? Number(args.irregular) : (prev.irregular ?? null),
      ltOrders: args.ltOrders != null ? Number(args.ltOrders) : (prev.ltOrders ?? null),
      tacAware: args.tacAware != null ? Number(args.tacAware) : (prev.tacAware ?? null),
      impetuous: args.impetuous != null ? Number(args.impetuous) : (prev.impetuous ?? null),
      note: args.note != null ? String(args.note) : (prev.note || ''),
    };
    if (typeof onStateMutated === 'function') onStateMutated();
    const updatedBudget = computeBudgetSnapshot(
      matchState.enemyList,
      matchState.enemyRevealed,
      enemyFactionData,
      matchState.enemyObservedOrders
    );
    const updatedLt =
      enemyFactionData && matchState.enemyList && matchState.enemyObservedOrders.ltOrders != null
        ? analyzeLieutenants(matchState.enemyList, enemyFactionData, matchState.enemyRevealed, {
            simulateCourtesy: matchState.enemyList.listType === 'courtesy',
            observedOrders: matchState.enemyObservedOrders,
          })
        : null;
    const stratExtra = updatedBudget.strategosExtraRegular || 0;
    const visOrdCnt = updatedBudget.visibleOrderGeneratingCount ?? updatedBudget.visibleBaseOrderEstimate ?? 0;
    const revOnCnt = updatedBudget.revealedOnTableCount || 0;
    const orderMathFormula =
      updatedBudget.observedTotalOrders != null
        ? `Observed Main Orders ${updatedBudget.observedTotalOrders} = Visible Order-Generators ${visOrdCnt}${revOnCnt > 0 ? ` + Revealed on-table ${revOnCnt}` : ''}${stratExtra > 0 ? ` + Strategos converted Regular ${stratExtra}` : ''} + Unrevealed hidden body gap ${updatedBudget.orderGapTotal} (NEVER count TA / Impetuous / Lt Orders inside these ${updatedBudget.observedTotalOrders} Main Orders!)`
        : 'Observed total Main Orders not recorded yet';
    return {
      recordedOrders: matchState.enemyObservedOrders,
      updatedOrderAccounting: {
        rule: 'Main Orders count Regular + Irregular ONLY (exclude Lt, TA, Impetuous)',
        orderMathFormula,
        visibleCount: visOrdCnt,
        visibleNonOrderPeripheralCount: updatedBudget.visibleNonOrderPeripheralCount || 0,
        visibleRegularCount: updatedBudget.visibleRegularCount,
        visibleIrregularCount: updatedBudget.visibleIrregularCount,
        visibleTacAwareCount: updatedBudget.visibleTacAwareCount,
        visibleImpetuousCount: updatedBudget.visibleImpetuousCount,
        strategosExtraRegular: stratExtra,
        strategosExtraRegularRange: updatedBudget.strategosExtraRegularRange || null,
        observedTotalOrders: updatedBudget.observedTotalOrders,
        orderGapTotal: updatedBudget.orderGapTotal,
        groupGaps: updatedBudget.groupGaps,
        deploymentPhaseDropUnits: updatedBudget.deploymentPhaseDropUnits,
        itsSlotsRemaining: updatedBudget.itsSlotsRemaining,
        remainingPts: `${updatedBudget.remainingPtsMin}-${updatedBudget.remainingPtsMax}`,
        remainingSwc: `${updatedBudget.remainingSwcMin}-${updatedBudget.remainingSwcMax}`,
        specialOrderInsights: updatedBudget.specialOrderInsights,
        updatedLtCandidates: updatedLt
          ? {
              visible: updatedLt.visibleCandidates.map((c) => `${c.unitName}(${c.tier})`),
              hidden: updatedLt.hiddenCandidates.slice(0, 6).map((h) => `${h.unitName}(${h.minPts}+pt)`),
            }
          : null,
      },
    };
  }

  return { error: `Unknown tool: ${name}` };
}
