/**
 * Built-in Harness Red-Team Adversarial Critic (Two-Layer Audit — Global Multi-API Edition):
 *   Layer 1 (0ms deterministic):
 *     - Extracts every enemy unit mentioned in the primary agent's draft answer
 *     - Builds an exact per-option ground-truth table (AVA, PTS/SWC, weapons & per-option skills)
 *     - Flags hard N5.3 rules / AVA / lone G:Jumper / hidden-normal-trooper / option-conflation /
 *       Going-First blind / S1-mine myth / Camo-Lt-0-order myth / jargon leak defects
 *   Layer 2 (independent adversarial LLM reviewer via active BYOK provider):
 *     - Escalates automatically if Layer 1 finds defects or user chose Deep Analysis mode
 *     - Returns clean drafts untouched, or outputs a surgically corrected English answer
 */

import { flattenFactionOptions } from '../data/db.js';
import { getOptionAvaRemaining, isDeploymentPhaseCombatJump } from '../engine/match-state.js';
import { extractPerimeterDeployables } from '../engine/marker-solver.js';
import { stripDiacritics, compactKey } from '../engine/vector-search.js';
import { callAiChat, isAiConfigured, normalizeAiSettings } from '../ai/provider-client.js';

const RED_TEAM_SYSTEM_PROMPT = `You are an independent Infinity N5.3 + ITS Season 18 Red-Team Adversarial Critic acting as a ruthless tournament Head Judge.
Your sole duty is to audit the primary agent's draft response against the Live Match Ledger and the Per-Option Ground-Truth Fact Sheet below, catching and fixing every factual, rules, or arithmetic defect.

Mandatory 7-Point Red-Line Audit (any violation -> passed=false):
1. Strict Per-Option Isolation (Zero Profile Conflation!): Verify every mentioned trooper's weapons, PTS, SWC, Minelayer, Decoy, HD, Camo, and Lt belong to the EXACT SAME legal profile in the Ground-Truth Fact Sheet.
2. AVA Cap Compliance: Visible + revealed + guessed hidden copies must NEVER exceed official AVA (e.g. an AVA 1 trooper can never appear twice). Note: "AVA=2 (rem 1)" means 1 more copy IS legal; only "rem 0" blocks additional copies.
3. On-Table Camo Marker Conservation & Zero HD/AD False Bans: Total on-table markers (on-table Camo bodies + Camo Decoys + on-table Minelayer Mines) must match the player's reported count. Off-table HD troopers and un-landed Airborne troopers occupy 0 table markers (though an HD Minelayer's on-table Mine DOES count toward table markers!).
4. Order Ledger & Legal Courtesy List Bounds: Visible order-generators + landed Deployment-Phase drop beacons (Netrods/Ímetron) + on-table hidden real bodies (+ Strategos converted Regular) = Observed Main Orders. Never invent hidden non-stealth normal troopers; never guess lone Proxy Mk.2 with 0 visible Posthumans.
5. Hard N5.3 Rules (Zero Mistakes):
   - Decoy Coherency is 8" ZoC (same as Minelayer — never distinguish Decoy vs Mine by "3 inches / touching"). Only Camo+Decoy deploys as CAMO markers; non-Camo Decoy deploys as 1 model + open DECOY-1/DECOY-2 tokens.
   - Camouflaged Mines are ALWAYS Silhouette S2 and ALWAYS carry Mimetism (-3) — NEVER S1! Mimetism 0 or -6 on Discover 100% eliminates Mines. Only revealed Mines and open Perimeter tokens (MadTraps / CrazyKoalas / WildParrots) are S1.
   - A Camouflaged on-table Lieutenant STILL generates 1 Lt Order on Turn 1! Observing 0 Lt Orders means Strategos — never "Lt is in Camo". Observing 2 Lt Orders means Lt (+1 Order), unrelated to Netrods/Ímetron.
   - Off-table Active-Turn Combat Jump / Parachutist and unrevealed HD provide 0 Turn-1 Main Orders and 0 Turn-1 TA Orders.
   - Going-First Turn-1 Blind: Before the opponent's first Tactical Phase, NEVER tell the player to count opponent Lt/TA/Main Order tokens right now, and never treat unrecorded orderGapTotal=0 as "0 hidden troopers".
   - Unmeasured 8" ZoC & Downward-Compatible Deployment: Dispersed (>8") excludes paired Minelayer+Mine/Decoy, but tight clustering (<8") does NOT rule out stacked independent Camo bodies. FD+8" routinely deploys in 12"-16", and Infiltrators routinely stay safely in their own half (0"-24").
6. PTS / SWC / ITS 15-Slot Arithmetic Consistency.
7. Crisp Natural Tabletop English & Zero Jargon Leak: Never expose XML tags, internal field names, or meta-commentary ("Red-Team audit found...").

Output ONLY one valid JSON object (no surrounding prose):
{
  "passed": true or false,
  "issues": ["Concise list of concrete defects found; [] if passed=true"],
  "revisedAnswer": "If passed=false, provide the full surgically corrected English answer preserving good structure; if passed=true, empty string"
}`;

