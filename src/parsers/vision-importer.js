/**
 * DeepSeek Native Vision & PDF Direct Roster Importer (`deepseek-flash`).
 *
 * Replaces fragile Google ML Kit OCR with direct multimodal recognition:
 *  1. Images / WeChat screenshots / camera photos (1 or multiple):
 *     Sent inline via `image_url` (`detail: "high"`) to `deepseek-flash`.
 *  2. PDFs (both scanned/image-only Chinese PDFs and digital Courtesy/Full PDFs):
 *     - Instant lossless shortcut if an official Corvus Belli Army Code is detected.
 *     - Primary: DeepSeek native Files API (`POST /files`, `purpose: "rich_layout_recognition"`)
 *       + `{"type": "file", "file_id": "..."}` in `chat/completions` (best-effort file cleanup in finally).
 *     - Resilient Fallback: Automatically renders PDF pages to high-res JPEG via vendored `pdf.js`
 *       and sends them via `image_url` (`detail: "high"`) if `/files` fails (e.g., third-party relay/CORS).
 *  3. Stage-2 Deterministic 46-Faction N5.3 DB Alignment:
 *     Converts structured extraction into canonical Infinity cards/lines, runs stat-fingerprint +
 *     weapon/skill/PTS alignment via `parseArmyListInput`, preserves Courtesy List `optionAmbiguous`
 *     bounds & empty hidden Combat Groups, and finishes with 1-shot `semanticAlignParsedList`.
 */

import { getMeta, resolveFaction } from '../data/db.js';
import { decodeArmyCode, extractArmyCodeFromText, looksLikeArmyCode } from './army-code.js';
import { parseArmyListInput, detectFactionFromText } from './list-parser.js';
import { semanticAlignParsedList } from './semantic-aligner.js';
import { extractTextFromPdfFile, renderPdfToImageDataUrls } from './pdf-extract.js';
import {
  callAiChat,
  uploadProviderFile,
  deleteProviderFile,
  getActiveProviderConfig,
  isAiConfigured,
  detectModelCapabilities,
} from '../ai/provider-client.js';

export const VISION_EXTRACTION_SYSTEM_PROMPT = `You are a high-precision visual and PDF layout parser for Infinity N5.3 tabletop army lists (both Full Lists and opponent Courtesy Lists).
Carefully inspect every page and column (including two-column Army PDF layouts), extract every visible unit card and Combat Group Order count, and output ONLY a single valid JSON object (no markdown explanation outside JSON).

Exact JSON schema:
{
  "armyCode": null,
  "factionHint": "Official English faction or sectorial name strictly matching the header/logo (e.g. Ariadna / PanOceania / Yu Jing / White Banner / Haqqislam / Hassassin Bahram / Nomads / Combined Army / ALEPH / O-12 / JSA; null if unclear)",
  "listType": "courtesy or full",
  "maxPoints": 300,
  "maxSwc": 6,
  "declaredPoints": null,
  "declaredSwc": null,
  "combatGroups": [
    {
      "groupNo": 1,
      "declaredRegular": 8,
      "declaredIrregular": 1,
      "declaredImpetuous": 1,
      "declaredLt": null
    }
  ],
  "units": [
    {
      "groupNo": 1,
      "count": 1,
      "zhName": null,
      "enName": "Official English trooper name (e.g. Tankhunter / EPSILON Unit / LAMEDH Rebot; null if unclear — never force the wrong faction name)",
      "optionHint": "Loadout subtitle (e.g. FTO / Forward Observer / Missile Launcher; null if none)",
      "type": "LI / MI / HI / SK / WB / REM / TAG (null if unclear)",
      "stats": {
        "mov": "4-4",
        "cc": "16",
        "bs": "13",
        "ph": "11",
        "wip": "13",
        "arm": "3",
        "bts": "3",
        "w": "1",
        "s": "2"
      },
      "weapons": ["MULTI Sniper Rifle", "Nanopulser"],
      "skills": ["Mimetism (-3)", "Forward Deployment (+8\\")"],
      "equip": ["Multispectral Visor L2"],
      "pts": null,
      "swc": null,
      "isLt": false,
      "isPeripheralCompanion": false
    }
  ]
}

Hard rules:
1. Scan BOTH left and right columns of every Combat Group completely without skipping or duplicating cards.
2. Courtesy List integrity: If unit cards omit PTS/SWC and Lieutenant markings, output "listType": "courtesy" and set every unit's "pts": null, "swc": null, "isLt": false. NEVER guess private PTS, SWC, or Lieutenant!
3. Full List reading: If cards print explicit PTS/SWC (e.g. 27 PTS · 1.5 SWC, or stacked right-edge numbers like 36 / 1.5), copy exact numbers; set "isLt": true ONLY if Lieutenant / LT is printed.
4. Army Code: If a full Corvus Belli base64 Army Code string is printed, copy it verbatim into "armyCode", else null.
5. Order icons: Count Regular (green), Irregular (yellow), Impetuous (red), and Lieutenant (gold) orders next to each GROUP header. Even if a Combat Group has 0 visible models (100% hidden troopers), keep it in combatGroups!
6. Official English weapon/skill/equipment names: Normalize non-English (Spanish/French/German/Chinese) weapon/skill labels into official Corvus Belli English N5 names whenever obvious.
7. Stat lines: Copy all 9 values accurately (MOV CC BS PH WIP ARM BTS VITA/STR/W S); preserve hyphens in MOV (4-4, 6-2, 8-4). If compact screenshot without stats, set "stats": null.
8. Peripheral companions: Set "isPeripheralCompanion": true ONLY for free Peripheral (Synchronized) sub-cards (Siriusbot, Auxbot, Antipode). Paid Peripheral (Servant), Puppetbots, Traktor Muls, and standard REMs must be false!
9. Ignore the trailing WEAPONS CHART / WEAPON TABLE reference pages — NEVER extract weapon chart rows as units!`;

