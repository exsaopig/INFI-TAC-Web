/**
 * Infinity N5.3 Tactical Harness Orchestrator (Global Multi-API & English NLU Edition).
 *
 * Key guarantees:
 *  - Understands natural tabletop English ("3 camo markers in midfield", "2 markers at 16-20 mim -3",
 *    "revealed a Fiday", "he has 13 orders and 2 Lt orders", "who is the Lt") in 0ms offline mode
 *  - Grounds every marker combination, AVA cap, and budget deduction in deterministic N5.3 tools
 *  - Works across Google Gemini, OpenRouter, OpenAI, Anthropic Claude, DeepSeek, Groq, Ollama, and Custom APIs
 *  - Runs built-in Red-Team Adversarial Critic audit against exact per-option database ground truth
 */

import { getFactionData, getIts18, flattenFactionOptions } from '../data/db.js';
import { isZh, L } from '../i18n/index.js';
import { computeBudgetSnapshot, isOpenSignatureCompatible } from '../engine/match-state.js';
import { analyzeLieutenants } from '../engine/lt-analyzer.js';
import {
  callAiChat,
  isAiConfigured,
  getActiveProviderConfig,
  parseTabletopCount,
  normalizeAiSettings,
} from '../ai/provider-client.js';
import { HARNESS_TOOL_SCHEMAS, executeHarnessTool, buildFactionTacticalIndex } from './tools.js';
import { runRedTeamReview } from './red-team-auditor.js';

const SYSTEM_PROMPT = `You are an elite Infinity N5.3 + ITS Season 18 (Overheat) Courtesy List Deduction & Marker Analysis Engine.

Your mission is to combine tabletop observations — marker counts, deployment zones, Discover Mimetism modifiers, observed Order Pools, visible synergies, remaining PTS/SWC, ITS 15-trooper slots, and the active ITS18 mission — into sharp, tournament-grade deductions grounded strictly in the official N5.3 database.

Non-Negotiable Infinity N5.3 Deduction Rules:
0. STRICT SIDE ISOLATION (Zero Cross-Contamination):
   - <ENEMY_COURTESY_LIST> is the OPPONENT's list (your default analysis target for hidden threats, Lt deduction, remaining budget, and marker combos).
   - <MY_ROSTER> is the PLAYER's own list — use it ONLY to identify player counter-tools (MSV, Sensor, Intuitive Templates, Hackers, Specialists) or when the player explicitly asks to audit their own list.
   - NEVER add player units into enemy budgets or enemy pools. When asked "analyze this list / overall read", analyze the OPPONENT Courtesy List first, then optionally end with a short "🛡️ Your Counter-Tools" note if the player's list is loaded.
1. ZERO HALLUCINATION & ZERO PROFILE CONFLATION:
   - Strictly obey weapon-excluded Lt/CoC/Minelayer lists. Non-stealth models (without Camo/HD/HoloMask/IMP/AD/Hatching) MUST appear on the Courtesy List — NEVER invent hidden non-stealth regular troopers!
   - Never splice weapons/PTS/SWC/skills from two different options of a unit into a fake loadout. Never guess a lone hidden Proxy Mk.2 if 0 Posthuman Proxies are visible (G:Jumper requires 2+ Proxies).
   - Open Perimeter deployables (MadTraps, CrazyKoalas, WildParrots, Repeaters) are open S1 tokens — NEVER Camo markers — yet observing 2 MadTraps from a Minelayer (1) unit immediately proves 2 separate bodies within 8" ZoC.
2. STRICT MINELAYER WHITELIST + DEPLOYMENT BOUNDS + DISCOVER MIMETISM ELIMINATION:
   - ONLY profiles carrying the explicit Minelayer skill in the Opening Minelayer Whitelist can place free pre-game Mines! Carrying Shock/AP/E/M Mines in the weapon column without Minelayer NEVER places opening markers.
   - Opening Mines must sit within 8" ZoC AND strictly inside the Minelayer's own legal deployment area (DZ-only Minelayers cannot place mines outside 12").
   - Camouflaged Mines are ALWAYS Silhouette S2 and ALWAYS carry Mimetism (-3) — NEVER S1!
     • Discover reports Mimetism 0 -> 100% eliminates Mines (pass mimetism: 0).
     • Discover reports Mimetism -6 -> 100% eliminates Mines (pass mimetism: -6).
     • Discover reports Mimetism -3 -> covers -3 bodies/decoys AND all Minelayer Mines (even if the Minelayer's own body is 0 or -6!).
   - Downward-compatible deployment & eyeballing realism: Deployment skills are maximum reach, not mandatory lines. Infiltrators routinely stay safely in their own half (0"–24", even back at 12"–20" for cover) without risking midline PH rolls; FD +8" frequently deploys at 12"–16". Always note adjacent boundary candidates when eyeballing 16"–20" without a tape measure.
   - Asymmetric 8" ZoC clustering: Confirmed >8" apart (dispersed) excludes same-unit body+mine/decoy pairings. Tight clustering (<8") only means Mines/Decoys are not ruled out — NEVER assume clustering proves Mines/Decoys over multiple independent Camo troopers sharing good cover! Keep an independent-bodies alternative whenever budget/orders allow.
   - On-table marker conservation: On-table Camo bodies + Camo Decoys + on-table Minelayer Mines must equal the player's reported table marker count. Off-table HD troopers and un-landed Airborne troopers take 0 table markers (though an HD Minelayer's on-table Mine DOES count).
3. GOING-FIRST BLIND vs OBSERVED ORDER POOL & SPECIAL ORDERS:
   - Going-First Turn-1 Blind: When the player goes first (before opponent's Turn 1 Tactical Phase), the opponent has NOT counted or displayed their Order Pool yet! NEVER tell a Going-First player to count opponent Lt/TA/Main Orders right now, and NEVER treat unrecorded orderGapTotal=0 as "0 hidden units". Deduce from remaining PTS/SWC, ITS slots, visible markers, and faction meta, then add one short line reminding them to report orders once opponent's Turn 1 starts.
   - Main Orders (total/g1/g2) count Regular + Irregular ONLY — strip out Lt Orders, Tactical Awareness, and Impetuous before calling set_enemy_table_orders!
   - Special Order locks:
     • A Camouflaged on-table Lt STILL generates 1 Lt Order on Turn 1! 0 Lt Orders = Strategos (never "Lt in Camo"); 2 Lt Orders = Lieutenant (+1 Order) (unrelated to Netrods/Ímetron).
     • 0 Irregular Orders despite visible Irregular models = Inspiring Leadership locked.
     • Deployment-Phase Combat Jump beacons (NETRODS / ÍMETRON) hide on Courtesy Lists yet land in Deployment Phase and generate Turn-1 Regular Orders!
   - Respect HoloMask budget slack (a cheap HoloMask trooper masquerading as an expensive same-Silhouette visible model increases real hidden budget).
4. DECISIVE "🎯 Top Call" FORMAT:
   - Always open with one decisive "🎯 Top Call" (most likely Lt + most likely hidden marker/list package with exact PTS/SWC & Order math), followed by concise "🟡 Alternatives / Boundary Watch" and "🛡️ Off-Table HD / Airborne / HoloMask Watch". Never hedge across 5 equal options.
5. VERBAL MATCH LOGGING:
   - Whenever the player reports observed order counts or mid-game reveals/drops/undos, proactively call set_enemy_table_orders / record_enemy_reveal and summarize the updated remaining PTS/SWC/ITS slots in one crisp line.
6. PARALLEL FAST TOOLING:
   - <ENEMY_COURTESY_LIST> already injects visible units, weapon-verified Lt rankings, Minelayer whitelist, and legal hidden pools — do NOT redundantly call get_faction_tactical_index or get_match_overview on Turn 1. Issue all needed tool calls in parallel in a single step.
7. CONCISE TABLETOP ENGLISH (Zero Code Jargon):
   - Write like a sharp tournament sparring partner giving a 10-second table briefing (~250–500 words). Put the 🎯 Top Call in the first 120 words.
   - NEVER leak internal XML tags, tool names, or raw enum codes (<ENEMY_COURTESY_LIST>, <MY_ROSTER>, fd4, fd8, mid_own, outside_dz, enemy_half, clusterCount, proximityMode, orderGapTotal, solve_marker_or_zone). Speak natural Infinity English ("FD +4\" (12–16\")", "FD +8\" (16–20\")", "midfield 12–24\"", "2 hidden Orders").`;

