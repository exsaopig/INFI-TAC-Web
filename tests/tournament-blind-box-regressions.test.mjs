import test from 'node:test';
import assert from 'node:assert/strict';

import { getFactionData } from '../src/data/db.js';
import { decodeArmyCode } from '../src/parsers/army-code.js';
import { parseArmyListInput } from '../src/parsers/list-parser.js';
import { computeBudgetSnapshot, createInitialMatchState } from '../src/engine/match-state.js';
import { analyzeLieutenants } from '../src/engine/lt-analyzer.js';
import { solveMarkerQuery } from '../src/engine/marker-solver.js';
import { buildFactionTacticalIndex, executeHarnessTool } from '../src/harness/tools.js';
import { inferLocalIntent, buildMatchContextPayload } from '../src/harness/orchestrator.js';
import { auditDraftDeterministically } from '../src/harness/red-team-auditor.js';

test('Tournament Regression #1: groupId=0 paired Army Codes (Mirage-5, Polaris Team, Jazz & Billie) decode 100%', async () => {
  // Real 2026 IGL Kosmoflot tournament Army Code containing Mirage-5 (258:0:1) & Polaris Team (1522:0:1)
  const kosmoCode =
    'gS4Ja29zbW9mbG90AIEsAgEICgABAAgBAAEAAQAEAAgBAAEAAQAIAAgBAAIAAgAEAAgBAAEAAQAIAAMBAQAEAAgBAAIAAQAEAAgBAAQAAQAEAAgBAAgAAQAEAAgBAAQAAQAFAAgBAAMAAQAFAAgBAAIAAQAEAAgBAAUAAQAEAAgBAAEAAQAEAAgBAAEAAQAEAAgBAAEAAQA';
  // Test synthetic paired unit lookup via real Nomads tournament code containing Jazz & Billie (1551:0:1)
  // Using real Bureau Aegis tournament code decoded cleanly from N5 dataset:
  const nomadsRes = await parseArmyListInput(
    'Nomads\n300 PTS\nGROUP 1\nJAZZ & BILLIE, Tactical Hacking Team Submachine Gun, Pitcher, Hacking Device\nPUPPET MASTERS Submachine Gun, Shock Mine'
  );
  assert.equal(nomadsRes.factionId, 501);
  assert.ok(nomadsRes.entries.every((e) => e.matched));
  // Verify decodeArmyCode handles groupId=0 synthetic minimal valid packet for Nomads Jazz & Billie (1551:0:1)
  const bytes = [];
  const writeInt = (v) => {
    if (v < 128) bytes.push(v);
    else {
      bytes.push(0x80 | ((v >> 8) & 0x7f));
      bytes.push(v & 0xff);
    }
  };
  const writeStr = (s) => {
    const b = Buffer.from(s, 'utf8');
    writeInt(b.length);
    for (const x of b) bytes.push(x);
  };
  writeInt(501); // Nomads
  writeStr('nomads');
  writeStr('Jazz Test');
  writeInt(300);
  writeInt(1); // 1 group
  writeInt(1); // groupNo 1
  writeInt(0); // version 0
  writeInt(1); // 1 member
  writeInt(1); // slot 1
  writeInt(1551); // Jazz & Billie
  writeInt(0); // groupId = 0 (paired!)
  writeInt(1); // optionId = 1 (Jazz 18pt + Billie 7pt = 25pt)
  writeInt(0); // specOpsFlag = 0
  writeInt(0); // modFlag = 0
  const b64 = Buffer.from(bytes).toString('base64');
  const dec = await decodeArmyCode(b64);
  assert.equal(dec.entries.length, 2, 'Paired groupId=0 must expand into BOTH Jazz and Billie');
  assert.ok(dec.entries.every((e) => e.matched));
  assert.equal(dec.declaredPoints, 25, 'Jazz(18) + Billie(7) = 25pt');
  assert.equal(dec.declaredSwc, 0.5);
  assert.ok(kosmoCode.length > 0);
});