export function parseJsonFromModelText(rawText) {
  const s = String(rawText || '').trim();
  if (!s) throw new Error('AI returned an empty recognition result. Please retry.');

  const fenceMatch = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : s;

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Could not parse AI vision output as JSON. Please retry.');
  }
}

function isValidStatBlock(stats) {
  if (!stats || typeof stats !== 'object') return false;
  const mov = String(stats.mov ?? '').trim();
  if (!/^(?:\d{1,2}\s*[-–—]\s*\d{1,2}|-)$/.test(mov)) return false;
  const nums = [stats.cc, stats.bs, stats.ph, stats.wip, stats.arm, stats.bts, stats.w, stats.s];
  let numericCount = mov === '-' ? 0 : 1;
  for (const v of nums) {
    if (v == null) return false;
    const s = String(v).trim();
    if (/^\d{1,2}$/.test(s)) numericCount++;
    else if (s !== '-') return false;
  }
  return numericCount >= 5;
}

function cleanNumOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cleanStrList(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x) => String(x || '').trim())
    .filter(Boolean);
}

function normalizeExtractedUnits(rawUnits) {
  const expanded = [];
  for (const u of Array.isArray(rawUnits) ? rawUnits : []) {
    if (!u || typeof u !== 'object') continue;
    const count = Math.min(10, Math.max(1, Math.round(Number(u.count) || 1)));
    const groupNo = Math.max(1, Math.min(4, Math.round(Number(u.groupNo) || 1)));
    const zhName = u.zhName ? String(u.zhName).trim() : '';
    const enName = u.enName ? String(u.enName).trim() : '';
    const optionHint = u.optionHint ? String(u.optionHint).trim() : '';
    const type = u.type ? String(u.type).trim().toUpperCase() : '';
    const weapons = cleanStrList(u.weapons);
    const skills = cleanStrList(u.skills);
    const equip = cleanStrList(u.equip);
    const pts = cleanNumOrNull(u.pts);
    const swc = cleanNumOrNull(u.swc);
    const isLt = Boolean(u.isLt);
    const isPeripheralCompanion = Boolean(u.isPeripheralCompanion);
    const hasStats = isValidStatBlock(u.stats);
    const stats = hasStats
      ? {
          mov: String(u.stats.mov).trim().replace(/[–—\s]+/g, '-'),
          cc: String(u.stats.cc).trim(),
          bs: String(u.stats.bs).trim(),
          ph: String(u.stats.ph).trim(),
          wip: String(u.stats.wip).trim(),
          arm: String(u.stats.arm).trim(),
          bts: String(u.stats.bts).trim(),
          w: String(u.stats.w).trim(),
          s: String(u.stats.s).trim(),
        }
      : null;

    if (!zhName && !enName && !stats) continue;

    for (let k = 0; k < count; k++) {
      expanded.push({
        groupNo,
        zhName,
        enName,
        optionHint,
        type,
        stats,
        weapons,
        skills,
        equip,
        pts,
        swc,
        isLt,
        isPeripheralCompanion,
      });
    }
  }
  return expanded;
}