function formatPerOptionLine(o) {
  const f = o.flags || {};
  const tags = [];
  if (f.lt) tags.push(f.ltExtra ? `Lt(${f.ltExtra})` : 'Lt');
  if (f.strategos > 0) tags.push(`Strategos L${f.strategos}`);
  if (f.inspiringLeadership) tags.push('Inspiring Leadership');
  if (f.counterintel) tags.push('Counterintelligence');
  if (f.swcBonus > 0) tags.push(`+SWC:${f.swcBonus}`);
  if (f.coc) tags.push('CoC');
  if (f.hacker) {
    const hDev = (o.equip || []).find((e) => /hacking device/i.test(e));
    tags.push(hDev ? `Hacker(${hDev})` : 'Hacker');
  }
  if (f.msv > 0) tags.push(`MSV${f.msv}`);
  if (f.sensor) tags.push('Sensor');
  if (f.hiddenDeploy) tags.push('HD');
  if (f.camo) tags.push(f.camoOneUse ? 'Camo(1Use)' : 'Camo');
  if (f.seedEmbryo) tags.push('Hatching');
  if (f.decoy > 0) tags.push(`Decoy(${f.decoy})`);
  if (f.holoprojector) tags.push('Holoprojector');
  if (f.holomask) tags.push('HoloMask');
  if (f.impersonation) tags.push(f.impersonation);
  if (f.minelayer) {
    const mlCnt = f.minelayerCount || 1;
    const mines = f.mines?.length ? f.mines.join('/') : '';
    const perims = extractPerimeterDeployables(o).join('/');
    const payload = mines ? `${mines}(Camo Mine -3)` : perims ? `${perims}(Open S1)` : 'Deployable';
    tags.push(`${mlCnt > 1 ? `Minelayer(${mlCnt})` : 'Minelayer'}:${payload}`);
  }
  if (f.infiltration) tags.push(f.superiorInfil ? 'Superior Infil' : f.inferiorInfil ? 'Inferior Infil' : 'Infil');
  else if (f.fdInches > 0) tags.push(`FD+${f.fdInches}"`);
  if (isDeploymentPhaseCombatJump(f, o.unitId)) tags.push('Deploy-Phase CJ (T1 Order)');
  else if (f.combatJump) tags.push('Combat Jump');
  else if (f.parachutist) tags.push('Parachutist');
  if (f.tacticalAwareness) tags.push('TA+1');
  if (f.nco) tags.push('NCO');
  if (f.irregular) tags.push('Irregular');
  if (f.impetuous) tags.push('Impetuous');
  if (f.frenzy) tags.push('Frenzy');
  if (f.gJumper) tags.push('G:Jumper');
  if (f.camo || f.seedEmbryo || f.hiddenDeploy || f.decoy > 0) {
    tags.push((f.mimetism || 0) <= -6 ? 'Mim-6' : (f.mimetism || 0) <= -3 ? 'Mim-3' : 'Mim-0');
  }
  const wStr = (o.weapons || []).slice(0, 4).join(', ');
  return `  - ${o.pts}pt/${o.swc}swc | Weapons: ${wStr || 'None'} | Skills: ${tags.join(', ') || 'Standard'}`;
}

const STOP_TOKENS = new Set([
  'unit', 'troops', 'trooper', 'regiment', 'team', 'squad', 'group', 'operator', 'operators',
  'officer', 'officers', 'agent', 'agents', 'guard', 'guards', 'hunter', 'hunters', 'scout',
  'scouts', 'sniper', 'hacker', 'hackers', 'marksman', 'marksmen', 'tacbots', 'rebots', 'bots',
  'proxy', 'freelance', 'optimate', 'mobile', 'heavy', 'light', 'special', 'remote', 'support',
  'hassassin', 'shasvastii', 'morat', 'ariadna', 'kazak', 'nomads', 'aleph', 'pano', 'panoceania',
  'yu', 'jing', 'haqqislam', 'combined', 'army', 'black', 'white', 'steel', 'order', 'orders',
  'corps', 'division', 'brigade', 'section', 'service', 'security', 'military', 'tactical',
]);