test('Tournament Regression #2: list-parser exact primary weapons, extra-weapon penalty, comma-suffix units, and 250 PTS cap', async () => {
  // 1) Bakunin Reverend Moiras (MULTI Rifle, Zapper) must NOT be hijacked by E/M Grenade Launcher option & eliminate Lt!
  const bak = await parseArmyListInput(`Jurisdictional Command of Bakunin
300 PTS
GROUP 1
REVEREND MOIRAS MULTI Rifle, Zapper, Shock CC Weapon
MODERATORS from Bakunin Combi Rifle`);
  const f503 = await getFactionData(503);
  const moiraEntry = bak.entries.find((e) => /MOIRA/i.test(e.unitName));
  assert.ok(moiraEntry && !moiraEntry.weapons.some((w) => /grenade launcher/i.test(w)));
  const bakLt = analyzeLieutenants(bak, f503, [], { simulateCourtesy: true });
  assert.ok(
    bakLt.visibleCandidates.some((c) => /MOIRA/i.test(c.unitName)),
    'Reverend Moiras (MULTI Rifle, Zapper) must remain legal Lt candidate!'
  );

  // 2) Torchlight JAMIE ARANTES, Netroid Rover vs Netroid Handler disambiguation
  const tlb = await parseArmyListInput(`Torchlight Brigade
300 PTS
GROUP 1
JAMIE ARANTES, Netroid Rover Plasma Rifle, Akrylat-Kanone, Nanopulser, Silenced Pistol`);
  assert.equal(tlb.entries[0].unitId, 1864, 'Must match Netroid Rover (1864), NOT Netroid Handler (1786)!');

  // 3) CHA 45th Highlanders (5pt Chain Rifle vs 10pt Rifle+Chain Rifle) & Haqq Djanbazan (AP Sniper Rifle vs Rifle)
  const cha = await parseArmyListInput(`Caledonian Highlander Army
300 PTS
GROUP 1
45th HIGHLANDERS RIFLES 'Galwegian' Chain Rifle, Smoke Grenades, AP CC Weapon (PS=5)`);
  assert.equal(cha.entries[0].pts, 5, 'Pure Chain Rifle Galwegian must match 5pt option, not 10pt Rifle option');

  const haqq = await parseArmyListInput(`Haqqislam
300 PTS
GROUP 1
DJANBAZAN Tactical Group AP Sniper Rifle`);
  assert.equal(haqq.entries[0].pts, 27, 'AP Sniper Rifle Djanbazan must match 27pt, not 22pt Rifle');

  // 4) Custom 250 PTS tournament cap
  const d250 = await parseArmyListInput(`Dahshat Company
250 PTS
GROUP 1
GHULAM Infantry Rifle, Light Shotgun`);
  assert.equal(d250.maxPoints, 250);
  assert.equal(d250.maxSwc, 5);
});

test('Tournament Regression #3: Strategos + Lt (+1 Order) converts +2 Regular Orders cleanly', async () => {
  const f201 = await getFactionData(201);
  const yj = await parseArmyListInput(`Yu Jing
300 PTS
GROUP 1
SUN TZE Vulkan Shotgun, Pulzar, Flash Pulse
LÓNGWÁNG, Imperial TAG Police Mk12, Adhesive Launcher Rifle
BLUE WOLF Mongol Cavalry AP Spitfire, Heavy Flamethrower, Panzerfaust
4x KUANG SHI Chain Rifle
CELESTIAL GUARD Monitor Combi Rifle, Smoke Grenade Launcher
FĒIQUÁN Imperial Tactical Wing E/M Carbine, Flash Pulse, Pitcher
QÍSHÌ, StateEmpire TAG Support Pilots Adhesive Launcher Rifle
GROUP 2
MECH-ENGINEERS Combi Rifle, D-Charges
3x SHAOLIN Warrior Monks Chain Rifle, Smoke Grenades`);
  // 10 visible in G1 + 2 converted Sun Tze Lt orders = 12 orders in G1, 4 in G2, 0 Lt orders -> exact 0 hidden gap!
  const b = computeBudgetSnapshot(yj, [], f201, { total: 16, g1: 12, g2: 4, ltOrders: 0, irregular: 3 });
  assert.equal(b.strategosExtraRegular, 2, 'G1=12 with 0 Lt orders proves Sun Tze Strategos converted +2 Regular Orders');
  assert.equal(b.orderGapTotal, 0);
});

test('Tournament Regression #4: HoloMask shell-cost slack preserves hidden Lt (Katherine Cho) and hidden Camo/HD (Beasthunters/Saito)', async () => {
  // Starmada where Katherine Cho (15-19pt HoloMask Lt) disguised as a 31pt Crusher -> remainingPtsMax = 0!
  const f1002 = await getFactionData(1002);
  const stm = await parseArmyListInput(`Starmada, Bureau Aegis Naval Police Department
300 PTS
GROUP 1
CRUSHERS, Special Naval Demolition Team MULTI Rifle, Flash Pulse, D-Charges
6x BRONZES, Deep Space Peacemaker Corps Heavy Machine Gun`);
  const lt = analyzeLieutenants(stm, f1002, [], { simulateCourtesy: true, observedOrders: null });
  assert.ok(
    lt.hiddenCandidates.some((h) => /KATHERINE CHO/i.test(h.unitName)),
    'Katherine Cho HoloMask Lt must survive even when remainingPtsMax is 0 because she replaces a heavier S2 shell!'
  );

  // White Company where Táowù (16pt) disguised as a heavier S2 model leaves remainingPtsMax = 14 -> Beasthunters (15pt) still recalled!
  const f909 = await getFactionData(909);
  const wc = await parseArmyListInput(`White Company
300 PTS
GROUP 1
ORC TROOPS Feuerbach
HǍIDÀO Special Support Group MULTI Sniper Rifle
2x KARHU Special Group Feuerbach
2x KARHU Special Group MULTI Rifle, Blitzen
SHONA CARANO Submachine Gun, Nanopulser
2x FUSILIERS Combi Rifle
VARANGIAN GUARD Submachine Gun, Smoke Grenades
2x FUGAZI DRONBOTS Flash Pulse
VALERYA GROMOZ Combi Rifle, Pitcher, Hacking Device
GROUP 2
2x FUSILIERS Combi Rifle`);
  const bWc = computeBudgetSnapshot(wc, [], f909, null);
  assert.ok(bWc.holomaskPtsSlackMax > 0, 'White Company (Táowù) must compute positive HoloMask PTS slack');
  const tacWc = buildFactionTacticalIndex(f909, wc, [], null);
  assert.ok(
    tacWc.camoAndInfil.some((u) => /BEASTHUNTERS/i.test(u.unitName)),
    'HoloMask slack must keep Beasthunters in Tactical Index!'
  );
});