function buildGroupHeaderLines(groupInfo) {
  const out = [`GROUP ${groupInfo.groupNo}`];
  const parts = [];
  if (groupInfo.declaredRegular != null) parts.push(`REGULAR ${groupInfo.declaredRegular}`);
  if (groupInfo.declaredIrregular != null && groupInfo.declaredIrregular > 0) {
    parts.push(`IRREGULAR ${groupInfo.declaredIrregular}`);
  }
  if (groupInfo.declaredImpetuous != null && groupInfo.declaredImpetuous > 0) {
    parts.push(`IMPETUOUS ${groupInfo.declaredImpetuous}`);
  }
  if (groupInfo.declaredLt != null && groupInfo.declaredLt > 0) {
    parts.push(`LIEUTENANT ${groupInfo.declaredLt}`);
  }
  if (parts.length) out.push(parts.join(' · '));
  return out;
}

function formatUnitCardLines(u) {
  let titleLine = u.enName || u.zhName || 'Unknown Unit';
  if (u.type) titleLine += ` / ${u.type}`;

  const lines = [titleLine];
  if (u.stats) {
    lines.push('MOV CC BS PH WIP ARM BTS VITA S');
    lines.push(
      `${u.stats.mov} ${u.stats.cc} ${u.stats.bs} ${u.stats.ph} ${u.stats.wip} ${u.stats.arm} ${u.stats.bts} ${u.stats.w} ${u.stats.s}`
    );
  }
  if (u.zhName && u.enName && u.zhName !== u.enName) {
    lines.push(u.zhName);
  }
  if (u.optionHint) {
    lines.push(u.isLt && !/lieutenant|尉官/i.test(u.optionHint) ? `${u.optionHint} (Lieutenant)` : u.optionHint);
  } else if (u.isLt) {
    lines.push('Lieutenant');
  }
  if (u.pts != null && u.swc != null) {
    lines.push(`${u.pts} PTS · ${u.swc} SWC`);
  }
  if (u.weapons.length) lines.push(`BS Weapons: ${u.weapons.join(', ')}`);
  const mergedSkills = [...u.skills];
  if (u.isPeripheralCompanion && !mergedSkills.some((s) => /synchronized|同步/i.test(s))) {
    mergedSkills.push('Peripheral (Synchronized)');
  }
  if (mergedSkills.length) lines.push(`Special Skills: ${mergedSkills.join(' · ')}`);
  if (u.equip.length) lines.push(`Equipment: ${u.equip.join(' · ')}`);
  return lines;
}

function formatUnitCompactLine(u) {
  const name = u.enName || u.zhName || 'Unknown Unit';
  const details = [];
  if (u.optionHint) details.push(u.optionHint);
  if (u.isLt && !/lieutenant|尉官/i.test(u.optionHint || '')) details.push('Lieutenant');
  if (u.weapons.length) details.push(u.weapons.join(', '));
  if (u.equip.length) details.push(u.equip.join(', '));
  if (u.skills.length) details.push(u.skills.join(', '));

  let line = details.length ? `${name} (${details.join(', ')})` : name;
  if (u.pts != null && u.swc != null) {
    line += ` (${u.swc} | ${u.pts})`;
  }
  return line;
}

/**
 * Format structured DeepSeek Vision JSON into clean canonical Infinity text
 * (also stored into the UI draft box so users can inspect or tweak).
 */