/**
 * Detect open-ended whole-list overview questions.
 */
export function isOpenEndedOverviewQuery(userText) {
  const raw = String(userText || '').trim();
  if (!raw) return false;
  const t = raw.toLowerCase();
  const isBroadAsk =
    /\b(?:analyze|overview|breakdown|break down|read this list|what am i facing|what(?:'s| is)\s+(?:he|she|they|opponent)?\s*hiding|what(?:'s| is)\s+hidden|guess\s+what(?:'s| is)\s+hidden|overall read|opening threats|how to play against)\b/.test(
      t
    );
  if (!isBroadAsk) return false;
  const hasSpecificTrigger =
    /\b(?:0\s*[-–]\s*12|12\s*[-–]\s*16|16\s*[-–]\s*20|20\s*[-–]\s*24|fd\s*\+?[48]|midline|outside\s*dz|\bs\s*[0-8]\b|mim\s*-?[036]|madtrap|koala|revealed|dropped|undo|remove|self[- ]?audit|my\s+list|our\s+list|own\s+list|rules?|wiki)\b/.test(
      t
    );
  return !hasSpecificTrigger;
}

/**
 * Natural English tabletop intent extractor for instant 0ms zero-API offline mode.
 */
export function inferLocalIntent(userText) {
  const raw = String(userText || '').trim();
  const t = raw.toLowerCase();

  // 1a. Remove / undo revealed unit ("undo Fiday", "remove Tiger Soldier")
  if (/\b(?:undo|remove|delete|cancel)\b/.test(t) && !/\?/.test(t)) {
    const target = raw
      .replace(/.*\b(?:undo|remove|delete|cancel)\b(?:\s+(?:last|the|recorded|logged|reveal|entry|for|of))*/i, '')
      .trim();
    if (target.length >= 2) {
      return {
        tool: 'record_enemy_reveal',
        args: { unitQuery: target, mode: 'remove', note: raw },
      };
    }
  }

  // 1b. Update existing fuzzy reveal ("Tiger Soldier confirmed Spitfire", "the Guilang is Minelayer")
  const updMatch = raw.match(/^(?:the\s+)?([a-z0-9\s\-']+?)\s+(?:confirmed(?:\s+as)?|is\s+actually|turned\s+out\s+to\s+be|updated?\s+to)\s+(.+)$/i);
  if (updMatch && !/\b(?:could|might|maybe|what|who)\b|\?/.test(t)) {
    const unitPart = updMatch[1].trim();
    const loadoutPart = updMatch[2].trim();
    if (unitPart.length >= 2 && loadoutPart.length >= 2) {
      return {
        tool: 'record_enemy_reveal',
        args: {
          unitQuery: unitPart,
          loadoutHint: loadoutPart,
          mode: 'update_existing',
          status: 'confirmed',
          note: raw,
        },
      };
    }
  }

  // 1c. Mid-game reveal / drop logging ("revealed a Guilang Minelayer", "dropped a Tiger Soldier", "log Fiday")
  if (/\b(?:revealed|flipped|dropped|landed|emerged|log|record|suspect(?:ed)?)\b/.test(t) && !/\b(?:could|might|what|who|if)\b|\?/.test(t)) {
    const cleaned = raw
      .replace(/.*\b(?:revealed|flipped|dropped|landed|emerged|log|record|suspect(?:ed)?)\b(?:\s+(?:a|an|the|enemy|opponent'?s?))*/i, '')
      .trim();
    if (cleaned.length >= 2) {
      const isSuspected = /\b(?:suspect(?:ed)?|maybe|placeholder|tentative)\b/.test(t);
      return {
        tool: 'record_enemy_reveal',
        args: { unitQuery: cleaned, status: isSuspected ? 'suspected' : 'confirmed', note: raw },
      };
    }
  }

  // 1d. Observed orders logging ("he has 13 orders and 2 Lt orders", "G1 10 orders G2 3 orders")
  const hasOrderCounts = /\b(?:\d+\s*(?:main\s+|regular\s+)?orders?|\d+\s*(?:lt|lieutenant)\s*orders?|\d+\s*(?:ta|tactical\s*awareness)\s*orders?|g1\s*[:=]?\s*\d+)\b/i.test(t);
  if (hasOrderCounts && !/\b(?:camo|marker|decoy|mine|fd|infil|midfield|12|16|20|24|mim)\b/i.test(t)) {
    const args = {};
    const g1m = t.match(/\bg(?:roup)?\s*1\b[^0-9]{0,10}(\d+)/i);
    const g2m = t.match(/\bg(?:roup)?\s*2\b[^0-9]{0,10}(\d+)/i);
    const ltm = t.match(/\b(\d+)\s*(?:lt|lieutenant)\s*orders?\b/i);
    const tam = t.match(/\b(\d+)\s*(?:ta|tactical\s*awareness)\s*orders?\b/i);
    const irrm = t.match(/\b(\d+)\s*irregular\s*orders?\b/i);
    const impm = t.match(/\b(\d+)\s*impetuous\s*orders?\b/i);
    const totm = t.match(/\b(\d+)\s*(?:total\s+|main\s+|regular\s+)?orders?\b/i);
    if (g1m) args.g1 = Number(g1m[1]);
    if (g2m) args.g2 = Number(g2m[1]);
    if (ltm) args.ltOrders = Number(ltm[1]);
    if (tam) args.tacAware = Number(tam[1]);
    if (irrm) args.irregular = Number(irrm[1]);
    if (impm) args.impetuous = Number(impm[1]);
    if (totm && !ltm && !tam && !irrm && !impm) args.total = Number(totm[1]);
    if (Object.keys(args).length > 0) {
      return { tool: 'set_enemy_table_orders', args };
    }
  }

  // 2. Lieutenant / Self-Audit intent
  if (/\b(?:lt|lieutenant|chain\s*of\s*command|coc|shell\s*game|lol|loss\s*of\s*lieutenant)\b/.test(t) && !/\b(?:camo|marker|fd\s*\+?[48]|infil|12|16|20|24|mim)\b/.test(t)) {
    const isSelf = /\b(?:my|own|self[- ]?audit|our\s+list)\b/.test(t);
    return { tool: 'analyze_enemy_lieutenants', args: { target: isSelf ? 'my_self_audit' : 'enemy' } };
  }

  // 2b. Broad overview intent
  if (
    isOpenEndedOverviewQuery(raw) ||
    /\b(?:group\s*2|g2)\b[^.?!]{0,20}\b(?:empty|hidden|nothing visible|all hidden)\b/.test(t)
  ) {
    return { tool: 'get_match_overview', args: {} };
  }

  // 3. Marker / Zone / Range / Mimetism / Proximity query
  const tForZone = t.replace(
    /(?:within|inside|outside|beyond|more than|over|under|apart|between|can't tell|not within)[^,.;]{0,18}?8\s*(?:["”″]|inches?|in\b)?(?:\s*zoc)?/gi,
    ' '
  );
  const hasRangeHint =
    /\b(?:0\s*[-–~]\s*12|12\s*[-–~]\s*(?:16|24)|16\s*[-–~]\s*20|20\s*[-–~]\s*24|4\s*[-–~]\s*8\s*(?:["”″]|inches?)?\s*outside|fd\s*\+?\s*[48]|forward\s*deploy|infiltrat|midfield|midline|outside\s*(?:the\s*)?(?:dz|deployment\s*zone)|across\s*(?:the\s*)?midline|my\s*half|our\s*half|enemy\s*dz|their\s*dz|in\s*(?:their|enemy)?\s*dz|airborne|drop\s*troop|combat\s*jump|parachutist)\b/i.test(
      tForZone
    );
  const hasMarkerHint =
    /\b(?:camo|marker|markers|token|hidden\s*deploy|\bhd\b|holo|holoecho|holomask|impersonat|\bimp\b|mine|mines|minelayer|decoy|mimetism|\bmim\b|madtrap|koala|crazykoala|wildparrot|repeater|fastpanda|turret|dazer)\b/i.test(
      t
    );

  if (hasRangeHint || hasMarkerHint) {
    let zone = 'any';
    const mentionsDz = /(?<!outside\s+)(?<!beyond\s+)(?:\b0\s*[-–~]\s*12\b|\bin\s+(?:their\s+|enemy\s+)?(?:dz|deployment\s+zone)\b|\bbackline\b)/i.test(tForZone);
    const mentionsOutside =
      /\b(?:outside\s*(?:the\s*)?(?:dz|deployment\s*zone)|midfield|midline|fd\s*\+?\s*[48]|forward\s*deploy|infiltrat|12\s*[-–~]\s*(?:16|24)|16\s*[-–~]\s*20|20\s*[-–~]\s*24|4\s*[-–~]\s*8\s*(?:["”″]|inches?)?\s*outside)\b/i.test(
        tForZone
      );
    const isWholeBoardMultiZone = (mentionsDz && mentionsOutside) || /\b(?:whole\s*table|total\s+across|entire\s*board)\b/i.test(tForZone);
    const isWideOutsideDz = /\b(?:12\s*[-–~]\s*24|outside\s*(?:the\s*)?dz\s*to\s*midline|across\s*midfield|front\s*field|midfield)\b/i.test(tForZone);
    const stayedOwnHalf =
      /\b(?:own\s*half|enemy(?:'s)?\s*half|their\s*half|didn't\s+cross|did\s+not\s+cross|not\s+cross(?:ing)?|not\s+across|without\s+crossing|no\s+risk)\b/i.test(
        tForZone
      );

    if (isWholeBoardMultiZone) {
      zone = 'any';
    } else if (
      !stayedOwnHalf &&
      /\b(?:across\s*(?:the\s*)?midline|past\s*(?:the\s*)?midline|my\s*half|our\s*half|>\s*24)\b/i.test(tForZone)
    ) {
      zone = 'enemy_half';
    } else if (/\b(?:4\s*[-–~]\s*8\s*(?:["”″]|inches?)?\s*outside|outside\s*(?:the\s*)?dz\s*4\s*[-–~]\s*8)\b/i.test(tForZone)) {
      zone = 'fd8';
    } else if (isWideOutsideDz) {
      zone = 'outside_dz';
    } else if (/\b(?:20\s*[-–~]\s*24|midline|infiltrat|own\s*half)\b/i.test(tForZone)) {
      zone = 'mid_own';
    } else if (/\b(?:16\s*[-–~]\s*20|fd\s*\+?\s*8|forward\s*deployment\s*\+?8)\b/i.test(tForZone)) {
      zone = 'fd8';
    } else if (/\b(?:12\s*[-–~]\s*16|fd\s*\+?\s*4|forward\s*deployment\s*\+?4|just\s*outside\s*(?:the\s*)?dz)\b/i.test(tForZone)) {
      zone = 'fd4';
    } else if (/\b(?:airborne|drop\s*troop|parachutist|combat\s*jump|flank\s*edge)\b/i.test(tForZone)) {
      zone = 'airborne';
    } else if (mentionsDz) {
      zone = 'dz';
    } else if (/\b(?:midfield|outside\s*(?:the\s*)?(?:dz|deployment\s*zone)|forward\s*deploy)\b/i.test(tForZone)) {
      zone = 'outside_dz';
    }

    let markerType = 'camo';
    if (zone === 'airborne') markerType = 'airborne';
    else if (/\b(?:madtrap|crazykoala|koala|wildparrot|repeater|fastpanda|turret|dazer)\b/i.test(t) && !/\bcamo\b/i.test(t)) markerType = 'perimeter';
    else if (/\b(?:hidden\s*deploy|\bhd\b|off[- ]?table)\b/i.test(t) && !/\b(?:camo|marker)\b/i.test(t)) markerType = 'hd';
    else if (/\b(?:holo|holoecho|holomask)\b/i.test(t)) markerType = 'holo';
    else if (/\b(?:impersonat|\bimp\b)\b/i.test(t)) markerType = 'imp';
    else if (/\bdecoy\b/i.test(t) && !/\bcamo\b/i.test(t)) markerType = 'decoy';

    let silhouette = 2;
    const tForSil =
      markerType === 'camo'
        ? t.replace(/\bs\s*1\b[^,.;]{0,16}(?:madtrap|koala|parrot|repeater)/gi, ' ')
        : t;
    const silMatches = [...tForSil.matchAll(/\bs\s*([0-8])\b|silhouette\s*([0-8])/gi)]
      .map((m) => Number(m[1] ?? m[2]))
      .filter((n) => Number.isFinite(n));
    const distinctSils = [...new Set(silMatches)];
    if (distinctSils.length >= 2) silhouette = null;
    else if (distinctSils.length === 1) silhouette = distinctSils[0];
    else if (markerType === 'airborne' || markerType === 'hd' || markerType === 'perimeter') silhouette = null;

    let proximityMode = 'unknown';
    const hasUncertain = /\b(?:can't tell|not sure|unmeasured|unknown|unsure|maybe)\b/i.test(t);
    const hasDispersed = /\b(?:dispersed|spread out|far apart|over\s*8|>\s*8|outside\s*8|not\s+within\s*8|more\s+than\s*8)\b/i.test(t);
    const hasClustered = /\b(?:clustered|tight|bunched|right next|touching|(?<!not\s+)within\s*8|<\s*8)\b/i.test(t);
    if (hasDispersed && !hasClustered && !hasUncertain) proximityMode = 'dispersed';
    else if (hasClustered && !hasDispersed && !hasUncertain) proximityMode = 'clustered';

    let mimetism = null;
    if (/\b(?:no\s+mimetism|mimetism\s*\(?0\)?|mim\s*0|camo\s*0|discover\s*(?:at\s*)?0)\b/i.test(t)) {
      mimetism = 0;
    } else if (/\b(?:mimetism\s*\(?-?6\)?|mim\s*-?6|camo\s*-?6)\b|-\s*6\b/i.test(t)) {
      mimetism = -6;
    } else if (/\b(?:mimetism\s*\(?-?3\)?|mim\s*-?3|camo\s*-?3)\b|-\s*3\b/i.test(t)) {
      mimetism = -3;
    }

    const clusterCount = parseTabletopCount(raw);
    return {
      tool: 'solve_marker_or_zone',
      args: { zone, markerType, silhouette, mimetism, clusterCount, proximityMode, respectBudget: true },
    };
  }

  // 4. Rules / ITS18 lookup
  if (/\b(?:rule|rules|n5\.3|its\s*18|its18|mission|overheat|discover|intuitive|team-ops|hotfix|range\s*band|double\s*bind|the\s*dig)\b/i.test(t)) {
    return { tool: 'search_n5_rules_and_its18', args: { query: raw } };
  }

  // 5. General unit/skill search in enemy faction
  return { tool: 'lookup_faction_unit', args: { query: raw } };
}

/**
 * Format deterministic tool output cleanly when running offline / without an API key.
 */
export function formatLocalDeterministicAnswer(toolName, result) {
  if (!result) return 'No result.';
  if (result.error) return `⚠️ ${result.error}`;

  if (toolName === 'analyze_enemy_lieutenants') {
    const lines = [L('### Lieutenant Deduction (Offline Core)', '### 尉官排查（离线核心引擎）')];
    for (const s of result.summaryPoints || []) lines.push(`- ${s}`);
    if (result.visibleCandidates?.length) {
      lines.push('\n**Visible Candidates:**');
      for (const c of result.visibleCandidates) {
        const tierLabel = c.tier === 'high' ? '🔴 High' : c.tier === 'medium' ? '🟡 Medium' : '⚪ Low';
        lines.push(`- ${tierLabel} **${c.unitName}** ×${c.countOnTable} (${c.ptsRange}pt / min ${c.minSwc} SWC) — ${c.reasons.join('; ')}`);
      }
    }
    if (result.eliminatedByWeapon?.length) {
      lines.push(`\n*(Eliminated by visible weapons/orders: ${result.eliminatedByWeapon.map((x) => x.unitName).join(', ')})*`);
    }
    if (result.hiddenCandidates?.length) {
      lines.push('\n**Hidden / Stealth Lt Possibilities (Within Remaining Budget):**');
      for (const h of result.hiddenCandidates.slice(0, 6)) {
        lines.push(`- **${h.unitName}** (${h.minPts}+pt / ${h.minSwc} SWC) [${h.stealthTags.join(', ') || 'Unlisted'}]`);
      }
    }
    if (result.commandAlerts?.length) {
      lines.push('\n**Command & Deception Alerts:**');
      for (const a of result.commandAlerts) {
        lines.push(`- **${a.title}**: ${a.detail}`);
      }
    }
    return lines.join('\n');
  }

  if (toolName === 'solve_marker_or_zone') {
    const cntStr = result.query.clusterCount > 1 ? ` · ${result.query.clusterCount} markers` : '';
    const mimStr =
      result.query.mimetism === 0
        ? ' · Mim 0'
        : result.query.mimetism === -3
          ? ' · Mim -3 (incl. Mines)'
          : result.query.mimetism === -6
            ? ' · Mim -6'
            : '';
    const lines = [`### ${result.factionName} · ${result.query.zoneLabel}${mimStr}${cntStr}`];
    if (result.budget) {
      lines.push(
        `> Est. remaining budget: **${result.budget.remainingPts} PTS** / **${result.budget.remainingSwc} SWC**${result.budget.orderGapTotal > 0 ? ` · ~${result.budget.orderGapTotal} hidden Order gap` : ''}`
      );
    }

    if (result.natureDiagnosis?.verdict) {
      lines.push(`\n**🎯 Marker Diagnosis**: ${result.natureDiagnosis.verdict}`);
    }

    if (result.multiMarkerCombos?.length) {
      lines.push(`\n**🧩 Top ${result.query.clusterCount}-Marker Combinations:**`);
      for (const c of result.multiMarkerCombos.slice(0, 4)) {
        const badge = c.likelihood === 'high' ? '🔴 High' : c.likelihood === 'medium' ? '🟡 Likely' : '⚪ Alt';
        lines.push(`- ${badge} **${c.headline}**\n  Breakdown: ${c.composition} · ~**${c.totalPts} PTS / ${c.totalSwc} SWC**`);
      }
    }

    lines.push('\n**1) Direct Legal Unit Candidates:**');
    if (result.directCandidates?.length) {
      for (const u of result.directCandidates) {
        lines.push(
          `- **${u.unitName}** (${u.type} · S${u.s} · AVA rem ${u.avaRemaining} · up to ${u.maxMarkersPerCopy} markers) | **${u.ptsRange} PTS · ${u.swcRange} SWC** | ${u.tags.join(' / ')}${u.threatBadges?.length ? ` | ⚠️ ${u.threatBadges.join(', ')}` : ''}\n  Weapons: ${u.keyWeapons.join(', ')}`
        );
      }
    } else {
      lines.push('- No direct stealth bodies match current zone + Mimetism + budget — inspect Extra Possibilities below!');
    }

    if (result.adjacentZoneCandidates?.length) {
      lines.push(`\n**📏 Eyeballing Boundary Watch**: ${result.adjacentZoneNote}`);
      for (const u of result.adjacentZoneCandidates) {
        lines.push(`- **${u.unitName}** (${u.ptsRange}pt/${u.swcRange}swc) — ${u.tags.join(' / ')}`);
      }
    }

    lines.push('\n**2) Extra Possibilities (Faction-Grounded Mechanics):**');
    if (result.extraPossibilities?.length) {
      for (const ep of result.extraPossibilities) {
        const mark = ep.priority === 'high' ? '🔴' : ep.priority === 'medium' ? '🟡' : '⚪';
        lines.push(`- ${mark} **${ep.category}**: ${ep.headline}`);
        for (const it of ep.items.slice(0, 5)) {
          lines.push(`  - ${it}`);
        }
      }
    } else {
      lines.push('- No extra Mines / Holos / Decoys / Impersonators in this zone.');
    }

    if (result.myCounters?.length) {
      lines.push('\n**3) Your Anti-Stealth Counter-Tools:**');
      for (const c of result.myCounters) {
        lines.push(`- **${c.unitName}** (WIP ${c.wip ?? '-'}): ${c.tools.join('; ')}`);
      }
    }
    return lines.join('\n');
  }

  if (toolName === 'record_enemy_reveal') {
    if (result.removed) {
      return `↩️ Removed from reveal log: **${result.removed.unitName}**\n> Updated remaining budget: **${result.updatedBudget.remainingPts} PTS** / **${result.updatedBudget.remainingSwc} SWC** · Order gap ${result.updatedBudget.orderGapTotal} · ITS slots left: ${result.updatedBudget.itsSlotsRemaining}`;
    }
    const rec = result.recorded;
    const tag = rec.isFuzzy ? '🟡 Logged (Fuzzy Range)' : '✅ Logged (Confirmed)';
    const optsPreview = (rec.matchedOptions || [])
      .slice(0, 5)
      .map((o) => `  - ${o.optionName}: **${o.pts}pt / ${o.swc}swc** (${o.weapons.join(', ')})`)
      .join('\n');
    return (
      `${tag}: **${rec.unitName}** (${rec.ptsRange} PTS / ${rec.swcRange} SWC${rec.offTableAtStart ? ' · started off-table T1, 0 order gap deduction' : ''})\n` +
      (optsPreview ? `Matching profiles:\n${optsPreview}\n` : '') +
      `> Updated remaining budget: **${result.updatedBudget.remainingPts} PTS** / **${result.updatedBudget.remainingSwc} SWC** · Order gap ${result.updatedBudget.orderGapTotal} · ITS slots left: ${result.updatedBudget.itsSlotsRemaining}`
    );
  }

  if (toolName === 'set_enemy_table_orders') {
    const acc = result.updatedOrderAccounting || {};
    const lines = ['### Observed Opponent Order Pool Synced'];
    if (acc.orderMathFormula) lines.push(`- ${acc.orderMathFormula}`);
    lines.push(`- Remaining est. budget: **${acc.remainingPts} PTS** / **${acc.remainingSwc} SWC** · ITS slots left: **${acc.itsSlotsRemaining}**`);
    for (const ins of acc.specialOrderInsights || []) {
      lines.push(`- **${ins.title}**: ${ins.detail}`);
    }
    return lines.join('\n');
  }

  if (toolName === 'search_n5_rules_and_its18') {
    const lines = [L('### Infinity N5.3 Rules & ITS18 Reference', '### Infinity N5.3 规则与 ITS18 任务速查')];
    for (const r of result.rules || []) {
      lines.push(`\n**${r.title}**\n${r.summary}`);
    }
    for (const m of result.missions || []) {
      lines.push(`\n**ITS18 Mission: ${m.name}**${m.isNew ? ' 🆕' : ''}\n${m.summary}`);
    }
    return lines.join('\n');
  }

  if (toolName === 'lookup_faction_unit') {
    if (!result.units?.length) return `No matches found in ${result.faction} for "${result.query || ''}".`;
    const lines = [`### ${result.faction} Lookup (${result.matchCount} match${result.matchCount === 1 ? '' : 'es'})`];
    for (const u of result.units.slice(0, 8)) {
      const st = u.stats;
      const roleStr = u.markerRoles?.length ? ` · [${u.markerRoles.join(' / ')} · up to ${u.maxMarkersPerCopy} markers]` : '';
      lines.push(`\n**${u.unitName}** (${u.type} · AVA ${u.ava} · S${st?.s ?? '-'} · MOV ${st?.mov} BS ${st?.bs} WIP ${st?.wip})${roleStr}`);
      for (const o of u.options.slice(0, 5)) {
        lines.push(`- ${o.optionName}: **${o.pts}pt / ${o.swc}swc**${o.isLt ? ' [Lt]' : ''}${o.isMinelayer ? ' [Minelayer]' : ''} — ${o.weapons.slice(0, 4).join(', ')}`);
      }
    }
    return lines.join('\n');
  }

  if (toolName === 'get_match_overview') {
    const el = result.enemyList;
    if (!el) return 'No opponent Courtesy List loaded yet. Import a roster or pick a faction on the Import tab.';
    const b = el.budget || {};
    const lines = [`### Opponent Courtesy List Overview (${el.faction} · Offline Core)`];
    const modeNote =
      b.turnObservationMode === 'going_first_blind'
        ? '🕵️ **Going-First Blind (opponent Order Pool not observed yet)** — deducing strictly from visible PTS/SWC & ITS slots'
        : `🎯 Observed Opponent Main Orders: **${b.observedTotalOrders}** (+${b.orderGapTotal} hidden on-table order-generating bodies)`;
    lines.push(`- ${modeNote}`);
    lines.push(
      `- Est. remaining budget: **${b.remainingPtsMin}–${b.remainingPtsMax} PTS** / **${b.remainingSwcMin}–${b.remainingSwcMax} SWC** · ITS 15-cap slots left: **${b.itsSlotsRemaining}**` +
        (b.holomaskPtsSlackMax > 0
          ? ` (up to **${b.holomaskAdjustedPtsMax} PTS** with HoloMask disguise slack)`
          : '')
    );
    if (b.lockedLtUnit) {
      lines.push(`- 👑 Locked sole Lt: **${b.lockedLtUnit.unitName}** (${b.lockedLtUnit.ptsMin}pt / ${b.lockedLtUnit.swcMin} SWC)`);
    }
    if (b.deploymentPhaseDropUnits?.length) {
      lines.push(`- 📡 Deployment-Phase Drop Beacons: ${b.deploymentPhaseDropUnits.map((d) => `${d.unitName} (${d.pts}pt)`).join(', ')}`);
    }
    lines.push(`- Visible non-companion models: ${b.visibleCount} (${(el.visibleUnits || []).slice(0, 8).join(' / ')}${(el.visibleUnits || []).length > 8 ? ' ...' : ''})`);
    lines.push('\n> Ask about specific camo marker counts/zones (e.g. "3 camo markers at 16-20 mim -3") or log opponent orders once Turn 1 begins.');
    return lines.join('\n');
  }

  return '```json\n' + JSON.stringify(result, null, 2) + '\n```';
}

export async function buildMatchContextPayload(matchState) {
  const contextBlocks = [];
  let enemyName = null;
  let myName = matchState?.myList?.factionName || null;
  let liveAnchorLines = [];

  if (matchState.missionName) {
    const itsDoc = await getIts18();
    const mInfo = (itsDoc?.missions || []).find((m) => m.name === matchState.missionName);
    contextBlocks.push(
      `<ITS18_MISSION name="${matchState.missionName}">\n${matchState.missionName}${mInfo ? `: ${mInfo.summary}` : ''}\n</ITS18_MISSION>`
    );
  }

  const bucketCap = 18;
  const mineWeaponRe = /\bmine\b|\bmines\b|cybermine/i;

  if (matchState.enemyList?.factionId) {
    const ef = await getFactionData(matchState.enemyList.factionId);
    enemyName = ef.name;
    const obsOrders = matchState.enemyObservedOrders || null;
    const tac = buildFactionTacticalIndex(ef, matchState.enemyList, matchState.enemyRevealed, obsOrders);
    const ltBrief = analyzeLieutenants(matchState.enemyList, ef, matchState.enemyRevealed, {
      simulateCourtesy: matchState.enemyList.listType === 'courtesy',
      observedOrders: obsOrders,
    });
    const topHiddenLtStr = (ltBrief.hiddenCandidates || [])
      .slice(0, 3)
      .map((h) => `${h.unitName}(${h.minPts}+pt/${h.minSwc}swc,${h.stealthTags.join('/')})`)
      .join(', ');
    const elimLtNames = [...new Set((ltBrief.eliminatedByWeapon || []).map((x) => x.unitName))];
    const elimCocNames = [...new Set((ltBrief.eliminatedCocByWeapon || []).map((x) => x.unitName))];
    const ltSummaryLine =
      `[Enemy Weapon-Verified Lt/CoC] Visible Lt candidates (ranked): ${ltBrief.visibleCandidates.map((c) => `${c.unitName}(${c.weaponLockedLt ? '100% Locked Lt' : c.weaponLockedLtOrCoc ? 'Lt or CoC' : c.tier}, min ${c.minSwc} SWC)`).join(', ') || 'None visible'}` +
      (topHiddenLtStr ? ` | Hidden stealth Lt candidates: ${topHiddenLtStr}` : '') +
      (elimLtNames.length ? ` | Eliminated non-Lt: ${elimLtNames.join(', ')}` : '') +
      ` | CoC status: ${ltBrief.cocCandidates?.map((c) => `${c.unitName}(${c.certainty})`).join(', ') || 'None visible'}` +
      (elimCocNames.length ? ` | Eliminated non-CoC: ${elimCocNames.join(', ')}` : '') +
      (tac.excludedVisibleMinelayers?.length ? ` | Excluded non-Minelayer: ${tac.excludedVisibleMinelayers.join(', ')}` : '');

    const allEfOpts = flattenFactionOptions(ef, { includeMercs: false, includeSpecOps: false, includeTeamOps: true });
    const efOptsByUnit = new Map();
    for (const o of allEfOpts) {
      if (!efOptsByUnit.has(o.unitId)) efOptsByUnit.set(o.unitId, []);
      efOptsByUnit.get(o.unitId).push(o);
    }
    const isCourtesyAmbiguous = matchState.enemyList.listType === 'courtesy';
    const visLines = matchState.enemyList.entries
      .filter((e) => !e.isPeripheralCompanion)
      .map((e) => {
        const uOpts = e.unitId != null ? efOptsByUnit.get(e.unitId) || [] : [];
        const compat =
          isCourtesyAmbiguous && e.optionAmbiguous && uOpts.length > 0
            ? (e.hasOpenWeaponsInSource || e.matchMethod === 'stat_fingerprint' || e.matchMethod === 'stat_plus_ai' || e.matchMethod === 'deepseek_semantic'
                ? uOpts.filter((o) => isOpenSignatureCompatible(e, o))
                : uOpts)
            : [];
        const checkAll = (pred, fallback) => (compat.length > 0 ? compat.every(pred) : Boolean(fallback));
        const syn = [];
        if (checkAll((o) => o.flags?.nco, e.flags?.nco)) syn.push('NCO');
        if (checkAll((o) => o.flags?.strategos > 0, e.flags?.strategos)) syn.push('Strategos');
        if (checkAll((o) => o.flags?.inspiringLeadership, e.flags?.inspiringLeadership)) syn.push('InspiringLeadership');
        if (!isCourtesyAmbiguous && e.flags?.ltExtra) syn.push(`Lt(${e.flags.ltExtra})`);
        if (checkAll((o) => o.flags?.tacticalAwareness, e.flags?.tacticalAwareness)) syn.push('TA+1');
        if (checkAll((o) => o.flags?.irregular, e.flags?.irregular)) syn.push('Irregular');
        if (e.flags?.impetuous) syn.push('Impetuous');
        if (e.flags?.frenzy) syn.push('Frenzy');
        if (checkAll((o) => o.flags?.holomask, e.flags?.holomask)) syn.push('HoloMask');
        if (checkAll((o) => o.flags?.holoprojector, e.flags?.holoprojector)) syn.push('Holoprojector');
        if (e.flags?.gJumper) syn.push('G:Jumper');
        if (e.flags?.booty) syn.push('Booty');
        if (e.flags?.msv) syn.push(`MSV${e.flags.msv}`);
        if (e.flags?.hacker) syn.push('Hacker');
        if (checkAll((o) => o.flags?.minelayer, e.flags?.minelayer)) syn.push('Minelayer');
        else if (compat.length > 0 && compat.every((o) => !o.flags?.minelayer) && (e.weapons || []).some((w) => mineWeaponRe.test(w))) {
          syn.push('Mine-weapon-NO-Minelayer');
        }
        if (checkAll((o) => o.flags?.coc, e.flags?.coc)) syn.push('CoC');
        if (checkAll((o) => o.flags?.counterintel, e.flags?.counterintel)) syn.push('Counterintel');
        if ((e.weapons || []).some((w) => /smoke/i.test(w))) syn.push('Smoke');
        const lockedLt = tac.budget?.lockedLtUnit;
        const costLabel =
          lockedLt && lockedLt.unitId === e.unitId && isCourtesyAmbiguous
            ? `${lockedLt.ptsMin === lockedLt.ptsMax ? lockedLt.ptsMin : `${lockedLt.ptsMin}-${lockedLt.ptsMax}`}pt/${lockedLt.swcMin}swc,LockedLt`
            : compat.length > 1
              ? (() => {
                  const pMin = Math.min(...compat.map((o) => o.pts));
                  const pMax = Math.max(...compat.map((o) => o.pts));
                  const sMin = Math.min(...compat.map((o) => o.swc));
                  const sMax = Math.max(...compat.map((o) => o.swc));
                  return `${pMin === pMax ? pMin : `${pMin}-${pMax}`}pt/${sMin === sMax ? sMin : `${sMin}-${sMax}`}swc`;
                })()
              : `${e.pts}pt/${e.swc}swc`;
        return `G${e.groupNo}:${e.unitName}(${costLabel}${syn.length ? ',' + syn.join('/') : ''})[${(e.weapons || []).slice(0, 4).join(',')}]`;
      });

    const tb = tac.budget || {};
    const gapText = (tb.groupGaps || [])
      .map((g) => `G${g.groupNo}(${g.visibleCount}/${g.effectiveOrderTotal ?? '?'} ord${g.gap > 0 ? `, gap ${g.gap}` : ''})`)
      .join(' ');
    const specialObsParts = [];
    if (tb.observedLtOrders != null) specialObsParts.push(`Lt Orders x${tb.observedLtOrders}`);
    if (tb.observedTacAware != null) specialObsParts.push(`TA x${tb.observedTacAware}`);
    if (tb.observedImpetuous != null) specialObsParts.push(`Impetuous x${tb.observedImpetuous}`);
    if (tb.observedIrregular != null) specialObsParts.push(`Irregular x${tb.observedIrregular}`);

    const isGoingFirstBlind = tb.turnObservationMode === 'going_first_blind';
    const visTrooperCnt = tb.visibleOrderGeneratingCount ?? tb.visibleCount ?? 0;
    const periphSuffix =
      tb.visibleNonOrderPeripheralCount > 0
        ? `; plus ${tb.visibleNonOrderPeripheralCount} non-order Servant/Peripheral model(s)`
        : '';
    const holoUnitsStr = (tb.holomaskUnitSummaries || []).length
      ? `[${tb.holomaskUnitSummaries.join(', ')}]`
      : 'HoloMask unit(s)';
    const orderAccountingLine =
      `[Enemy Order & Slot Ledger — Main Orders = Regular + Irregular ONLY] Visible order-generators: ${visTrooperCnt} (Reg ${tb.visibleRegularCount ?? 0} + Irr ${tb.visibleIrregularCount ?? 0}${periphSuffix}; visible TA=${tb.visibleTacAwareCount ?? 0}, Impetuous=${tb.visibleImpetuousCount ?? 0})` +
      ` | ITS 15-cap slots left: ${tb.itsSlotsRemaining ?? '?'}` +
      (tb.observedTotalOrders != null
        ? ` | Observed Main Orders: ${tb.observedTotalOrders}${tb.observedG1 != null || tb.observedG2 != null ? ` (G1=${tb.observedG1 ?? '?'}, G2=${tb.observedG2 ?? '?'})` : ''}${tb.strategosExtraRegular > 0 ? ` (incl. Strategos +${tb.strategosExtraRegular} Reg)` : ''} -> ~${tb.orderGapTotal} hidden on-table order-generating bodies`
        : ` | Going-First Blind (opponent order pool NOT observed yet — gap unknown; do NOT ask player to count orders right now!)`) +
      (tb.holomaskPtsSlackMax > 0
        ? `\n[HoloMask Budget Slack] Legal HoloMask units: ${holoUnitsStr} — replacing an expensive visible shell adds up to +${tb.holomaskPtsSlackMax} PTS slack (ceiling ${tb.holomaskAdjustedPtsMax} PTS).`
        : '') +
      (specialObsParts.length ? `\n[Observed Special Orders] ${specialObsParts.join(' · ')}` : '') +
      (tb.specialOrderInsights?.length
        ? `\n[Special Order Hard Locks] ${tb.specialOrderInsights.map((i) => `${i.title}: ${i.detail}`).join(' | ')}`
        : '');

    const mlUnitIds = new Set((tac.minelayers || []).map((m) => m.unitId));
    const compactBucket = (arr, { markNonMlMine = false } = {}) =>
      arr
        .slice(0, bucketCap)
        .map((u) => {
          const hasMineWep = (u.keyWeapons || []).some((w) => mineWeaponRe.test(w));
          const noMlNote = markNonMlMine && hasMineWep && !mlUnitIds.has(u.unitId) ? ',NO-Minelayer' : '';
          return `${u.unitName}(${u.ptsRange}pt/${u.swcRange}swc,AVA rem ${u.avaRemaining},S${u.s},${u.tags.join('/')}${noMlNote}${u.keyWeapons?.length ? `,Wep:${u.keyWeapons.slice(0, 3).join('/')}` : ''})`;
        })
        .join('; ') || 'None';

    const revealedBrief = (matchState.enemyRevealed || [])
      .map((r) => {
        const pStr = r.ptsMin != null && r.ptsMax != null && r.ptsMin !== r.ptsMax ? `${r.ptsMin}-${r.ptsMax}` : `${r.ptsMin ?? r.pts}`;
        const sStr = r.swcMin != null && r.swcMax != null && r.swcMin !== r.swcMax ? `${r.swcMin}-${r.swcMax}` : `${r.swcMin ?? r.swc}`;
        const stTag = r.status === 'suspected' ? 'suspected' : r.isFuzzy ? 'fuzzy' : 'confirmed';
        const otTag = r.offTableAtStart
          ? ',off-table T1'
          : r.replacesVisibleShell
            ? ',HoloMask replaced visible shell'
            : '';
        return `${r.unitName}(${pStr}pt/${sStr}swc,${stTag}${otTag}${r.note ? ',' + r.note : ''})`;
      })
      .join('; ');

    const mlWhitelistSummary = (tac.minelayers || [])
      .map((u) => {
        const mlTag = (u.tags || []).find((t) => /Minelayer/i.test(t)) || 'Minelayer';
        return `${u.unitName}(${u.ptsRange}pt/${u.swcRange}swc)[${mlTag}]`;
      })
      .join(', ');

    contextBlocks.push(
      `<ENEMY_COURTESY_LIST side="ENEMY_OPPONENT" faction="${ef.name}" listType="${matchState.enemyList.listType}">\n` +
      `Enemy Faction: ${ef.name} (Cap ${matchState.enemyList.maxPoints}pt/${matchState.enemyList.maxSwc}swc) | ${gapText} | Est. remaining: ${tb.remainingPts} PTS, ${tb.remainingSwc} SWC\n` +
      `${orderAccountingLine}\n` +
      `${ltSummaryLine}\n` +
      `Enemy Visible Units: ${visLines.join(' | ')}\n` +
      (revealedBrief ? `Enemy Revealed Mid-Game: ${revealedBrief}\n` : '') +
      `[Enemy Budget-Legal Hidden Threat Pool]\n` +
      `• Hidden Deployment (off-table, 0 T1 Orders): ${compactBucket(tac.hiddenDeployment, { markNonMlMine: true })}\n` +
      `• Camo / Stealth (on-table body gives Order): ${compactBucket(tac.camoAndInfil, { markNonMlMine: true })}\n` +
      `• [STRICT OPENING MINELAYER WHITELIST — ONLY these may place pre-game Mines]: ${compactBucket(tac.minelayers)}\n` +
      `• Decoy / Holoprojector / HoloMask: ${compactBucket(tac.decoysAndHolo)}\n` +
      `• Impersonation: ${compactBucket(tac.impersonators)}\n` +
      (tac.deploymentPhaseDrops?.length
        ? `• Deployment-Phase Drop Beacons (hidden on Courtesy List, land pre-T1 & generate T1 Regular Orders!): ${compactBucket(tac.deploymentPhaseDrops)}\n`
        : '') +
      `• Active-Turn Airborne (off-table, 0 T1 Orders): ${compactBucket(tac.airborne)}\n` +
      `</ENEMY_COURTESY_LIST>`
    );

    liveAnchorLines = [
      `• Side lock: Opponent=${ef.name} | Player=${myName || 'Not loaded'}`,
      `• Live Enemy Ledger: Remaining ${tb.remainingPts} PTS / ${tb.remainingSwc} SWC${tb.holomaskPtsSlackMax > 0 ? ` (up to ${tb.holomaskAdjustedPtsMax} PTS via ${holoUnitsStr} HoloMask)` : ''} · ${isGoingFirstBlind ? 'Going-First Blind (do not ask to count order tokens now!)' : `Order gap ${tb.orderGapTotal ?? 0} (${gapText})`} · ITS slots left: ${tb.itsSlotsRemaining ?? '?'}${revealedBrief ? ` · Revealed: ${revealedBrief}` : ''}`,
      `• Opening Minelayer Whitelist: ${mlWhitelistSummary || 'NONE (0 legal opening Minelayers in remaining budget)'}`,
      `• Hard N5 Reminders: Camo Mines are ALWAYS S2 & Mim-3; Camo Lt STILL gives 1 Lt Order; 0 Lt Order = Strategos; Decoy Coherency = 8" ZoC; keep concise tabletop style (~250-500 words) with decisive 🎯 Top Call first.`,
      ...(isZh()
        ? [
            '• Output Language: Respond in crisp, natural Simplified Chinese tabletop phrasing (保留官方英文单位名与武器名，开篇直接给出「🎯 一选结论」).',
          ]
        : []),
    ];
  } else {
    contextBlocks.push('<ENEMY_COURTESY_LIST side="ENEMY_OPPONENT">\nNo opponent Courtesy List loaded yet.\n</ENEMY_COURTESY_LIST>');
  }

  if (matchState.myList?.factionId) {
    const myEntries = (matchState.myList.entries || []).filter((e) => !e.isPeripheralCompanion);
    const myLines = myEntries.map((e) => {
      const tags = [];
      if (e.flags?.msv) tags.push(`MSV${e.flags.msv}`);
      if (e.flags?.sensor) tags.push('Sensor');
      if (e.flags?.biometric) tags.push('BioVisor');
      if (e.flags?.hacker) tags.push('Hacker');
      if (e.flags?.coc) tags.push('CoC');
      if (e.flags?.specialist && !e.flags?.hacker) tags.push('Specialist');
      if ((e.weapons || []).some((w) => /smoke|eclipse/i.test(w))) tags.push('Smoke');
      if ((e.weapons || []).some((w) => /chain rifle|flamethrower|nanopulser|pulzar|e\/marat|riotstopper/i.test(w))) {
        tags.push('IntuitiveTemplate');
      }
      const wStr = (e.weapons || []).slice(0, 2).join('/');
      return `G${e.groupNo}:${e.unitName}(${e.pts}pt${tags.length ? ',' + tags.join('/') : ''}${wStr ? `,${wStr}` : ''})`;
    });
    contextBlocks.push(
      `<MY_ROSTER side="PLAYER_SELF_DO_NOT_MIX_INTO_ENEMY" faction="${matchState.myList.factionName}" maxPoints="${matchState.myList.maxPoints || 300}">\n` +
      `Player's Own Faction: ${matchState.myList.factionName} (${myEntries.length} models)\n` +
      `Player Units: ${myLines.join(' | ')}\n` +
      `</MY_ROSTER>`
    );
  }

  const langDirective = isZh()
    ? '\n\n[UI Language Preference: Simplified Chinese]\nRespond in crisp, natural Simplified Chinese tabletop phrasing (保留官方英文单位名与武器名，开篇直接给出「🎯 一选结论」).'
    : '';

  return {
    systemContent: `${SYSTEM_PROMPT}${langDirective}\n\n${contextBlocks.join('\n\n')}`,
    liveAnchorBlock: liveAnchorLines.length
      ? `<LIVE_STATE_ANCHOR>\n${liveAnchorLines.join('\n')}\n</LIVE_STATE_ANCHOR>`
      : '',
    enemyName,
    myName,
  };
}

/**
 * Run one Harness turn via either 0ms offline deterministic engine or the active BYOK provider.
 */
export async function runHarnessTurn({
  userText,
  history = [],
  settings = {},
  matchState,
  onStateMutated = null,
  onToolEvent = null,
  onStreamDelta = null,
  signal = null,
  offlineOnly = false,
}) {
  const toolTrace = [];
  const context = { matchState, onStateMutated };
  const normSet = normalizeAiSettings(settings);

  if (offlineOnly || !isAiConfigured(normSet)) {
    const intent = inferLocalIntent(userText);
    if (onToolEvent) onToolEvent({ phase: 'start', name: intent.tool, args: intent.args });
    const toolResult = await executeHarnessTool(intent.tool, intent.args, context);
    toolTrace.push({ name: intent.tool, args: intent.args, ok: !toolResult?.error });
    if (onToolEvent) onToolEvent({ phase: 'end', name: intent.tool, ok: !toolResult?.error });
    return {
      mode: 'local_deterministic',
      answer: formatLocalDeterministicAnswer(intent.tool, toolResult),
      toolTrace,
      rawToolResult: toolResult,
    };
  }

  const cfg = getActiveProviderConfig(normSet);
  const isOverview = Boolean(matchState.enemyList?.factionId) && isOpenEndedOverviewQuery(userText);
  const { systemContent, liveAnchorBlock } = await buildMatchContextPayload(matchState);

  const userTurnParts = [];
  if (liveAnchorBlock && (history.length > 0 || isOverview)) {
    userTurnParts.push(liveAnchorBlock);
  }
  userTurnParts.push(userText);
  if (isOverview) {
    userTurnParts.push(
      '[Note: The full enemy Courtesy List, weapon-verified Lt rankings, and legal hidden threat pools are already injected above. Do not call redundant overview tools — jump straight into a sharp tabletop briefing with your 🎯 Top Call.]'
    );
  }

  const messages = [
    { role: 'system', content: systemContent },
    ...history.slice(-8).map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: userTurnParts.join('\n\n') },
  ];

  const model = cfg.activeModel;
  const effectiveEffort = cfg.reasoningEffort;
  let finalAnswer = '';
  let reasoning = '';
  let lastFinishReason = null;
  const maxToolSteps = 2;

  try {
    for (let step = 0; step <= maxToolSteps; step++) {
      if (onToolEvent) {
        onToolEvent({ phase: step === 0 ? 'model_start' : 'model_generating', step, model, effort: effectiveEffort });
      }
      const res = await callAiChat({
        settings: normSet,
        tier: 'active',
        messages,
        tools: step < maxToolSteps ? HARNESS_TOOL_SCHEMAS : null,
        stream: true,
        signal,
        onDelta: (delta) => {
          if (onStreamDelta) {
            onStreamDelta({
              step,
              content: delta.content,
              reasoning: delta.reasoning,
              hasToolCalls: delta.hasToolCalls,
              toolNames: delta.toolNames,
            });
          }
        },
      });

      const msg = res.message;
      lastFinishReason = res.finishReason;
      if (msg.reasoning_content) {
        reasoning = msg.reasoning_content;
      }

      if (msg.tool_calls && msg.tool_calls.length > 0 && step < maxToolSteps) {
        const assistantMsg = {
          role: 'assistant',
          content: msg.content || '',
          tool_calls: msg.tool_calls,
        };
        if (msg.reasoning_content != null) {
          assistantMsg.reasoning_content = msg.reasoning_content;
        }
        messages.push(assistantMsg);

        for (const tc of msg.tool_calls) {
          const fname = tc.function?.name;
          let fargs = {};
          let parseErr = null;
          try {
            fargs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
          } catch (e) {
            parseErr = e;
          }
          if (onToolEvent) onToolEvent({ phase: 'start', name: fname, args: fargs });
          const out = parseErr
            ? { error: `Invalid tool arguments JSON: ${parseErr.message}` }
            : await executeHarnessTool(fname, fargs, context);
          toolTrace.push({ name: fname, args: fargs, ok: !out?.error });
          if (onToolEvent) onToolEvent({ phase: 'end', name: fname, ok: !out?.error });

          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(out),
          });
        }
        continue;
      }

      finalAnswer = (msg.content || '').trim();
      break;
    }

    if (lastFinishReason === 'length') {
      if (onToolEvent) onToolEvent({ phase: 'start', name: 'auto_continue', args: {} });
      if (finalAnswer) {
        messages.push({ role: 'assistant', content: finalAnswer });
        messages.push({ role: 'user', content: 'Continue directly from where you stopped and finish the remaining points without repeating earlier text.' });
      } else {
        messages.push({
          role: 'user',
          content: 'Stop enumerating and immediately deliver 4 concise bullet points with your single 🎯 Top Call (under 300 words).',
        });
      }
      const baseSoFar = finalAnswer;
      const joiner = baseSoFar && !/[.!?\n:]$/.test(baseSoFar) ? ' ' : baseSoFar ? '\n' : '';
      const cont = await callAiChat({
        settings: normSet,
        tier: 'fast',
        messages,
        tools: null,
        stream: true,
        signal,
        onDelta: (delta) => {
          if (onStreamDelta && delta.content) {
            onStreamDelta({
              step: maxToolSteps + 1,
              content: baseSoFar ? `${baseSoFar}${joiner}${delta.content}` : delta.content,
              reasoning: delta.reasoning,
              hasToolCalls: false,
              toolNames: [],
            });
          }
        },
      });
      const extra = (cont.message.content || '').trim();
      if (extra) finalAnswer = baseSoFar ? `${baseSoFar}${joiner}${extra}` : extra;
    }
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    // Automatic graceful fallback if a custom/local model does not support tool calling
    if (/tool_call|tool_choice|function_call|reasoning_content|does not support tools|tools are not supported/i.test(err.message)) {
      const intent = inferLocalIntent(userText);
      const localOut = await executeHarnessTool(intent.tool, intent.args, context);
      toolTrace.push({ name: intent.tool, args: intent.args, ok: !localOut?.error });
      if (onToolEvent) onToolEvent({ phase: 'model_generating', step: 1, model, effort: effectiveEffort });
      const fallbackMsgs = [
        messages[0],
        ...history.slice(-8).map((h) => ({ role: h.role, content: h.content })),
        {
          role: 'user',
          content: `Player question: ${userText}\n\nAuthoritative local N5.3 engine output (lead with 🎯 Top Call, then concise alternatives — never invent profiles):\n${JSON.stringify(localOut)}`,
        },
      ];
      const res2 = await callAiChat({
        settings: normSet,
        tier: 'active',
        messages: fallbackMsgs,
        tools: null,
        stream: true,
        signal,
        onDelta: (delta) => {
          if (onStreamDelta) {
            onStreamDelta({
              step: 1,
              content: delta.content,
              reasoning: delta.reasoning,
              hasToolCalls: false,
              toolNames: [],
            });
          }
        },
      });
      finalAnswer = (res2.message.content || '').trim();
      reasoning = res2.message.reasoning_content || '';
    } else {
      throw err;
    }
  }

  let redTeamAudit = null;
  if (finalAnswer && matchState?.enemyList?.factionId && normSet.redTeamAudit !== false) {
    try {
      const ef = await getFactionData(matchState.enemyList.factionId);
      const obsOrders = matchState.enemyObservedOrders || null;
      const liveBudget = computeBudgetSnapshot(matchState.enemyList, matchState.enemyRevealed, ef, obsOrders);
      const liveLt = analyzeLieutenants(matchState.enemyList, ef, matchState.enemyRevealed, {
        simulateCourtesy: matchState.enemyList.listType === 'courtesy',
        observedOrders: obsOrders,
      });
      redTeamAudit = await runRedTeamReview({
        userText,
        draftAnswer: finalAnswer,
        matchState,
        enemyFactionData: ef,
        budget: liveBudget,
        ltBrief: liveLt,
        settings: normSet,
        signal,
        onToolEvent,
      });
      if (redTeamAudit?.answer && redTeamAudit.answer !== finalAnswer) {
        finalAnswer = redTeamAudit.answer;
        if (onStreamDelta) {
          onStreamDelta({
            step: maxToolSteps + 2,
            content: finalAnswer,
            reasoning,
            hasToolCalls: false,
            toolNames: [],
            redTeamRevised: true,
          });
        }
      }
      toolTrace.push({
        name: 'red_team_audit',
        args: { fixedCount: redTeamAudit?.fixedCount || 0 },
        ok: true,
        passed: redTeamAudit?.passed !== false,
        fixedCount: redTeamAudit?.fixedCount || 0,
        issues: redTeamAudit?.issues || [],
      });
    } catch (rtErr) {
      if (rtErr?.name === 'AbortError') throw rtErr;
      console.warn('Red-team audit skipped:', rtErr.message);
    }
  }

  return {
    mode: cfg.provider,
    providerName: cfg.preset.shortName,
    model,
    effort: effectiveEffort,
    reasoningEffort: effectiveEffort,
    answer: finalAnswer || 'AI returned an empty reply. Please retry.',
    reasoning,
    toolTrace,
    redTeamAudit,
  };
}