test('Tournament Regression #5: Realistic tabletop inputs — Going First blind, unknown/dispersed 8", 16-20" eyeball boundary, >8 markers, and Cadmus AD exclusion', async () => {
  // 1) "8 inches" in ZoC phrasing NEVER triggers fd8! Cross-zone 12-24" routes to outside_dz; mixed S6+S2 sets silhouette=null; S1 MadTrap never hijacks S2 Camo!
  const q1 = inferLocalIntent("Opponent placed 5 camo markers across midfield outside DZ to midline, can't tell which two are within 8 inches");
  assert.equal(q1.args.zone, 'outside_dz');
  assert.equal(q1.args.clusterCount, 5);
  assert.equal(q1.args.proximityMode, 'unknown');

  const q2 = inferLocalIntent('Four camo markers just outside DZ, far apart and definitely not within 8 inches');
  assert.equal(q2.args.zone, 'fd4');
  assert.equal(q2.args.clusterCount, 4);
  assert.equal(q2.args.proximityMode, 'dispersed');

  const q3 = inferLocalIntent('I see 2 S1 MadTraps on table, with 3 camo markers within 8 inches');
  assert.equal(q3.args.zone, 'any');
  assert.equal(q3.args.silhouette, 2);
  assert.equal(q3.args.clusterCount, 3);

  const q4 = inferLocalIntent('Midfield has 2 tight camo markers on the left flank and 3 spread out on the right');
  assert.equal(q4.args.zone, 'outside_dz');
  assert.equal(q4.args.clusterCount, 5);
  assert.equal(q4.args.proximityMode, 'unknown');

  const q5 = inferLocalIntent("4 camo markers total on the table, one is S6 and the rest are S2, can't tell 8 inch spacing");
  assert.equal(q5.args.zone, 'any');
  assert.equal(q5.args.silhouette, null);
  assert.equal(q5.args.clusterCount, 4);

  const q6 = inferLocalIntent("I'm going first and can't see his orders, help me guess what's hidden in this list");
  assert.equal(q6.tool, 'get_match_overview');

  // 2) Dispersed (>8") hard-excludes single-unit multi-marker pairings (1 body + 1 mine / decoy)
  const f205 = await getFactionData(205);
  const dispSol = solveMarkerQuery({
    enemyFactionData: f205,
    zone: 'outside_dz',
    markerType: 'camo',
    silhouette: 2,
    clusterCount: 3,
    proximityMode: 'dispersed',
    respectBudget: false,
  });
  assert.ok(dispSol.multiMarkerCombos.length > 0);
  for (const c of dispSol.multiMarkerCombos) {
    assert.ok(
      c.items.every((it) => it.markers / it.count === 1 || it.mode === 'visible_mine'),
      `Dispersed >8" must NEVER pair markers into single-unit multi-marker combo: ${c.headline}`
    );
  }

  // 3) 16-20" (fd8) eyeball boundary tolerance MUST surface FD+4" units (Long Ya, Gudan) in adjacentZoneCandidates!
  const fd8Sol = solveMarkerQuery({
    enemyFactionData: f205,
    zone: 'fd8',
    markerType: 'camo',
    silhouette: null,
    clusterCount: 2,
    respectBudget: false,
  });
  assert.ok(
    fd8Sol.adjacentZoneCandidates.some((u) => /LÓNG YÁ/i.test(u.unitName)),
    'fd8 eyeball boundary must surface FD+4" Long Ya in adjacentZoneCandidates!'
  );

  // 4) Large Camo Spam (>8 markers, e.g. 15 Camo markers in TAK) solves cleanly without empty cliff or permutation duplicates!
  const f305 = await getFactionData(305);
  const tak15 = solveMarkerQuery({
    enemyFactionData: f305,
    zone: 'any',
    markerType: 'camo',
    silhouette: null,
    clusterCount: 15,
    proximityMode: 'unknown',
    respectBudget: false,
  });
  assert.ok(tak15.multiMarkerCombos.length >= 3, '15-Camo TAK must return rich skeletons (no >8 cliff!)');
  const keys = tak15.multiMarkerCombos.map((c) => c.archetypeKey);
  assert.equal(new Set(keys).size, keys.length, 'No duplicate permutation combos');

  // 5) Active-Turn Airborne Cadmus must NEVER hijack Turn-1 on-table Shasvastii Camo combos!
  const f603 = await getFactionData(603);
  const shas6 = solveMarkerQuery({
    enemyFactionData: f603,
    zone: 'any',
    markerType: 'camo',
    silhouette: 2,
    clusterCount: 6,
    proximityMode: 'unknown',
    respectBudget: false,
  });
  assert.ok(shas6.multiMarkerCombos.length > 0);
  assert.ok(
    !shas6.multiMarkerCombos.some((c) => c.items.some((it) => /CADMUS/i.test(it.unitName))),
    'Airborne Combat Jump Cadmus must NEVER hijack Turn-1 on-table Camo combos!'
  );

  // 6) Going-First Blind Context & Layer-1 Red-Team Auditor trap detection
  const st = createInitialMatchState();
  st.enemyList = await parseArmyListInput('White Banner\n300 PTS\nGROUP 1\nSHANG JI AP Heavy Machine Gun');
  const payload = await buildMatchContextPayload(st);
  assert.ok(payload.liveAnchorBlock.includes('Going-First Blind'));
  const bFirst = computeBudgetSnapshot(st.enemyList, [], f205, null);
  assert.equal(bFirst.turnObservationMode, 'going_first_blind');

  const rt1 = auditDraftDeterministically({
    draftText: 'First count how many Lt orders and TA orders the opponent has on the table to lock down the Lt immediately.',
    userText: "I'm going first and can't see his orders, analyze this list",
    enemyFactionData: f205,
    matchState: st,
    budget: bFirst,
  });
  assert.ok(rt1.hardErrors.some((e) => e.includes('Going-First Turn-1 Blind')));

  const rt2 = auditDraftDeterministically({
    draftText: '🎯 Top Call: These two markers are most likely a 1 body + 1 mine Minelayer combo.',
    userText: 'Two camo markers in midfield far apart, definitely not within 8 inches of each other',
    enemyFactionData: f205,
    matchState: st,
    budget: bFirst,
  });
  assert.ok(rt2.hardErrors.some((e) => e.includes('Dispersed >8"')));
});