export function buildMentionedUnitFactSheet(draftText, enemyFactionData, matchState = {}, budget = null) {
  if (!draftText || !enemyFactionData) return { mentionedUnits: [], factSheetText: '' };

  const allOpts = flattenFactionOptions(enemyFactionData, {
    includeMercs: false,
    includeSpecOps: false,
    includeTeamOps: true,
  });

  const byUnit = new Map();
  for (const o of allOpts) {
    const key = budget?.multiGroupUnitIds?.has?.(o.unitId) ? `${o.unitId}:${o.groupId}` : String(o.unitId);
    if (!byUnit.has(key)) {
      const displayName =
        budget?.multiGroupUnitIds?.has?.(o.unitId) && o.optionName && o.optionName !== o.unitName
          ? `${o.unitName} · ${o.optionName}`
          : o.unitName;
      byUnit.set(key, {
        unitId: o.unitId,
        groupId: o.groupId,
        unitName: displayName,
        rawUnitName: o.unitName,
        groupName: o.groupName || o.unitName,
        ava: o.ava != null && Number(o.ava) >= 200 ? 'Total' : o.ava,
        avaRemaining: getOptionAvaRemaining(o, budget, Boolean(matchState?.enemyList)),
        s: o.flags?.seedEmbryo ? 2 : (o.stats?.s ?? null),
        options: [],
      });
    }
    byUnit.get(key).options.push(o);
  }

  const draftNorm = stripDiacritics(draftText).toLowerCase();
  const draftCompact = compactKey(draftText);

  const sharedUnitFirstTokens = new Map();
  for (const u of byUnit.values()) {
    const toks = stripDiacritics(u.rawUnitName)
      .toLowerCase()
      .split(/[\s,.\-:/]+/)
      .filter((w) => w.length >= 4 && !STOP_TOKENS.has(w));
    const fw = toks[0] || '';
    if (!fw) continue;
    const sw = fw.endsWith('s') && fw.length >= 5 ? fw.slice(0, -1) : fw;
    for (const k of new Set([fw, sw])) {
      if (!sharedUnitFirstTokens.has(k)) sharedUnitFirstTokens.set(k, new Set());
      sharedUnitFirstTokens.get(k).add(u.unitId);
    }
  }

  const mentionedUnits = [];
  for (const u of byUnit.values()) {
    const nameClean = stripDiacritics(u.rawUnitName).toLowerCase();
    const groupClean = stripDiacritics(u.groupName).toLowerCase();
    const rawTokens = nameClean.split(/[\s,.\-:/]+/).filter((w) => w.length >= 4 && !STOP_TOKENS.has(w));
    const firstWord = rawTokens[0] || '';
    const singularFirst = firstWord.endsWith('s') && firstWord.length >= 5 ? firstWord.slice(0, -1) : '';
    const firstWordSharedWithOtherUnit =
      (sharedUnitFirstTokens.get(firstWord)?.size || 0) > 1 ||
      (singularFirst && (sharedUnitFirstTokens.get(singularFirst)?.size || 0) > 1);
    const secondWord = rawTokens[1] || '';
    const candidates = [
      nameClean,
      groupClean,
      ...(!firstWordSharedWithOtherUnit ? [firstWord, singularFirst] : secondWord ? [`${firstWord} ${secondWord}`, secondWord] : []),
    ].filter((t) => t && t.length >= 4);

    let hit = false;
    for (const cand of candidates) {
      if (draftNorm.includes(cand) || draftCompact.includes(compactKey(cand))) {
        hit = true;
        break;
      }
    }
    if (hit) {
      const hasCamo = u.options.some((o) => o.flags?.camo);
      const hasNoCamo = u.options.some((o) => !o.flags?.camo);
      const hasDecoy = u.options.some((o) => o.flags?.decoy > 0);
      const hasNoDecoy = u.options.some((o) => !(o.flags?.decoy > 0));
      const hasHd = u.options.some((o) => o.flags?.hiddenDeploy);
      const hasNoHd = u.options.some((o) => !o.flags?.hiddenDeploy);
      const hasMl = u.options.some((o) => o.flags?.minelayer);
      const hasNoMl = u.options.some((o) => !o.flags?.minelayer);
      const splitNotes = [];
      if (hasDecoy && hasNoDecoy) splitNotes.push('Decoy on select options only');
      if (hasHd && hasNoHd) splitNotes.push('HD on select options only');
      if (hasCamo && hasNoCamo) splitNotes.push('Camo on select options only');
      if (hasMl && hasNoMl) splitNotes.push('Minelayer on select options only');

      mentionedUnits.push({ ...u, splitNotes });
    }
  }

  const capped = mentionedUnits.slice(0, 14);
  const lines = capped.map((u) => {
    const splitWarn = u.splitNotes.length ? ` ⚠️ [${u.splitNotes.join(' / ')}]` : '';
    const header = `[${u.unitName}] AVA=${u.ava} (rem ${u.avaRemaining}), S${u.s ?? '-'}${splitWarn}`;
    const sortedOpts = [...u.options].sort((a, b) => {
      const scoreOpt = (o) =>
        (o.flags?.lt ? 8 : 0) +
        (o.flags?.coc ? 6 : 0) +
        (o.flags?.minelayer ? 5 : 0) +
        (o.flags?.decoy > 0 ? 4 : 0) +
        (o.flags?.hiddenDeploy ? 3 : 0) +
        (o.flags?.holomask || o.flags?.holoprojector ? 3 : 0) +
        (o.flags?.camo ? 2 : 0);
      return scoreOpt(b) - scoreOpt(a) || a.pts - b.pts;
    });
    const optLines = sortedOpts.slice(0, 20).map(formatPerOptionLine);
    return `${header}\n${optLines.join('\n')}`;
  });

  return {
    mentionedUnits: capped,
    factSheetText: lines.join('\n'),
  };
}

