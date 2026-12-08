/**
 * Universal Multi-API Semantic Roster & Option Aligner (works across ALL 46 factions!).
 *
 * When a user imports a messy Courtesy List, screenshot, or shorthand text with
 * ambiguous profiles, sends ONLY unmatched/ambiguous items + canonical N5.3 options
 * in ONE low-cost structured JSON call and validates every returned key strictly
 * against the local database (zero hallucination possible).
 */

import { getFactionData, flattenFactionOptions } from '../data/db.js';
import { callAiChat, isAiConfigured } from '../ai/provider-client.js';

export async function semanticAlignParsedList(parsedList, settings, { forceAll = false } = {}) {
  if (!parsedList?.factionId || !isAiConfigured(settings)) {
    return { updatedCount: 0, parsedList };
  }

  const factionData = await getFactionData(parsedList.factionId);
  const allOptions = flattenFactionOptions(factionData, {
    includeMercs: true,
    includeSpecOps: true,
    includeTeamOps: true,
  });

  const optByKey = new Map();
  const optsByUnit = new Map();
  for (const o of allOptions) {
    optByKey.set(`${o.unitId}:${o.groupId}:${o.optionId}`, o);
    if (!optsByUnit.has(o.unitId)) optsByUnit.set(o.unitId, []);
    optsByUnit.get(o.unitId).push(o);
  }

  const targets = [];
  parsedList.entries.forEach((e, idx) => {
    if (e.isPeripheralCompanion) return;
    if (forceAll || !e.matched || (e.optionAmbiguous && (optsByUnit.get(e.unitId)?.length || 0) > 1)) {
      targets.push({ idx, entry: e });
    }
  });

  if (!targets.length) {
    return { updatedCount: 0, parsedList };
  }

  const needFullRoster = targets.some((t) => !t.entry.matched || t.entry.unitId == null);
  const compactRoster = needFullRoster
    ? (factionData.units || [])
        .filter((u) => !u.isMercs && !u.isSpecOps)
        .map((u) => {
          const g0 = u.groups?.[0];
          const optSample = (g0?.options || [])
            .slice(0, 6)
            .map(
              (o) =>
                `(${u.id}:${g0.id}:${o.id}) ${o.name} [${o.pts}pt/${o.swc}swc] ${o.weapons.slice(0, 4).join(', ')}${o.flags?.lt ? ' [Lt]' : ''}`
            )
            .join(' | ');
          return `Unit ${u.id} ${u.name} (${g0?.type || ''} ${g0?.statFingerprint || ''}): ${optSample}`;
        })
        .join('\n')
    : '';

  const itemDescriptions = targets.map(({ idx, entry }) => {
    const rawSnippet = (entry.rawCardBody || entry.rawName || entry.titleLine || '').slice(0, 320);
    if (entry.matched && entry.unitId != null && optsByUnit.has(entry.unitId)) {
      const unitOpts = optsByUnit.get(entry.unitId).map((o) => ({
        key: `${o.unitId}:${o.groupId}:${o.optionId}`,
        name: o.optionName,
        pts: o.pts,
        swc: o.swc,
        weapons: o.weapons,
        skills: o.optionSkills,
        equip: o.equip,
        isLt: o.flags.lt,
      }));
      return {
        index: idx,
        rawText: rawSnippet,
        lockedUnit: entry.unitName,
        candidateOptions: unitOpts,
      };
    }
    return {
      index: idx,
      rawText: rawSnippet,
      lockedUnit: null,
    };
  });

  const sysPrompt = `You are an Infinity N5.3 army list semantic aligner.
Given ambiguous roster lines/cards and official N5.3 candidate profiles (each identified by "unitId:groupId:optionId"), map every item to the closest matching official key.
Rules:
1. Pick ONLY from provided candidate keys — NEVER invent a key. On a Courtesy List (no Lieutenant marked) where identical weapons exist in both non-Lt and Lt profiles, prefer the non-Lt profile (our deterministic Lieutenant analyzer checks Lt candidates separately).
2. Output ONLY valid JSON in the exact format: {"alignments":[{"index":0,"key":"unitId:groupId:optionId"}]}`;

  const userPayload =
    `Faction: ${factionData.name} (ID ${factionData.id})\n` +
    (compactRoster ? `\n[Faction Unit Pool]\n${compactRoster}\n` : '') +
    `\n[Items To Align]\n${JSON.stringify(itemDescriptions)}`;

  const res = await callAiChat({
    settings,
    tier: 'none',
    temperature: 0,
    maxTokens: 2048,
    messages: [
      { role: 'system', content: sysPrompt },
      { role: 'user', content: userPayload },
    ],
  });

  const rawContent = (res.message.content || '').trim();
  const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return { updatedCount: 0, parsedList };

  let parsedResp;
  try {
    parsedResp = JSON.parse(jsonMatch[0]);
  } catch {
    return { updatedCount: 0, parsedList };
  }

  let updatedCount = 0;
  for (const al of parsedResp.alignments || []) {
    const idx = Number(al.index);
    const opt = optByKey.get(String(al.key || '').trim());
    if (!Number.isInteger(idx) || !opt || !parsedList.entries[idx]) continue;

    const entry = parsedList.entries[idx];
    const hadStatFp = entry.matchMethod === 'stat_fingerprint' || entry.matchMethod === 'stat_near';
    entry.matched = true;
    entry.matchMethod = hadStatFp ? 'stat_plus_ai' : 'deepseek_semantic';
    entry.unitId = opt.unitId;
    entry.groupId = opt.groupId;
    entry.optionId = opt.optionId;
    entry.unitName = opt.unitName;
    entry.optionName = opt.optionName;
    entry.type = opt.type;
    entry.ava = opt.ava;
    entry.stats = opt.stats;
    entry.pts = opt.pts;
    entry.swc = opt.swc;
    entry.weapons = opt.weapons;
    entry.skills = opt.skills;
    entry.equip = opt.equip;
    entry.flags = opt.flags;
    entry.optionAmbiguous = false;
    entry.optionCandidates = [{ optionId: opt.optionId, pts: opt.pts, swc: opt.swc, lt: opt.flags.lt }];
    updatedCount += 1;
  }

  if (updatedCount > 0) {
    parsedList.estimatedVisiblePoints = parsedList.entries.reduce(
      (acc, e) => acc + (e.isPeripheralCompanion ? 0 : (e.pts || 0)),
      0
    );
    parsedList.estimatedVisibleSwc = Number(
      parsedList.entries
        .reduce((acc, e) => acc + (e.isPeripheralCompanion ? 0 : (e.swc || 0)), 0)
        .toFixed(1)
    );
    parsedList.warnings = parsedList.entries
      .filter((e) => !e.matched && !e.isPeripheralCompanion)
      .map((e) => `Unmatched profile: ${e.titleLine || e.rawName}`);
  }

  return { updatedCount, parsedList };
}