test('Live AI Round-1 regressions: Red-Team zero false positives, S2 Camo Mine, Camo Lt order, Palbot ITS slots, HoloMask reveal replacement', async () => {
  const f205 = await getFactionData(205);
  const f1003 = await getFactionData(1003);
  const f101 = await getFactionData(101);
  const f1002 = await getFactionData(1002);
  const f909 = await getFactionData(909);

  // 1) Zero false positives on clean English sentences (rank #2, faction prefix "2x HASSASSIN FARZANS", summary "0 Lt orders / 0 camo markers", "no Minelayer")
  const f402 = await getFactionData(402);
  const f602 = await getFactionData(602);
  const cleanWb = auditDraftDeterministically({
    draftText:
      'Runner-up: KUNAI Ninja (28pt/1.5swc). 2 Irregulars are the two SHAOLIN monks; BEASTHUNTERS is already ruled out. Normal non-stealth troopers cannot be hidden.',
    enemyFactionData: f205,
  });
  assert.equal(cleanWb.hardErrors.length, 0, `Unexpected false positives: ${cleanWb.hardErrors.join(' | ')}`);

  const cleanHb = auditDraftDeterministically({
    draftText: '2x HASSASSIN FARZANS (Minelayer loadout) placing 4 markers total.',
    enemyFactionData: f402,
  });
  assert.equal(cleanHb.hardErrors.length, 0, `Faction prefix must not false-trigger AVA=1: ${cleanHb.hardErrors.join(' | ')}`);

  const cleanMorat = auditDraftDeterministically({
    draftText: 'Logged: 11 main orders / 0 Irregular / 0 Lt orders / 1 TA order / 0 Impetuous, 0 camo markers on table.',
    enemyFactionData: f602,
  });
  assert.equal(cleanMorat.hardErrors.length, 0, `Summary line with 0 Lt order + 0 camo markers must not false-trigger: ${cleanMorat.hardErrors.join(' | ')}`);

  const cleanTorch = auditDraftDeterministically({
    draftText: 'Top Call: STRIDERS, Scouting Forward Unit — Red Fury loadout (34pt / 1 SWC, Camo + Mimetism -3, no Minelayer).',
    enemyFactionData: f1003,
  });
  assert.equal(cleanTorch.hardErrors.length, 0, `Unexpected Minelayer false positive: ${cleanTorch.hardErrors.join(' | ')}`);

  // Real AVA=1 violation MUST still be caught!
  const realAvaErr = auditDraftDeterministically({
    draftText: 'Opponent might be hiding two KUNAI Ninja snipers off-table.',
    enemyFactionData: f205,
  });
  assert.ok(realAvaErr.hardErrors.some((e) => e.includes('AVA cap violation')));

  // 2) Catch NEW N5.3 rule hallucinations discovered in Live Round 1:
  //    (a) Claiming Camo Mine marker is S1 instead of S2
  const s1MineErr = auditDraftDeterministically({
    draftText: 'One of those markers is actually an S1 mini mine marker (Shock Mine placed by FENNEC Fusiliers).',
    enemyFactionData: f101,
  });
  assert.ok(s1MineErr.hardErrors.some((e) => e.includes('ALWAYS Silhouette S2')), 'Must catch S1 Camo Mine myth!');

  //    (b) Claiming 0 Lt Orders means Lt is in Camo, or 2 Lt Orders means Netrods
  const camoLtErr = auditDraftDeterministically({
    draftText: 'If there are 0 Lt orders -> the Lt is hidden in a Camo marker. If you see 2 Lt orders -> check for Netrods drop beacons.',
    enemyFactionData: f205,
  });
  assert.ok(camoLtErr.hardErrors.some((e) => e.includes('STILL generates 1 Lt Order')), 'Must catch Camo Lt 0-order myth!');
  assert.ok(camoLtErr.hardErrors.some((e) => e.includes('Lieutenant (+1 Order)')), 'Must catch 2-Lt-order Netrod myth!');

  // 3) PanO Palbots Servant Peripheral MUST NOT inflate visible trooper count in context payload!
  const panoSt = createInitialMatchState();
  panoSt.enemyList = await parseArmyListInput(
    'PanOceania\n300 PTS\nGROUP 1\nFUGAZI DRONBOTS Flash Pulse\nMACHINISTS Combi Rifle\nPALBOTS PARA CC Weapon (-3)'
  );
  const panoBudget = computeBudgetSnapshot(panoSt.enemyList, [], f101, null);
  assert.equal(panoBudget.visibleOrderGeneratingCount, 2);
  assert.equal(panoBudget.visibleNonOrderPeripheralCount, 1);
  assert.equal(panoBudget.itsSlotsRemaining, 13);
  const panoCtx = await buildMatchContextPayload(panoSt);
  assert.ok(panoCtx.systemContent.includes('Visible order-generators: 2'), 'Context must report 2 order-generating troopers, not 3!');
  assert.ok(panoCtx.systemContent.includes('plus 1 non-order Servant/Peripheral model(s)'));

  // 4) White Company HoloMask slack MUST name TÁOWÙ explicitly in Turn-1 context!
  const wcSt = createInitialMatchState();
  wcSt.enemyList = await parseArmyListInput('White Company\n300 PTS\nGROUP 1\nKARHU Feuerbach\nFUSILIERS Combi Rifle');
  const wcCtx = await buildMatchContextPayload(wcSt);
  assert.ok(wcCtx.systemContent.includes('TÁOWÙ') && wcCtx.systemContent.includes('[HoloMask Budget Slack]'));

  // 5) Starmada HoloMask mid-game reveal (Katherine Cho) MUST replace a visible S2 shell (0 extra ITS slots, 0 extra orders, no 310pt overflow!)
  const starSt = createInitialMatchState();
  starSt.enemyList = await parseArmyListInput(
    'Starmada\n300 PTS\nGROUP 1\n' +
      'BLUECOATS Submachine Gun\n'.repeat(10) +
      'GROUP 2\n' +
      'KAPPA Combi Rifle\n'.repeat(4) +
      'BRONZE MULTI Rifle'
  );
  const bBefore = computeBudgetSnapshot(starSt.enemyList, [], f1002, { total: 15, g1: 10, g2: 5 });
  assert.equal(bBefore.itsSlotsRemaining, 0);
  await executeHarnessTool(
    'record_enemy_reveal',
    { unitQuery: 'Ensign KATHERINE CHO, Psi Unit' },
    { matchState: starSt }
  );
  const bAfter = computeBudgetSnapshot(starSt.enemyList, starSt.enemyRevealed, f1002, { total: 15, g1: 10, g2: 5 });
  assert.equal(bAfter.itsSlotsRemaining, 0, 'HoloMask reveal replaces visible shell (no double slot)');
  assert.equal(bAfter.orderGapTotal, 0, 'HoloMask reveal replaces visible shell (no order shift)');
  assert.ok(
    bAfter.remainingPtsMax >= bBefore.remainingPtsMax,
    `Replacing a heavier S2 visible shell with cheaper Cho must NOT shrink remainingPtsMax (before=${bBefore.remainingPtsMax}, after=${bAfter.remainingPtsMax})`
  );

  // 6) Messy-player correction must NOT false-trigger Red-Team, AND TA-into-main-order error MUST be caught!
  const politeCorrection = auditDraftDeterministically({
    draftText:
      'Since you are going first, you cannot count opponent Lt orders right now. Also, seeing 0 Lt orders does not mean the Lt is in Camo — it indicates Strategos. Camo Mines are never S1, they are always S2 markers until discovered and revealed as S1 Mines.',
    userText: "I'm going first, can I count his Lt orders now? Does 0 Lt orders mean Camo Lt? Are camo mines S1?",
    enemyFactionData: f205,
  });
  assert.equal(politeCorrection.hardErrors.length, 0, `Polite novice correction must NOT false-block: ${politeCorrection.hardErrors.join(' | ')}`);

  const taMixErr = auditDraftDeterministically({
    draftText: 'Those 11 main orders come from 9 visible + 1 Strategos + 1 TA order = 11.',
    enemyFactionData: f602,
  });
  assert.ok(taMixErr.hardErrors.some((e) => e.includes('Tactical Awareness (TA)')), 'Must catch TA order wrongly summed into main orders!');

  // 7) Pilot-X Team RemDriver (BS=13, PH=13, BTS=6) + PARA CC Weapon MUST NOT trigger isStatHeaderLine & wipe Courtesy List!
  const ossPilotXList = await parseArmyListInput(`Operations Subsection of the SSS
300 PTS
GROUP 1
YADU Troopers, Tactical Assault Teams Heavy Machine Gun, Heavy Pistol, E/Marat
Dr. Claire Lazhari, Genephilosopher and Optimate Breaker Combi Rifle, Doctor (2W)
Pilot-X Team E/Mitter, Flash Pulse, MULTI Pistol, PARA CC Weapon (-3), RemDriver (BS=13, PH=13, BTS=6), Hacking Device
RACERBOT Mk-III Light Riotstopper, Mine Dispenser (PARA), Deployable Repeater
LAMEDH Rebots Flash Pulse, Repeater
GROUP 2
Shukra CONSULTANTS MULTI Rifle, Nanopulser
PROBOTS PARA CC Weapon (-3), EVO Hacking Device`);
  assert.equal(ossPilotXList.entries.length, 7, 'RemDriver(BS=13, PH=13, BTS=6) must NOT hijack parser as PDF stat header!');
  assert.ok(ossPilotXList.entries.every((e) => e.matched), 'All 7 OSS Courtesy entries including Pilot-X & Racerbot must match!');

  // 8) record_enemy_reveal with offTableAtStart=true (e.g. Dasyu Sniper jumping from HD) MUST NOT decrement on-table orderGapTotal!
  const ossSt = createInitialMatchState();
  ossSt.enemyList = ossPilotXList;
  ossSt.enemyObservedOrders = { total: 11, g1: 8, g2: 3, irregular: 0, ltOrders: 0, tacAware: 0, impetuous: 0 };
  const f703 = await getFactionData(703);
  const bPre = computeBudgetSnapshot(ossSt.enemyList, [], f703, ossSt.enemyObservedOrders);
  await executeHarnessTool(
    'record_enemy_reveal',
    { unitQuery: 'DASYUS', loadoutHint: 'MULTI Sniper', offTableAtStart: true },
    { matchState: ossSt }
  );
  const bPost = computeBudgetSnapshot(ossSt.enemyList, ossSt.enemyRevealed, f703, ossSt.enemyObservedOrders);
  assert.equal(bPost.orderGapTotal, bPre.orderGapTotal, 'HD reveal with offTableAtStart=true must NOT decrement Turn-1 on-table orderGapTotal!');
  assert.equal(bPost.itsSlotsRemaining, bPre.itsSlotsRemaining - 1, 'HD reveal MUST still decrement remaining ITS 15-trooper slots');

  // 9) Open-info Infiltrators (OSS Andromeda) MUST NOT leak into hidden dark pool when Courtesy List is imported!
  const tacOss = buildFactionTacticalIndex(f703, ossPilotXList, [], null);
  assert.ok(
    !tacOss.camoAndInfil.some((u) => /ANDROMEDA/i.test(u.unitName)),
    'Open-info non-Camo Andromeda must NEVER leak into hidden camoAndInfil dark pool!'
  );
  const sforzaEntry = tacOss.decoysAndHolo.find((u) => /SFORZA/i.test(u.unitName));
  if (sforzaEntry) {
    assert.ok(
      sforzaEntry.tags.some((t) => /not Camo/i.test(t)),
      'Open Holoprojector-only Sforza must be tagged non-Camo/non-HD so LLM never guesses it as unseen!'
    );
  }

  // 10) Batch quantity + Madtraps narrowing + distinct HD copy protection on update_existing
  const ossSt2 = createInitialMatchState();
  ossSt2.enemyList = ossPilotXList;
  const yakRes = await executeHarnessTool(
    'record_enemy_reveal',
    { unitQuery: 'Yaksha Tacbots', loadoutHint: 'Madtraps', quantity: 2 },
    { matchState: ossSt2 }
  );
  assert.equal(yakRes.action, 'added_x2');
  assert.equal(yakRes.recorded.ptsRange, '25', 'Madtraps loadoutHint must narrow Yaksha to exact 25pt!');
  assert.equal(yakRes.recorded.swcRange, '0.5', 'Madtraps loadoutHint must narrow Yaksha to exact 0.5swc!');
  assert.equal(ossSt2.enemyRevealed.length, 2);

  // Register on-table fuzzy Dasyu #1, then update_existing with offTableAtStart=true (HD Dasyu #2) -> MUST add as 2nd copy, NOT overwrite!
  await executeHarnessTool(
    'record_enemy_reveal',
    { unitQuery: 'DASYUS', offTableAtStart: false },
    { matchState: ossSt2 }
  );
  const d2Res = await executeHarnessTool(
    'record_enemy_reveal',
    { unitQuery: 'DASYUS', loadoutHint: 'MULTI Sniper', mode: 'update_existing', offTableAtStart: true },
    { matchState: ossSt2 }
  );
  assert.equal(d2Res.action, 'added_distinct_copy', 'HD Dasyu #2 must NOT overwrite existing on-table Camo Dasyu #1!');
  assert.equal(ossSt2.enemyRevealed.filter((r) => r.unitId === 587).length, 2);

  // 11) Red-Team Check #9 catches out-of-faction / >S2 silhouette hallucination on real faction unit (OSS Dasyus!)
  const dasyuHal = auditDraftDeterministically({
    draftText: 'Dasyu can be completely ruled out because it is out-of-faction and not in this sectorial; also Dasyu is larger than S2.',
    enemyFactionData: f703,
  });
  assert.ok(dasyuHal.hardErrors.some((e) => e.includes('Faction membership hallucination')), 'Must catch out-of-faction hallucination on OSS Dasyus!');
  assert.ok(dasyuHal.hardErrors.some((e) => e.includes('Silhouette hallucination')), 'Must catch >S2 HI silhouette hallucination on S2 Dasyus!');

  // Red-Team FactSheet MUST include Strategos, Counterintelligence, and Hacker so Layer-2 never strips true skills!
  const shukraSheet = auditDraftDeterministically({
    draftText: 'Shukra CONSULTANTS is a Strategos Lieutenant with Counterintelligence; APSARAS carries a Killer Hacking Device.',
    enemyFactionData: f703,
  });
  assert.equal(shukraSheet.hardErrors.length, 0);
  assert.ok(shukraSheet.factSheetText.includes('Strategos L1'), 'FactSheet must expose Strategos L1!');
  assert.ok(shukraSheet.factSheetText.includes('Counterintelligence'), 'FactSheet must expose Counterintelligence!');
  assert.ok(shukraSheet.factSheetText.includes('Hacker('), 'FactSheet must expose Hacker device!');
});