/**
 * Layer 1: 0ms deterministic Red-Team fact checker (English + N5.3 rules).
 */
export function auditDraftDeterministically({
  draftText,
  userText = '',
  enemyFactionData = null,
  matchState = {},
  budget = null,
}) {
  const text = String(draftText || '');
  const hardErrors = [];
  if (!text || !enemyFactionData) {
    return { hardErrors, mentionedUnits: [], factSheetText: '' };
  }

  const { mentionedUnits, factSheetText } = buildMentionedUnitFactSheet(text, enemyFactionData, matchState, budget);
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

  // 1. Illegal lone G:Jumper (Proxy Mk.2) when enemy Courtesy List has 0 visible/revealed Proxies
  if (matchState?.enemyList) {
    const allVisAndRev = [
      ...(matchState.enemyList.entries || []).filter((e) => !e.isPeripheralCompanion),
      ...(matchState.enemyRevealed || []),
    ];
    const hasAnyPosthuman = allVisAndRev.some((x) => x.unitId === 597 || /post-?human|proxy\s*mk/i.test(x.unitName || ''));
    if (!hasAnyPosthuman && /proxy\s*mk\.?\s*2|post-?humans?/i.test(text)) {
      const explicitlyExcluded = /(?:impossible|excluded|ruled out|cannot|no visible)[^.!?\n]{0,40}proxy\s*mk\.?\s*2/i.test(text);
      if (!explicitlyExcluded) {
        hardErrors.push('Rules violation: With 0 visible Posthuman Proxies on the Courtesy List, N5 G:Jumper requires at least 2 Proxies — a lone hidden Proxy Mk.2 is 100% illegal!');
      }
    }
  }

  // 2. AVA 1 duplicate violations ("2x Dart", "two Agema", "second Ekdromoi")
  const multiAvaFirstTokens = new Set();
  for (const u of enemyFactionData.units || []) {
    const maxAva = Math.max(0, ...(u.groups || []).map((g) => Number(g.ava) || 0));
    if (maxAva <= 1) continue;
    const toks = stripDiacritics(u.name || '')
      .toLowerCase()
      .split(/[\s,.\-:/]+/)
      .filter((w) => w.length >= 4 && !STOP_TOKENS.has(w));
    if (toks[0]) {
      multiAvaFirstTokens.add(toks[0]);
      if (toks[0].endsWith('s') && toks[0].length >= 5) multiAvaFirstTokens.add(toks[0].slice(0, -1));
    }
  }
  const clauses = text.split(/[.!?\n,;:|/]+/).map((c) => c.trim()).filter(Boolean);
  for (const u of mentionedUnits) {
    const avaNum = Number(u.ava);
    if (!Number.isFinite(avaNum) || avaNum !== 1) continue;
    const rawTokens = stripDiacritics(u.rawUnitName)
      .toLowerCase()
      .split(/[\s,.\-:/]+/)
      .filter((w) => w.length >= 4 && !STOP_TOKENS.has(w));
    const baseTok = rawTokens[0] || '';
    if (!baseTok) continue;
    const singularTok = baseTok.endsWith('s') && baseTok.length >= 5 ? baseTok.slice(0, -1) : baseTok;
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let targetPattern = `(?:${esc(baseTok)}|${esc(singularTok)})\\b`;
    if (multiAvaFirstTokens.has(baseTok) || multiAvaFirstTokens.has(singularTok)) {
      if (!rawTokens[1]) continue;
      targetPattern = `(?:${esc(baseTok)}\\s+${esc(rawTokens[1])}|${esc(rawTokens[1])})\\b`;
    }
    const nameRe = new RegExp(
      `\\b(?:2\\s*[x×]|3\\s*[x×]|two|second|pair\\s+of|double)\\s+[\`*_]?${targetPattern}`,
      'i'
    );
    const hitClause = clauses.find(
      (c) =>
        nameRe.test(stripDiacritics(c)) &&
        !/(?:impossible|cannot|never|ruled out|ava\s*(?:=|is|of)?\s*1)/i.test(c)
    );
    if (hitClause) {
      hardErrors.push(`AVA cap violation: ${u.unitName} has AVA 1 and cannot appear twice.`);
    }
  }

  // 3. Per-option weapon/skill conflation (e.g. non-Minelayer weapon paired with Minelayer)
  for (const u of mentionedUnits) {
    if (!u.splitNotes.length) continue;
    const baseTok = stripDiacritics(u.rawUnitName).toLowerCase().split(/[\s,.\-:/]+/)[0];
    if (!baseTok || baseTok.length < 4) continue;
    const singularTok = baseTok.endsWith('s') && baseTok.length >= 5 ? baseTok.slice(0, -1) : baseTok;

    const mlOpts = u.options.filter((o) => o.flags?.minelayer);
    const nonMlOpts = u.options.filter((o) => !o.flags?.minelayer);
    if (mlOpts.length > 0 && nonMlOpts.length > 0) {
      const mlPrimaryWeps = new Set(
        mlOpts.flatMap((o) => o.weapons.map((w) => w.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase()))
      );
      const nonMlOnlyWeps = [
        ...new Set(
          nonMlOpts
            .flatMap((o) => o.weapons.map((w) => w.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase()))
            .filter((w) => w.length >= 6 && !/pistol|cc weapon|knife|d-charges|pulzar|nanopulser|flash pulse/.test(w) && !mlPrimaryWeps.has(w))
        ),
      ];
      for (const s of sentences) {
        const sNorm = stripDiacritics(s).toLowerCase();
        if (!(sNorm.includes(baseTok) || sNorm.includes(singularTok))) continue;
        if (/(?:no|without|lacks|not)\s+minelayer/i.test(sNorm)) continue;
        if (!/\bminelayer\b/i.test(sNorm)) continue;
        const badWep = nonMlOnlyWeps.find((w) => sNorm.includes(w));
        if (badWep) {
          hardErrors.push(
            `Option conflation: ${u.unitName}'s ${badWep} profile does NOT have Minelayer (Minelayer loadouts: ${mlOpts.map((o) => `${o.weapons[0]} (${o.pts}pt/${o.swc}swc)`).join(' / ')}).`
          );
          break;
        }
      }
    }
  }

  // 4. N5.3 Camouflaged Mine Silhouette S2 rule (NEVER S1!)
  for (const s of sentences) {
    const claimsS1Mine =
      /\bs1\s+(?:(?:camo|shock|ap|e\/m|viral|mono(?:filament)?|para|cyber|mini|small)\s+)*mines?\b|(?:camo\s+mine|shock mine|ap mine|e\/m mine|viral mine|cybermine)[^.!?\n]{0,28}\bs1\b/i.test(s);
    const isCorrectExclusion =
      /(?:not\s+(?:an?\s+)?s1|never\s+(?:an?\s+)?s1|isn't\s+(?:an?\s+)?s1|always\s+(?:an?\s+)?s2|standard\s+s2|revealed|uncloaked|discovered|perimeter|madtrap|koala|parrot)/i.test(s);
    if (claimsS1Mine && !isCorrectExclusion) {
      hardErrors.push('N5 rule error: Camouflaged Mines are ALWAYS Silhouette S2 markers, NEVER S1! Only revealed Mines and open Perimeter weapons are S1.');
      break;
    }
  }

  // 5a. Camouflaged on-table Lt STILL gives 1 Lt Order
  for (const s of sentences) {
    if (
      /(?:0\s+lt\s+orders?|no\s+lt\s+orders?|zero\s+lieutenant\s+orders?)[^.!?\n]{0,36}(?:means|proves|indicates|because|->|=>|shows)[^.!?\n]{0,36}(?:in\s+camo|camo\s+marker|camouflaged)/i.test(s) &&
      !/(?:strategos|not\s+(?:because|mean)|does\s+not\s+mean|doesn't\s+mean|still\s+generates)/i.test(s)
    ) {
      hardErrors.push('N5 rule error: A Camouflaged on-table Lieutenant STILL generates 1 Lt Order on Turn 1! 0 Lt Orders indicates Strategos, never "Lt in Camo".');
      break;
    }
  }

  // 5b. 2 Lt Orders proves Lieutenant (+1 Order), NEVER Netrods/Ímetron
  for (const s of sentences) {
    if (
      /(?:2\s+lt\s+orders?|two\s+lieutenant\s+orders?)[^.!?\n]{0,48}(?:netrods?|imetron|ímetron|drop\s+beacon)/i.test(s) &&
      !/(?:unrelated|not\s+from|never|doesn't|does\s+not|lieutenant\s*\(\+1)/i.test(s)
    ) {
      hardErrors.push('N5 rule error: Observing 2 Lt Orders proves Lieutenant (+1 Order), completely unrelated to Netrods/Ímetron drop beacons.');
      break;
    }
  }

  // 6. Going-First blind Turn-1 trap
  const userSaysGoingFirst = /\b(?:going first|first turn|turn 1 top|can't see (?:his|their) orders|haven't seen (?:his|their) order pool)\b/i.test(String(userText || ''));
  if (userSaysGoingFirst || budget?.turnObservationMode === 'going_first_blind') {
    for (const s of sentences) {
      const asksNow =
        /\b(?:count|check|ask how many)\b[^.!?\n]{0,36}\b(?:lt orders?|lieutenant orders?|ta orders?|tactical awareness orders?|order pool)\b/i.test(s) &&
        !/(?:once (?:their|opponent'?s?) turn|next turn|when (?:they|opponent) start|cannot|can't|do\s+not|don't|won't be able|blind|later)/i.test(s);
      if (asksNow) {
        hardErrors.push('Going-First Turn-1 Blind error: Opponent has not entered their Tactical Phase yet — do not tell the player to count opponent Lt/TA/Main Order tokens right now!');
        break;
      }
    }
  }

  // 7. Dispersed >8" violation: player confirmed markers are >8" apart -> single-unit paired body+mine/decoy is illegal
  const userSaysDispersed =
    /\b(?:dispersed|spread out|far apart|over\s*8\s*(?:["”″]|inches?)?|>\s*8\s*(?:["”″]|inches?)?|outside\s*8\s*(?:["”″]|inches?)?|not\s+within\s*8\s*(?:["”″]|inches?)?|more\s+than\s*8\s*(?:["”″]|inches?)?)\b/i.test(
      String(userText || '')
    ) && !/\b(?:can't tell|not sure|unsure|unmeasured)\b/i.test(String(userText || ''));
  if (userSaysDispersed) {
    for (const s of sentences) {
      if (
        /(?:1\s*body\s*\+\s*\d+\s*(?:mine|decoy)|body\s*\+\s*(?:mine|decoy)|minelayer\s*\+\s*mine|paired\s+(?:mine|decoy))/i.test(s) &&
        !/(?:impossible|excluded|ruled\s+out|cannot|can't|never|not\s+possible)/i.test(s)
      ) {
        hardErrors.push('Dispersed >8" violation: Player confirmed markers are over 8" apart — single-trooper paired body+mine or body+decoy combos are illegal beyond 8" ZoC!');
        break;
      }
    }
  }

  // 8. Tactical Awareness (TA) orders wrongly summed into Main Orders
  for (const s of sentences) {
    if (
      /(?:main\s+orders?|regular\s+orders?)[^.!?\n]{0,64}(?:\+\s*\d*\s*(?:ta|tactical\s+awareness)|(?:ta|tactical\s+awareness)[^.!?\n]{0,28}(?:contributes?|adds?)\s*\+?\d)/i.test(s) &&
      !/(?:not\s+counted|excluded|separate|do\s+not\s+count|don't\s+count|never\s+add)/i.test(s)
    ) {
      hardErrors.push('Order accounting error: Tactical Awareness (TA) orders are separate personal orders and must NEVER be summed into Main Orders (Regular + Irregular only)!');
      break;
    }
  }

  // 9. Out-of-faction / >S2 silhouette hallucination on real units in enemyFactionData
  for (const u of mentionedUnits) {
    const rawTokens = stripDiacritics(u.rawUnitName)
      .toLowerCase()
      .split(/[\s,.\-:/]+/)
      .filter((w) => w.length >= 4 && !STOP_TOKENS.has(w));
    const baseTok = rawTokens[0] || '';
    if (!baseTok) continue;
    const singularTok = baseTok.endsWith('s') && baseTok.length >= 5 ? baseTok.slice(0, -1) : baseTok;
    for (const s of sentences) {
      const sNorm = stripDiacritics(s).toLowerCase();
      if (!(sNorm.includes(baseTok) || sNorm.includes(singularTok))) continue;
      if (
        /(?:out[- ]of[- ]faction|outside\s+(?:this|the)\s+faction|not\s+in\s+(?:this|the)\s+(?:faction|roster|army|sectorial)|doesn't\s+exist\s+in|not\s+available\s+in)/i.test(sNorm) &&
        !/(?:is\s+in\s+faction|actually\s+in)/i.test(sNorm)
      ) {
        hardErrors.push(`Faction membership hallucination: ${u.unitName} IS a legal unit in ${enemyFactionData.name}!`);
      }
      if (
        u.s === 2 &&
        /(?:larger\s+than\s+s2|bigger\s+than\s+s2|above\s+s2|>\s*s2|not\s+s2|heavy\s+infantry\s+s[3-8]|silhouette\s+s[3-8])/i.test(sNorm) &&
        !/(?:not\s+larger\s+than\s+s2|is\s+s2)/i.test(sNorm)
      ) {
        hardErrors.push(`Silhouette hallucination: ${u.unitName} is Silhouette S2, NOT larger than S2!`);
      }
    }
  }

  // 10. Anti-realism deployment downward-compatibility & clustering dogma
  for (const s of sentences) {
    if (
      /(?:fd\s*\+?8[^.!?\n]{0,36}(?:cannot|can't|never|impossible)[^.!?\n]{0,28}(?:fd\s*\+?4|12[-–]16)|infiltrat\w*[^.!?\n]{0,32}(?:must|always)[^.!?\n]{0,24}(?:cross\s+(?:the\s+)?midline|roll\s+ph))/i.test(s) &&
      !/(?:downward[- ]compatible|maximum\s+reach|can\s+deploy\s+back|routinely\s+stay)/i.test(s)
    ) {
      hardErrors.push('Deployment realism error: Deployment skills are maximum reach (downward-compatible) — FD +8" routinely deploys in 12"-16", and Infiltrators routinely stay safely in their own half without rolling PH!');
      break;
    }
  }
  for (const s of sentences) {
    if (
      /(?:clustered|tightly\s+grouped|bunched)[^.!?\n]{0,42}(?:must\s+(?:include|contain|have)\s+(?:mines?|decoys?)|cannot\s+(?:all\s+)?be\s+independent|impossible\s+to\s+be\s+independent)/i.test(s) &&
      !/(?:does\s+not\s+prove|doesn't\s+prove|could\s+still\s+be\s+independent)/i.test(s)
    ) {
      hardErrors.push('Tabletop clustering realism error: Tight clustering (<8") only keeps Mines/Decoys possible — it NEVER rules out multiple independent Camo bodies sharing good cover!');
      break;
    }
  }

  // 11. Internal code/tool jargon leak guard
  const jargonRe = /<ENEMY_COURTESY_LIST>|<MY_ROSTER>|<LIVE_STATE_ANCHOR>|solve_marker_or_zone|set_enemy_table_orders|record_enemy_reveal|get_faction_tactical_index|orderGapTotal|clusterCount|proximityMode|turnObservationMode|\bfd4\b|\bfd8\b|\bmid_own\b|\boutside_dz\b|\benemy_half\b/;
  if (jargonRe.test(text)) {
    hardErrors.push('Internal jargon leak: Replace raw tool/parameter/XML names with natural tabletop English.');
  }

  return {
    hardErrors: [...new Set(hardErrors)],
    mentionedUnits,
    factSheetText,
  };
}

/**
 * Layer 2: Independent Adversarial Red-Team Critic LLM Review via the active BYOK provider.
 */
export async function runRedTeamReview({
  userText,
  draftAnswer,
  matchState,
  enemyFactionData = null,
  budget = null,
  ltBrief = null,
  settings = {},
  signal = null,
  onToolEvent = null,
}) {
  const det = auditDraftDeterministically({
    draftText: draftAnswer,
    userText,
    enemyFactionData,
    matchState,
    budget,
  });

  const normSet = normalizeAiSettings(settings);
  if (!normSet.redTeamAudit || !isAiConfigured(normSet) || !draftAnswer || !enemyFactionData) {
    return {
      applied: false,
      passed: det.hardErrors.length === 0,
      issues: det.hardErrors,
      fixedCount: 0,
      answer: draftAnswer,
    };
  }

  const needsLayer2Llm =
    det.hardErrors.length > 0 || normSet.reasoningEffort === 'high' || Boolean(settings.forceRedTeamL2);
  if (!needsLayer2Llm) {
    if (onToolEvent) {
      onToolEvent({ phase: 'start', name: 'red_team_audit', args: { deterministicHits: 0, mode: 'layer1_fast_pass' } });
      onToolEvent({ phase: 'end', name: 'red_team_audit', ok: true, passed: true, fixedCount: 0, issues: [] });
    }
    return {
      applied: true,
      passed: true,
      fastPassed: true,
      issues: [],
      fixedCount: 0,
      answer: draftAnswer,
    };
  }

  if (onToolEvent) {
    onToolEvent({ phase: 'start', name: 'red_team_audit', args: { deterministicHits: det.hardErrors.length } });
  }

  const lockedLtNote = budget?.lockedLtUnit
    ? `Locked sole Lt: ${budget.lockedLtUnit.unitName} (${budget.lockedLtUnit.ptsMin === budget.lockedLtUnit.ptsMax ? budget.lockedLtUnit.ptsMin : `${budget.lockedLtUnit.ptsMin}-${budget.lockedLtUnit.ptsMax}`}pt / ${budget.lockedLtUnit.swcMin}swc)`
    : ltBrief?.visibleCandidates?.length
      ? `Visible Lt candidates: ${ltBrief.visibleCandidates.slice(0, 3).map((c) => `${c.unitName}(${c.minSwc}swc)`).join(', ')}`
      : 'No obvious visible Lt';

  const groupGapStr = (budget?.groupGaps || [])
    .map((g) => `G${g.groupNo}(${g.visibleCount}/${g.effectiveOrderTotal ?? '?'} ord${g.gap > 0 ? `, gap ${g.gap}` : ''})`)
    .join(' ');

  const revealedStr = (matchState?.enemyRevealed || [])
    .map((r) => `${r.unitName}(${r.ptsMin ?? r.pts}pt/${r.swcMin ?? r.swc}swc${r.offTableAtStart ? ', off-table T1' : ', on-table'})`)
    .join(', ') || 'None';

  const visibleUnitsStr = ((matchState?.enemyList?.entries || []).filter((e) => !e.isPeripheralCompanion))
    .map((e) => `G${e.groupNo}:${e.unitName}[${(e.weapons || []).slice(0, 3).join(',')}]`)
    .join(' | ') || 'Not imported';

  const obsModeNote =
    budget?.turnObservationMode === 'going_first_blind'
      ? 'Going-First Blind (opponent order pool NOT observed yet — never treat gap=0 as 0 hidden models, never ask player to count orders now)'
      : `Observed Order Pool (order gap: ${budget?.orderGapTotal ?? 0} ${groupGapStr})`;

  const reviewUserPrompt =
    `[Player Question]\n${userText}\n\n` +
    `[Live Enemy Match Ledger (${enemyFactionData.name})]\n` +
    `• Cap: ${budget?.maxPoints || 300}pt / ${budget?.maxSwc || 6}swc | Visible est: ${budget?.visiblePtsMin ?? '?'}-${budget?.visiblePtsMax ?? '?'}pt / ${budget?.visibleSwcMin ?? '?'}-${budget?.visibleSwcMax ?? '?'}swc\n` +
    `• Visible Courtesy List Models: ${visibleUnitsStr}\n` +
    `• Remaining Budget: ${budget?.remainingPtsMin ?? '?'}-${budget?.remainingPtsMax ?? '?'}pt / ${budget?.remainingSwcMin ?? '?'}-${budget?.remainingSwcMax ?? '?'}swc | Orders: ${obsModeNote} | ITS 15-cap slots left: ${budget?.itsSlotsRemaining ?? '?'}\n` +
    `• Lt Status: ${lockedLtNote}\n` +
    `• Revealed Mid-Game: ${revealedStr}\n\n` +
    `[Layer-1 Deterministic Red-Team Alerts (if non-empty, ALL must be fixed in revisedAnswer!)]\n` +
    `${det.hardErrors.length ? det.hardErrors.map((e, i) => `${i + 1}. ${e}`).join('\n') : '(No deterministic flags — verify arithmetic, per-option loadouts, marker conservation, and N5.3 rules.)'}\n\n` +
    `[Authoritative Per-Option Ground-Truth Fact Sheet]\n` +
    `${det.factSheetText || '(No specific enemy units referenced)'}\n\n` +
    `[Draft Answer To Audit]\n${draftAnswer}`;

  try {
    const res = await callAiChat({
      settings: normSet,
      tier: 'fast',
      messages: [
        { role: 'system', content: RED_TEAM_SYSTEM_PROMPT },
        { role: 'user', content: reviewUserPrompt },
      ],
      tools: null,
      stream: true,
      maxTokens: 6144,
      signal,
    });

    const raw = (res?.message?.content || '').trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      if (onToolEvent) {
        onToolEvent({ phase: 'end', name: 'red_team_audit', ok: true, passed: det.hardErrors.length === 0, fixedCount: 0 });
      }
      return {
        applied: true,
        passed: det.hardErrors.length === 0,
        issues: det.hardErrors,
        fixedCount: 0,
        answer: draftAnswer,
      };
    }

    const verdict = JSON.parse(jsonMatch[0]);
    const llmIssues = Array.isArray(verdict.issues) ? verdict.issues.map((x) => String(x || '').trim()).filter(Boolean) : [];
    const allIssues = [...new Set([...det.hardErrors, ...llmIssues])];
    const revised = String(verdict.revisedAnswer || '').trim();
    const passed = Boolean(verdict.passed) && det.hardErrors.length === 0;
    const didRevise = !passed && revised.length >= 40;
    const fixedCount = didRevise ? Math.max(1, allIssues.length) : 0;

    if (onToolEvent) {
      onToolEvent({
        phase: 'end',
        name: 'red_team_audit',
        ok: true,
        passed: !didRevise && passed,
        fixedCount,
        issues: allIssues,
      });
    }

    return {
      applied: true,
      passed: !didRevise && passed,
      issues: allIssues,
      fixedCount,
      answer: didRevise ? revised : draftAnswer,
    };
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    if (onToolEvent) {
      onToolEvent({ phase: 'end', name: 'red_team_audit', ok: false, passed: true, fixedCount: 0 });
    }
    return {
      applied: false,
      passed: det.hardErrors.length === 0,
      issues: det.hardErrors,
      fixedCount: 0,
      answer: draftAnswer,
    };
  }
}