export function formatVisionExtractionToCanonicalText(extracted, { factionNameOverride = '' } = {}) {
  const units = normalizeExtractedUnits(extracted?.units);
  const maxPts = cleanNumOrNull(extracted?.maxPoints) || 300;
  const maxSwc = cleanNumOrNull(extracted?.maxSwc) || Number((maxPts / 50).toFixed(1));
  const headerFaction = factionNameOverride || String(extracted?.factionHint || '').trim() || 'Infinity N5';

  const groupMap = new Map();
  for (const g of Array.isArray(extracted?.combatGroups) ? extracted.combatGroups : []) {
    const gno = Math.max(1, Math.min(4, Math.round(Number(g?.groupNo) || 1)));
    groupMap.set(gno, {
      groupNo: gno,
      declaredRegular: cleanNumOrNull(g?.declaredRegular),
      declaredIrregular: cleanNumOrNull(g?.declaredIrregular),
      declaredImpetuous: cleanNumOrNull(g?.declaredImpetuous),
      declaredLt: cleanNumOrNull(g?.declaredLt),
    });
  }
  for (const u of units) {
    if (!groupMap.has(u.groupNo)) {
      groupMap.set(u.groupNo, {
        groupNo: u.groupNo,
        declaredRegular: null,
        declaredIrregular: null,
        declaredImpetuous: null,
        declaredLt: null,
      });
    }
  }
  if (groupMap.size === 0) {
    groupMap.set(1, {
      groupNo: 1,
      declaredRegular: null,
      declaredIrregular: null,
      declaredImpetuous: null,
      declaredLt: null,
    });
  }

  const sortedGroups = [...groupMap.values()].sort((a, b) => a.groupNo - b.groupNo);
  const lines = [headerFaction, `${maxPts} PTS | ${maxSwc} SWC`, ''];

  for (const g of sortedGroups) {
    lines.push(...buildGroupHeaderLines(g));
    const gUnits = units.filter((u) => u.groupNo === g.groupNo);
    for (const u of gUnits) {
      if (u.stats) {
        lines.push('', ...formatUnitCardLines(u));
      } else {
        lines.push(formatUnitCompactLine(u));
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

/**
 * Deterministically convert DeepSeek Vision JSON into a full native N5.3 `parsedList`,
 * backed by the local 46-faction JSON database + 1-shot `semanticAlignParsedList`.
 */
export async function buildParsedListFromVisionJson(
  extracted,
  {
    overrideFactionId = null,
    maxPointsOverride = null,
    pdfTextHint = '',
    sourceType = 'deepseek_vision',
    settings = null,
    runSemanticAlign = true,
    onProgress = null,
  } = {}
) {
  if (!extracted || typeof extracted !== 'object') {
    throw new Error('Recognition output is empty.');
  }

  // Shortcut: if the PDF/image contained a valid official Corvus Belli Army Code, decode losslessly!
  const rawCode = String(extracted.armyCode || '').trim();
  if (rawCode && looksLikeArmyCode(rawCode)) {
    try {
      const decoded = await decodeArmyCode(rawCode);
      if (decoded?.entries?.length) {
        return {
          parsed: decoded,
          canonicalText: rawCode,
          extracted,
          usedMode: 'army_code',
        };
      }
    } catch {
      // Fall through cleanly to structured unit alignment if Army Code was partially truncated
    }
  }

  const units = normalizeExtractedUnits(extracted.units);
  const effectiveMaxPts = Number(maxPointsOverride || cleanNumOrNull(extracted.maxPoints) || 300);

  // CRITICAL: Distinguish HARD user override (`overrideFactionId`) from SOFT hint (PDF text layer / LLM `factionHint`).
  // Never pass an LLM's guessed `factionHint` as a hard `factionId` override to `parseArmyListInput`,
  // otherwise the deterministic 46-faction stat-fingerprint auto-healer is bypassed!
  const hardOverrideFactionId = overrideFactionId ? Number(overrideFactionId) : null;
  let hintFactionName = '';
  if (hardOverrideFactionId) {
    const meta = await getMeta();
    const fm = (meta?.factions || []).find((f) => f.id === hardOverrideFactionId);
    hintFactionName = fm?.name || '';
  } else {
    // Prefer deterministic vector PDF header faction (e.g., "阿里亚德娜" -> Ariadna) over LLM guess if present
    const pdfFaction = pdfTextHint ? await detectFactionFromText(pdfTextHint) : null;
    const llmFaction = extracted.factionHint ? await resolveFaction(extracted.factionHint) : null;
    hintFactionName = pdfFaction?.name || llmFaction?.name || String(extracted.factionHint || '').trim();
  }

  const statUnits = units.filter((u) => Boolean(u.stats));
  const lineUnits = units.filter((u) => !u.stats);

  // Helper to build a pure stat-card or pure line-based text block so `parseArmyListInput`
  // never skips statless cards when mixed with stat cards.
  const buildSubText = (subset, asCards, factionHeader = hintFactionName) => {
    const hdr = [factionHeader || 'Infinity N5', `${effectiveMaxPts} PTS`, ''];
    const gnos = [...new Set(subset.map((u) => u.groupNo))].sort((a, b) => a - b);
    for (const gno of gnos) {
      const gMeta = (extracted.combatGroups || []).find((g) => Number(g?.groupNo) === gno) || { groupNo: gno };
      hdr.push(
        ...buildGroupHeaderLines({
          groupNo: gno,
          declaredRegular: cleanNumOrNull(gMeta.declaredRegular),
          declaredIrregular: cleanNumOrNull(gMeta.declaredIrregular),
          declaredImpetuous: cleanNumOrNull(gMeta.declaredImpetuous),
          declaredLt: cleanNumOrNull(gMeta.declaredLt),
        })
      );
      for (const u of subset.filter((x) => x.groupNo === gno)) {
        if (asCards) hdr.push('', ...formatUnitCardLines(u));
        else hdr.push(formatUnitCompactLine(u));
      }
      hdr.push('');
    }
    return hdr.join('\n').trim();
  };

  let parsed;
  const orderedSourceUnits = [];
  if (statUnits.length > 0 && lineUnits.length === 0) {
    orderedSourceUnits.push(...[...statUnits].sort((a, b) => a.groupNo - b.groupNo));
    parsed = await parseArmyListInput(buildSubText(statUnits, true), {
      factionId: hardOverrideFactionId,
      maxPointsOverride: effectiveMaxPts,
      sourceType,
    });
  } else if (statUnits.length === 0 && lineUnits.length > 0) {
    orderedSourceUnits.push(...[...lineUnits].sort((a, b) => a.groupNo - b.groupNo));
    parsed = await parseArmyListInput(buildSubText(lineUnits, false), {
      factionId: hardOverrideFactionId,
      maxPointsOverride: effectiveMaxPts,
      sourceType,
    });
  } else if (statUnits.length > 0 && lineUnits.length > 0) {
    // Mixed: parse stat-card units first (gets universal 46-faction stat-fingerprint auto-healing!),
    // then parse line-only units using the verified/healed factionId and merge without losing any card!
    const sortedStat = [...statUnits].sort((a, b) => a.groupNo - b.groupNo);
    const sortedLine = [...lineUnits].sort((a, b) => a.groupNo - b.groupNo);
    parsed = await parseArmyListInput(buildSubText(statUnits, true), {
      factionId: hardOverrideFactionId,
      maxPointsOverride: effectiveMaxPts,
      sourceType,
    });
    const extraParsed = await parseArmyListInput(
      buildSubText(lineUnits, false, parsed.factionName || hintFactionName),
      {
        factionId: parsed.factionId || hardOverrideFactionId,
        maxPointsOverride: effectiveMaxPts,
        sourceType,
      }
    );
    // Attach clean Chinese labels before group-sorting merged entries
    parsed.entries.forEach((e, i) => {
      if (sortedStat[i]?.zhName && /[\u4e00-\u9fff]/.test(sortedStat[i].zhName)) {
        e.zhLabel = sortedStat[i].zhName;
      }
    });
    extraParsed.entries.forEach((e, i) => {
      if (sortedLine[i]?.zhName && /[\u4e00-\u9fff]/.test(sortedLine[i].zhName)) {
        e.zhLabel = sortedLine[i].zhName;
      }
    });
    parsed.entries.push(...extraParsed.entries);
    parsed.entries.sort((a, b) => (a.groupNo || 1) - (b.groupNo || 1));
    parsed.warnings.push(...extraParsed.warnings);
  } else {
    // No units extracted (e.g., faction-only / empty header)
    const fallbackText = formatVisionExtractionToCanonicalText(extracted, {
      factionNameOverride: hintFactionName,
    });
    parsed = await parseArmyListInput(fallbackText, {
      factionId: hardOverrideFactionId,
      maxPointsOverride: effectiveMaxPts,
      sourceType,
    });
  }

  // Generate canonicalText AFTER stat-fingerprint faction verification/self-healing so it reflects the true faction!
  const canonicalText = formatVisionExtractionToCanonicalText(extracted, {
    factionNameOverride: parsed.factionId ? parsed.factionName : hintFactionName,
  });

  // Attach clean Chinese display labels when 1-to-1 aligned
  if (orderedSourceUnits.length === parsed.entries.length) {
    parsed.entries.forEach((e, i) => {
      const zh = orderedSourceUnits[i]?.zhName;
      if (zh && /[\u4e00-\u9fff]/.test(zh)) {
        e.zhLabel = zh;
      }
    });
  }

  // Merge declared group order metadata (including 100%-hidden Combat Groups with 0 visible units!)
  const mergedGroups = new Map();
  for (const g of parsed.combatGroups || []) {
    mergedGroups.set(g.groupNo, { ...g });
  }
  for (const eg of Array.isArray(extracted.combatGroups) ? extracted.combatGroups : []) {
    const gno = Math.max(1, Math.min(4, Math.round(Number(eg?.groupNo) || 1)));
    const reg = cleanNumOrNull(eg?.declaredRegular);
    const irr = cleanNumOrNull(eg?.declaredIrregular);
    const imp = cleanNumOrNull(eg?.declaredImpetuous);
    const lt = cleanNumOrNull(eg?.declaredLt);
    const existing = mergedGroups.get(gno) || {
      groupNo: gno,
      declaredRegular: null,
      declaredIrregular: null,
      declaredImpetuous: null,
      declaredLt: null,
      declaredOrderTotal: null,
      visibleCount: 0,
    };
    if (existing.declaredRegular == null && reg != null) existing.declaredRegular = reg;
    if (existing.declaredIrregular == null && irr != null) existing.declaredIrregular = irr;
    if (existing.declaredImpetuous == null && imp != null) existing.declaredImpetuous = imp;
    if (existing.declaredLt == null && lt != null) existing.declaredLt = lt;
    if (existing.declaredRegular != null || existing.declaredIrregular != null) {
      existing.declaredOrderTotal = (existing.declaredRegular || 0) + (existing.declaredIrregular || 0);
    }
    mergedGroups.set(gno, existing);
  }
  parsed.combatGroups = [...mergedGroups.values()]
    .sort((a, b) => a.groupNo - b.groupNo)
    .map((g) => ({
      ...g,
      visibleCount: parsed.entries.filter((e) => e.groupNo === g.groupNo && !e.isPeripheralCompanion).length,
    }));

  // Stage 2b: 1-shot DeepSeek semantic DB alignment for any unmatched or Courtesy-ambiguous unit
  const needsSemantic = parsed.entries.some(
    (e) => !e.isPeripheralCompanion && (!e.matched || (e.optionAmbiguous && !e.ptsVisibleInSource))
  );
  if (runSemanticAlign && isAiConfigured(settings) && parsed.factionId && needsSemantic) {
    if (typeof onProgress === 'function') {
      onProgress('Aligning ambiguous weapon loadouts against the N5.3 database...');
    }
    try {
      await semanticAlignParsedList(parsed, settings, { forceAll: false });
    } catch (err) {
      console.warn('Vision post-semantic align skipped:', err.message);
    }
  }

  // Tag matched entries clearly for the UI badge while preserving `stat_plus_ai` / `peripheral_fingerprint`
  for (const e of parsed.entries) {
    if (!e.matched || e.isPeripheralCompanion) continue;
    if (e.matchMethod === 'stat_fingerprint' || e.matchMethod === 'stat_near' || e.matchMethod === 'stat_plus_ai') {
      e.matchMethod = 'stat_plus_ai';
    } else if (e.matchMethod !== 'army_code') {
      e.matchMethod = 'deepseek_vision';
    }
  }

  // Recompute clean totals after merge & semantic align
  parsed.estimatedVisiblePoints = parsed.entries.reduce(
    (acc, e) => acc + (e.isPeripheralCompanion ? 0 : (e.pts || 0)),
    0
  );
  parsed.estimatedVisibleSwc = Number(
    parsed.entries
      .reduce((acc, e) => acc + (e.isPeripheralCompanion ? 0 : (e.swc || 0)), 0)
      .toFixed(1)
  );
  if (cleanNumOrNull(extracted.declaredPoints) != null) {
    parsed.declaredPoints = cleanNumOrNull(extracted.declaredPoints);
  }
  if (cleanNumOrNull(extracted.declaredSwc) != null) {
    parsed.declaredSwc = cleanNumOrNull(extracted.declaredSwc);
  }
  if (String(extracted.listType || '').toLowerCase() === 'courtesy' && !parsed.entries.some((e) => e.ptsVisibleInSource)) {
    parsed.listType = 'courtesy';
  }
  parsed.sourceType = sourceType;
  parsed.warnings = parsed.entries
    .filter((e) => !e.matched && !e.isPeripheralCompanion)
    .map((e) => `Unmatched profile: ${e.titleLine || e.rawName}`);

  return {
    parsed,
    canonicalText,
    extracted,
    usedMode: sourceType,
  };
}

async function buildUserPromptText({ overrideFactionId, maxPointsOverride, pdfTextHint, fileName }) {
  const parts = [];
  if (fileName) parts.push(`Filename: ${fileName}`);
  if (overrideFactionId) {
    const meta = await getMeta();
    const fm = (meta?.factions || []).find((f) => f.id === Number(overrideFactionId));
    if (fm) {
      parts.push(`User-selected faction/sectorial: ${fm.name} (align official unit names to this sectorial)`);
    }
  } else if (pdfTextHint && pdfTextHint.trim().length >= 20) {
    const detected = await detectFactionFromText(pdfTextHint);
    if (detected) {
      parts.push(`Detected PDF header faction: ${detected.name} (verify against the visible header/emblem and output official English names)`);
    }
  }
  if (maxPointsOverride) {
    parts.push(`Expected points cap: ${maxPointsOverride} PTS (use the value printed in the document if explicit)`);
  }
  parts.push('Extract every unit card and Combat Group Order count completely (ignoring weapon reference charts) as a single JSON object.');
  if (pdfTextHint && pdfTextHint.trim().length >= 30) {
    parts.push(`\n[PDF text hint for spelling accuracy — trust visual layout for columns & order icons]\n${pdfTextHint.slice(0, 6000)}`);
  }
  return parts.join('\n');
}

/**
 * Import 1 or more images (screenshots / photos / rendered PDF pages)
 * via any connected Vision-capable AI provider (Gemini, OpenRouter, OpenAI, Claude, DeepSeek, Custom).
 */
export async function importImagesWithAi({
  imageDataUrls,
  fileName = 'screenshot.jpg',
  pdfTextHint = '',
  settings,
  overrideFactionId = null,
  maxPointsOverride = null,
  sourceType = 'ai_vision',
  signal = null,
  onProgress = null,
}) {
  const cfg = getActiveProviderConfig(settings);
  if (!isAiConfigured(settings)) {
    throw new Error('No AI provider configured. Connect Gemini (Free Tier), OpenRouter, OpenAI, Claude, or DeepSeek in Settings for image recognition.');
  }
  if (!cfg.supportsVision) {
    throw new Error(`${cfg.preset.name} is currently configured without Vision support. Switch to a vision-capable provider/model (e.g. Gemini 2.5 Flash, GPT-4.1-mini, Claude, or OpenRouter) in Settings.`);
  }
  const urls = (Array.isArray(imageDataUrls) ? imageDataUrls : []).filter(Boolean);
  if (!urls.length) {
    throw new Error('No images supplied for recognition.');
  }

  if (typeof onProgress === 'function') {
    onProgress(`${cfg.preset.shortName} is reading ${urls.length} roster image(s)...`);
  }

  const userText = await buildUserPromptText({
    overrideFactionId,
    maxPointsOverride,
    pdfTextHint,
    fileName,
  });

  const contentBlocks = [
    { type: 'text', text: userText },
    ...urls.map((url) => ({
      type: 'image_url',
      image_url: { url, detail: 'high' },
    })),
  ];

  const res = await callAiChat({
    settings,
    tier: 'none',
    temperature: 0,
    maxTokens: 6144,
    timeoutMs: 95000,
    signal,
    messages: [
      { role: 'system', content: VISION_EXTRACTION_SYSTEM_PROMPT },
      { role: 'user', content: contentBlocks },
    ],
  });

  const extracted = parseJsonFromModelText(res.message.content);
  return buildParsedListFromVisionJson(extracted, {
    overrideFactionId,
    maxPointsOverride,
    pdfTextHint,
    sourceType,
    settings,
    runSemanticAlign: true,
    onProgress,
  });
}

// Backward-compatible alias
export const importImagesWithDeepSeek = importImagesWithAi;

/**
 * Import a PDF file using any configured Vision provider:
 *  1. Instant lossless Army Code check via local pdf.js text extraction.
 *  2. If DeepSeek V4 Flash is active -> uses native DeepSeek Files API (`rich_layout_recognition`).
 *  3. All other providers (Gemini / OpenRouter / OpenAI / Claude / Custom) -> renders high-res
 *     JPEG pages locally with pdf.js and sends standard multimodal vision messages.
 */
export async function importPdfWithAi({
  pdfBlob,
  fileName = 'list.pdf',
  settings,
  overrideFactionId = null,
  maxPointsOverride = null,
  signal = null,
  onProgress = null,
  extractPdfText = extractTextFromPdfFile,
  renderPdfPages = renderPdfToImageDataUrls,
}) {
  const cfg = getActiveProviderConfig(settings);
  if (!isAiConfigured(settings)) {
    throw new Error('No AI provider configured for scanned/vision PDF import.');
  }
  if (!pdfBlob) {
    throw new Error('Missing PDF file.');
  }

  let pdfTextHint = '';
  try {
    if (typeof extractPdfText === 'function') {
      const localRes = await extractPdfText({
        name: fileName,
        arrayBuffer: () => pdfBlob.arrayBuffer(),
      });
      if (localRes?.text) {
        const embedded = extractArmyCodeFromText(localRes.text);
        if (embedded?.code) {
          try {
            const decoded = await decodeArmyCode(embedded.code);
            if (decoded?.entries?.length) {
              return {
                parsed: decoded,
                canonicalText: embedded.code,
                extracted: { armyCode: embedded.code },
                usedMode: 'army_code',
              };
            }
          } catch {
            // Continue to AI vision path
          }
        }
        if (!localRes.isScanned) {
          pdfTextHint = localRes.text;
        }
      }
    }
  } catch {
    // Non-fatal
  }

  const caps = detectModelCapabilities(cfg.provider, cfg.fastModel || cfg.activeModel);

  // Optional DeepSeek V4 native Files API fast-path
  if (caps.supportsDeepSeekFilesApi) {
    let uploadedFileId = null;
    try {
      if (typeof onProgress === 'function') {
        onProgress(`Uploading ${fileName} to DeepSeek native layout recognition...`);
      }
      const uploaded = await uploadProviderFile({
        settings,
        fileBlob: pdfBlob,
        fileName,
        purpose: 'rich_layout_recognition',
        expiresSeconds: 3600,
        signal,
      });
      uploadedFileId = uploaded.id;

      if (typeof onProgress === 'function') {
        onProgress('Reading PDF layout and aligning against N5.3 profiles...');
      }
      const userText = await buildUserPromptText({
        overrideFactionId,
        maxPointsOverride,
        pdfTextHint,
        fileName,
      });

      const res = await callAiChat({
        settings,
        tier: 'none',
        temperature: 0,
        maxTokens: 6144,
        timeoutMs: 110000,
        signal,
        messages: [
          { role: 'system', content: VISION_EXTRACTION_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: userText },
              { type: 'file', file_id: uploadedFileId },
            ],
          },
        ],
      });

      const extracted = parseJsonFromModelText(res.message.content);
      return await buildParsedListFromVisionJson(extracted, {
        overrideFactionId,
        maxPointsOverride,
        pdfTextHint,
        sourceType: 'ai_pdf',
        settings,
        runSemanticAlign: true,
        onProgress,
      });
    } catch (filesErr) {
      if (filesErr?.name === 'AbortError') throw filesErr;
      console.warn('DeepSeek Files API failed, falling back to page-image vision:', filesErr.message);
    } finally {
      if (uploadedFileId) {
        deleteProviderFile({ settings, fileId: uploadedFileId }).catch(() => {});
      }
    }
  }

  // Universal provider-agnostic PDF Vision path: render pages locally via pdf.js -> multimodal images
  if (typeof renderPdfPages !== 'function') {
    throw new Error('PDF page rendering is unavailable in this environment.');
  }
  if (typeof onProgress === 'function') {
    onProgress(`Rendering PDF pages for ${cfg.preset.shortName} Vision...`);
  }
  const rendered = await renderPdfPages(
    { name: fileName, arrayBuffer: () => pdfBlob.arrayBuffer() },
    { maxPages: 6, scale: 2.0, maxDim: 2048, quality: 0.88, onProgress }
  );
  return await importImagesWithAi({
    imageDataUrls: rendered.images,
    fileName,
    pdfTextHint,
    settings,
    overrideFactionId,
    maxPointsOverride,
    sourceType: 'ai_pdf_vision',
    signal,
    onProgress,
  });
}

export const importPdfWithDeepSeek = importPdfWithAi;