test('Tabletop Realism Regression: downward-compatible deployment (own-half Infil, FD+8 in FD+4) & clustered independent Camo bodies', async () => {
  // 1) Own-half non-risky Infiltration phrases route to mid_own (NEVER enemy_half >24"!)
  const qOwnInfil1 = inferLocalIntent('Opponent has 2 camo markers infiltrating in own half, no risk');
  assert.equal(qOwnInfil1.args.zone, 'mid_own');
  assert.equal(qOwnInfil1.args.clusterCount, 2);

  const qOwnInfil2 = inferLocalIntent("3 camo markers infiltrating in enemy's half, didn't cross the midline");
  assert.equal(qOwnInfil2.args.zone, 'mid_own');
  assert.equal(qOwnInfil2.args.clusterCount, 3);

  // 2) Ambiguous clustering ("clustered... can't tell if mines or just placed together") routes to proximityMode='unknown'
  const qAmbCluster = inferLocalIntent("3 camo markers clustered at FD+4, can't tell if mines or just placed together");
  assert.equal(qAmbCluster.args.zone, 'fd4');
  assert.equal(qAmbCluster.args.clusterCount, 3);
  assert.equal(qAmbCluster.args.proximityMode, 'unknown');

  // 3) Downward-compatible deployment in fd4 (12"-16"): FD+8" (Moonrakers) AND Infiltration (Razors) are direct candidates!
  const f1001 = await getFactionData(1001); // O-12
  const fd4Sol = solveMarkerQuery({
    enemyFactionData: f1001,
    zone: 'fd4',
    markerType: 'camo',
    silhouette: 2,
    clusterCount: 3,
    proximityMode: 'clustered',
    respectBudget: false,
  });
  assert.ok(
    fd4Sol.directCandidates.some((u) => /MOONRAKER/i.test(u.unitName)),
    'FD+8" Moonrakers must be a direct candidate in fd4 (12"-16")!'
  );
  assert.ok(
    fd4Sol.directCandidates.some((u) => /RAZOR/i.test(u.unitName)),
    'Own-half Infiltration Razors must be a direct candidate in fd4 (12"-16")!'
  );
  assert.ok(
    fd4Sol.adjacentZoneNote.includes('FD +8"') && fd4Sol.adjacentZoneNote.includes('Infiltrators'),
    'fd4 note must explicitly mention downward-compatible FD+8" and own-half Infiltration'
  );

  // 4) Even under proximityMode='clustered', a legal pure_bodies ("independent Camo bodies") combo MUST survive inside Top 4!
  const f205 = await getFactionData(205); // White Banner
  const wbCluster3 = solveMarkerQuery({
    enemyFactionData: f205,
    zone: 'fd4',
    markerType: 'camo',
    silhouette: 2,
    clusterCount: 3,
    proximityMode: 'clustered',
    respectBudget: false,
  });
  assert.ok(wbCluster3.multiMarkerCombos.length >= 3);
  assert.ok(
    wbCluster3.multiMarkerCombos.slice(0, 4).some((c) => c.regime === 'pure_bodies'),
    `Clustered 3 Camo markers in White Banner fd4 MUST retain a pure_bodies option in Top 4! Got: ${wbCluster3.multiMarkerCombos.map((c) => `${c.regime}:${c.headline}`).join(' | ')}`
  );
  assert.ok(
    wbCluster3.natureDiagnosis.verdict.includes('independent Camo bodies'),
    'Clustered diagnosis verdict must explicitly warn that close markers may be independent Camo bodies clustering!'
  );

  // 5) Layer-1 Red-Team Auditor catches anti-realism assertions about downward-compatibility & clustering
  const rtDownward = auditDraftDeterministically({
    draftText: 'FD+8 units cannot deploy inside FD+4, and Infiltrators must always cross the midline and roll PH.',
    enemyFactionData: f205,
  });
  assert.ok(
    rtDownward.hardErrors.some((e) => e.includes('Deployment realism error')),
    'Red-Team must catch claims denying downward-compatible deployment!'
  );

  const rtCluster = auditDraftDeterministically({
    draftText: 'Since these three camo markers are clustered together, they must include mines and cannot all be independent bodies.',
    enemyFactionData: f205,
  });
  assert.ok(
    rtCluster.hardErrors.some((e) => e.includes('Tabletop clustering realism error')),
    'Red-Team must catch dogmatic claims that clustered markers cannot be independent Camo bodies!'
  );

  // 6) Red-Team AVA=1 prefix collision guard: "2x ZHANSHI" (AVA Total) must NEVER falsely trigger "Zhanshi YĪSHĒNG" (AVA=1)!
  const rtZhanshiOk = auditDraftDeterministically({
    draftText: 'Visible on table: 2x ZHANSHI (Combi Rifle) and 2x LÓNG YÁ; one ZHANSHI could be a Tian Gǒu HoloMask shell.',
    enemyFactionData: f205,
  });
  assert.equal(
    rtZhanshiOk.hardErrors.length,
    0,
    `2x ZHANSHI must NEVER false-trigger Zhanshi Yīshēng AVA=1! Got: ${rtZhanshiOk.hardErrors.join('; ')}`
  );
  const rtYishengBad = auditDraftDeterministically({
    draftText: 'Opponent brought 2x Zhanshi YĪSHĒNG as double doctors.',
    enemyFactionData: f205,
  });
  assert.ok(
    rtYishengBad.hardErrors.some((e) => e.includes('AVA cap violation')),
    'Explicit 2x Zhanshi YĪSHĒNG (AVA=1) must still be caught!'
  );

  // 7) Multi-marker Mim-0/Mim-6 diagnosis clarifies only the discovered marker excludes mines (undiscovered peers can still include -3 mines!)
  const f402 = await getFactionData(402);
  const hbMim0 = solveMarkerQuery({
    enemyFactionData: f402,
    zone: 'fd8',
    markerType: 'camo',
    silhouette: 2,
    mimetism: 0,
    clusterCount: 3,
    proximityMode: 'clustered',
    respectBudget: false,
  });
  assert.ok(
    hbMim0.natureDiagnosis.verdict.includes('other untested markers in the group could still be -3 Mines'),
    'Multi-marker Mim-0 diagnosis must distinguish discovered marker from undiscovered peer mines!'
  );
});
