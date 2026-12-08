/**
 * Live Match State manager, Open-Signature compatibility checker,
 * & remaining budget / per-group AVA / order-gap / special-order calculator.
 * Tracks my list, opponent courtesy/full list, active ITS 18 mission, and
 * units revealed during gameplay so inferences tighten automatically.
 */

// Primary open weapons & roles that distinguish profiles on Courtesy Lists
export function extractPrimaryOpenSignature(optOrEntry) {
  const ignore = new Set([
    'pistol', 'heavy pistol', 'assault pistol', 'breaker pistol', 'stun pistol', 'multi pistol', 'silenced pistol',
    'boarding pistol', 'cc weapon', 'ap cc weapon', 'shock cc weapon', 'para cc weapon', 'da cc weapon',
    'e/m cc weapon', 'exp cc weapon', 'knife', 'monofilament cc weapon', 'viral cc weapon', 't2 cc weapon',
    'smoke grenade', 'smoke grenades', 'eclipse grenade', 'eclipse grenades', 'grenades',
    'flash pulse', 'd-charges', 'nanopulser', 'drop bears',
    'crazykoala', 'madtraps', 'fastpanda', 'wildparrot', 'chest mine',
  ]);
  const baseName = (w) => String(w || '').replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
  const primaryWeapons = (optOrEntry.weapons || [])
    .map(baseName)
    .filter((w) => w && !ignore.has(w) && !/cc weapon|pistol/i.test(w) && (!/\bmine\b|\bmines\b|cybermine/i.test(w) || /dispenser/i.test(w)));

  const sk = [...(optOrEntry.skills || []), ...(optOrEntry.baseSkills || []), ...(optOrEntry.optionSkills || [])].map((s) =>
    String(s || '').toLowerCase()
  );
  const eq = [...(optOrEntry.equip || []), ...(optOrEntry.baseEquip || [])].map((e) =>
    String(e || '').toLowerCase()
  );
  const allText = [...(optOrEntry.weapons || []), ...sk, ...eq].map((x) => String(x || '').toLowerCase());

  const openRoles = [];
  for (const r of ['doctor', 'engineer', 'paramedic', 'forward observer']) {
    if (sk.some((s) => s.includes(r))) openRoles.push(r);
  }

  // Open-info special equipment/skills visible on official Courtesy Lists (used one-directionally
  // when explicitly listed on the source entry so shorthand lists remain 100% compatible!)
  const openGear = [];
  if (allText.some((x) => x.includes('tinbot'))) openGear.push('tinbot');
  if (allText.some((x) => x.includes('deployable repeater'))) openGear.push('deployable_repeater');
  else if (allText.some((x) => /\brepeater\b/.test(x))) openGear.push('repeater');
  if (allText.some((x) => /\bsensor\b/.test(x))) openGear.push('sensor');
  if (allText.some((x) => x.includes('remdriver'))) openGear.push('remdriver');
  if (allText.some((x) => x.includes('tagcom'))) openGear.push('tagcom');
  if (allText.some((x) => x.includes('madtrap'))) openGear.push('madtraps');
  if (allText.some((x) => x.includes('crazykoala'))) openGear.push('crazykoala');
  if (allText.some((x) => x.includes('wildparrot'))) openGear.push('wildparrot');

  let hackingTier = null;
  if (eq.some((e) => e.includes('evo hacking device'))) hackingTier = 'evo';
  else if (eq.some((e) => e.includes('killer hacking device'))) hackingTier = 'khd';
  else if (eq.some((e) => e.includes('hacking device plus'))) hackingTier = 'hd_plus';
  else if (eq.some((e) => e.includes('hacking device'))) hackingTier = 'hd';
  else if (sk.some((s) => s.includes('hacker')) || optOrEntry.flags?.hacker) hackingTier = 'any_hacker';

  return {
    primaryWeapons: [...new Set(primaryWeapons)],
    openRoles: [...new Set(openRoles)],
    openGear: [...new Set(openGear)],
    hackingTier,
  };
}

export function isOpenSignatureCompatible(entry, candOpt) {
  if (entry.groupId != null && candOpt.groupId != null && entry.groupId !== candOpt.groupId) {
    return false;
  }
  const eSig = extractPrimaryOpenSignature(entry);
  const lSig = extractPrimaryOpenSignature(candOpt);

  // Symmetric primary weapon match: open visible guns on model must match candidate profile!
  if (eSig.primaryWeapons.length > 0 && lSig.primaryWeapons.length > 0) {
    const eInL = eSig.primaryWeapons.every((w) => lSig.primaryWeapons.includes(w));
    const lInE = lSig.primaryWeapons.every((w) => eSig.primaryWeapons.includes(w));
    if (!eInL || !lInE) return false;
  } else if (eSig.primaryWeapons.length !== lSig.primaryWeapons.length) {
    // One carries a primary gun (e.g. HMG / Rifle) and the other has none (e.g. pure Flash Pulse bot)
    return false;
  }

  for (const role of ['doctor', 'paramedic', 'engineer', 'forward observer']) {
    const eHas = eSig.openRoles.includes(role);
    const lHas = lSig.openRoles.includes(role);
    if (eHas !== lHas) return false;
  }

  // One-directional open-gear match when entry explicitly shows TinBot/RemDriver/Sensor/Madtraps/etc.
  if (entry.rawCardBody && eSig.openGear.length > 0) {
    const rawLower = String(entry.rawCardBody).toLowerCase();
    for (const g of eSig.openGear) {
      const explicitInSource =
        (g === 'tinbot' && rawLower.includes('tinbot')) ||
        (g === 'deployable_repeater' && rawLower.includes('deployable repeater')) ||
        (g === 'repeater' && /\brepeater\b/.test(rawLower)) ||
        (g === 'sensor' && /\bsensor\b/.test(rawLower)) ||
        (g === 'remdriver' && rawLower.includes('remdriver')) ||
        (g === 'tagcom' && rawLower.includes('tagcom')) ||
        (g === 'madtraps' && rawLower.includes('madtrap')) ||
        (g === 'crazykoala' && rawLower.includes('crazykoala')) ||
        (g === 'wildparrot' && rawLower.includes('wildparrot'));
      if (explicitInSource && !lSig.openGear.includes(g)) return false;
    }
  }

  // Exact hacking device subtype check (KHD != HD != HD+ != EVO!)
  if (eSig.hackingTier || lSig.hackingTier) {
    if (!eSig.hackingTier || !lSig.hackingTier) return false;
    if (eSig.hackingTier !== 'any_hacker' && lSig.hackingTier !== 'any_hacker' && eSig.hackingTier !== lSig.hackingTier) {
      return false;
    }
  }
  return true;
}

/**
 * Units that carry Combat Jump (Private Information on Courtesy Lists) but whose N5
 * profile note requires deployment DURING THE DEPLOYMENT PHASE (Netrods 595, Ímetron 527).
 * Unlike Active-Turn AD troopers, they land before Turn 1 and DO generate Turn-1 table orders!
 */
export function isDeploymentPhaseCombatJump(flags, unitId = null) {
  if (!flags) return false;
  if (flags.deploymentPhaseCombatJump) return true;
  return Boolean(flags.combatJump && !flags.seedEmbryo && (unitId === 595 || unitId === 527));
}

const PRIVATE_COURTESY_SKILL_RE = /\b(lieutenant|chain of command|counterintelligence|holomask)\b/i;

/**
 * Returns the N5.3 Private Information reason if a trooper is omitted from an official
 * Infinity Army Courtesy List (Camo, Hidden Deployment, Impersonation, Airborne Deployment,
 * Seed-Embryo, or HoloMask disguised identity). Returns null for openly visible models.
 */
export function getCourtesyHideReason(entry) {
  if (!entry || entry.isPeripheralCompanion) return null;
  const f = entry.flags || {};
  if (f.hiddenDeploy) return 'Hidden Deployment';
  if (f.combatJump) {
    return isDeploymentPhaseCombatJump(f, entry.unitId) ? 'Deployment-Phase Combat Jump' : 'Combat Jump';
  }
  if (f.parachutist) return 'Parachutist';
  if (f.impersonation) return 'Impersonation';
  if (f.camo) return 'Camouflage';
  if (f.seedEmbryo) return 'Seed-Embryo';
  if (f.holomask) return 'HoloMask';
  return null;
}

/**
 * Converts a full roster (e.g. Army Code or full Infinity Army export) into a realistic
 * N5.3 Courtesy List simulation for Self-Audit mode:
 *  - Omits private-deployment troopers (Camo, HD, Impersonation, AD, Seed-Embryo, HoloMask)
 *  - Strips Lieutenant / CoC / Counterintelligence / HoloMask private tags & skills
 *  - Strips exact PTS / SWC so open-weapon Courtesy bounds are computed identically to an opponent
 *  - Computes realistic Turn-1 on-table Order Pool totals per Combat Group (excluding off-table HD & Active-Turn AD)
 */
export function buildSimulatedCourtesyList(list) {
  if (!list) return list;

  const strippedUnits = [];
  const hiddenUnitGroupKeys = new Set();
  const visibleEntries = [];
  const onTableOrdersByGroup = new Map();
  const seenGJumper = new Set();

  for (const e of list.entries || []) {
    const gno = e.groupNo || 1;
    const f = e.flags || {};
    const isNonOrderPeripheral = Boolean(
      e.isPeripheralCompanion ||
      f.generatesOrder === false ||
      (f.peripheral && f.peripheralType != null)
    );
    const isDupGJumper = Boolean(f.gJumper && e.unitId != null && seenGJumper.has(e.unitId));
    if (f.gJumper && e.unitId != null && !e.isPeripheralCompanion) {
      seenGJumper.add(e.unitId);
    }

    // Off-table units (Hidden Deployment, Active-Turn Combat Jump, Parachutist) do NOT generate T1 table orders.
    const isOffTableAtStart = Boolean(
      f.hiddenDeploy ||
      f.parachutist ||
      (f.combatJump && !isDeploymentPhaseCombatJump(f, e.unitId))
    );
    if (!isNonOrderPeripheral && !isDupGJumper && !isOffTableAtStart) {
      onTableOrdersByGroup.set(gno, (onTableOrdersByGroup.get(gno) || 0) + 1);
    }

    if (e.isPeripheralCompanion) {
      if (e.unitId != null && hiddenUnitGroupKeys.has(`${e.unitId}:${gno}`)) {
        continue;
      }
      visibleEntries.push({
        ...e,
        isRevealedLt: false,
        ptsVisibleInSource: false,
      });
      continue;
    }

    const hideReason = getCourtesyHideReason(e);
    if (hideReason) {
      if (e.unitId != null) hiddenUnitGroupKeys.add(`${e.unitId}:${gno}`);
      strippedUnits.push({
        unitId: e.unitId ?? null,
        unitName: e.unitName,
        groupNo: gno,
        reason: hideReason,
        pts: e.pts || 0,
        swc: e.swc || 0,
        isLt: Boolean(e.isRevealedLt || f.lt),
        offTableAtStart: isOffTableAtStart,
      });
      continue;
    }

    visibleEntries.push({
      ...e,
      isRevealedLt: false,
      ptsVisibleInSource: false,
      optionAmbiguous: true,
      skills: (e.skills || []).filter((s) => !PRIVATE_COURTESY_SKILL_RE.test(String(s || ''))),
      flags: e.flags
        ? {
            ...e.flags,
            lt: false,
            ltExtra: null,
            coc: false,
            counterintel: false,
            holomask: false,
          }
        : null,
    });
  }

  const groupNos = new Set([
    ...(list.combatGroups || []).map((g) => g.groupNo),
    ...(list.entries || []).map((e) => e.groupNo || 1),
  ]);
  const sortedGroupNos = [...groupNos].sort((a, b) => a - b);
  const existingGroupMap = new Map((list.combatGroups || []).map((g) => [g.groupNo, g]));

  const combatGroups = sortedGroupNos.map((gno) => {
    const prev = existingGroupMap.get(gno) || { groupNo: gno };
    const visInGroup = visibleEntries.filter((e) => !e.isPeripheralCompanion && (e.groupNo || 1) === gno).length;
    const onTableOrders = onTableOrdersByGroup.get(gno) ?? visInGroup;
    return {
      ...prev,
      groupNo: gno,
      declaredOrderTotal: onTableOrders,
      visibleCount: visInGroup,
    };
  });

  return {
    ...list,
    listType: 'courtesy',
    combatGroups,
    entries: visibleEntries,
    simulatedCourtesyMeta: {
      strippedUnits,
      strippedCount: strippedUnits.length,
      originalEntryCount: (list.entries || []).filter((e) => !e.isPeripheralCompanion).length,
      visibleEntryCount: visibleEntries.filter((e) => !e.isPeripheralCompanion).length,
    },
  };
}

/**
 * True if a companion Proxy of this G: Jumper unit (e.g. Proxy Mk.1/4/5) is already
 * visible on the Courtesy List or revealed mid-game (meaning an additional hidden Proxy
 * like Proxy Mk.2 is legal and shares the existing order, contributing 0 extra orders).
 */
export function hasVisibleCompanionGJumper(opt, enemyList = null, enemyRevealed = []) {
  if (!opt?.flags?.gJumper || opt.unitId == null) return false;
  const vis = (enemyList?.entries || []).filter((e) => !e.isPeripheralCompanion);
  for (const e of vis) {
    if (e.unitId === opt.unitId && (e.groupId == null || opt.groupId == null || e.groupId !== opt.groupId)) {
      return true;
    }
  }
  for (const r of enemyRevealed || []) {
    if (r.unitId === opt.unitId && (r.groupId == null || opt.groupId == null || r.groupId !== opt.groupId)) {
      return true;
    }
  }
  return false;
}

/**
 * Official Infinity N5 G: Jumper rule: a player MUST enlist 2–3 distinct Proxies in the same
 * Combat Group. If an enemy Courtesy List is imported and has ZERO visible/revealed companion
 * Proxies, AND no other Proxy group of that unit can hide off the Courtesy List (e.g. ALEPH
 * POST-HUMANS where Mk.1/Mk.4/Mk.5 are all open non-stealth models), then a lone hidden
 * Proxy Mk.2 is 100% ILLEGAL and must be excluded from hidden/marker candidate pools.
 */
export function isIllegalLoneGJumper(opt, allOptions = [], enemyList = null, enemyRevealed = []) {
  if (!opt?.flags?.gJumper || !enemyList || opt.unitId == null) return false;
  if (hasVisibleCompanionGJumper(opt, enemyList, enemyRevealed)) return false;
  const hasOtherHiddenGroup = (allOptions || []).some((other) => {
    if (other.unitId !== opt.unitId || other.groupId === opt.groupId) return false;
    const f = other.flags || {};
    return Boolean(
      f.camo ||
      f.hiddenDeploy ||
      f.holomask ||
      f.holoprojector ||
      f.impersonation ||
      f.combatJump ||
      f.parachutist ||
      f.seedEmbryo
    );
  });
  return !hasOtherHiddenGroup;
}

/**
 * Compute remaining AVA for an option, respecting per-group AVA on multi-group units
 * (e.g., ALEPH POST-HUMANS Proxy Mk.1/2/4/5, Yu Jing Kuang Shi + Celestial Guard).
 */
export function getOptionAvaRemaining(opt, budget, hasListBudget = false) {
  const rawAva = opt.ava;
  const isTotalAva = rawAva == null || rawAva <= 0 || Number(rawAva) >= 200;
  const totalAva = isTotalAva ? 6 : Number(rawAva);
  if (!hasListBudget || !budget) return Math.min(totalAva, 6);

  const isMultiGroup = budget.multiGroupUnitIds?.has?.(opt.unitId);
  const used =
    isMultiGroup && opt.groupId != null
      ? budget.usedAvaByGroupKey?.[`${opt.unitId}:${opt.groupId}`] || 0
      : budget.usedAvaByUnitId?.[opt.unitId] || 0;
  return Math.max(0, totalAva - used);
}

export function createInitialMatchState() {
  return {
    missionName: '',
    maxPoints: 300,
    maxSwc: 6,
    myList: null,
    enemyList: null,
    // Actual on-table Order Pool counts observed by the player during deployment / Turn 1
    // Main orders strictly count Regular + Irregular ONLY (never Lt / TacAware / Impetuous).
    // Optional special-order clues (ltOrders / tacAware / impetuous / irregular) power identity deduction!
    enemyObservedOrders: {
      total: null,
      g1: null,
      g2: null,
      irregular: null,
      ltOrders: null,
      tacAware: null,
      impetuous: null,
      note: '',
    },
    // Units revealed mid-game that were NOT in the initial courtesy list
    // Item: { id, unitId, unitName, optionId, optionName, pts, swc, note, timestamp, flags }
    enemyRevealed: [],
    // Known marker observations user logged on table
    // Item: { id, label, zone, silhouette, clusterCount, status: 'unknown'|'revealed'|'mine', revealedAs }
    tableMarkers: [],
  };
}

/**
 * Compute remaining hidden PTS, SWC, AVA usage, and order gaps for a parsed list + live reveals
 * + optional player-observed actual on-table order counts.
 */
export function computeBudgetSnapshot(list, revealed = [], factionData = null, observedOrders = null) {
  const parseOptInt = (v) => {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
  };
  const obsG1 = parseOptInt(observedOrders?.g1);
  const obsG2 = parseOptInt(observedOrders?.g2);
  const obsRawTotal = parseOptInt(observedOrders?.total);
  const obsTotal =
    obsRawTotal != null
      ? obsRawTotal
      : obsG1 != null || obsG2 != null
        ? (obsG1 || 0) + (obsG2 || 0)
        : null;
  const obsIrregular = parseOptInt(observedOrders?.irregular);
  const obsLtOrders = parseOptInt(observedOrders?.ltOrders);
  const obsTacAware = parseOptInt(observedOrders?.tacAware);
  const obsImpetuous = parseOptInt(observedOrders?.impetuous);

  if (!list) {
    const isOrderPoolObserved =
      obsTotal != null || obsLtOrders != null || obsTacAware != null || obsIrregular != null || obsImpetuous != null;
    return {
      maxPoints: 300,
      maxSwc: 6,
      visiblePtsMin: 0,
      visiblePtsMax: 0,
      visibleSwcMin: 0,
      visibleSwcMax: 0,
      revealedPts: 0,
      revealedPtsMin: 0,
      revealedPtsMax: 0,
      revealedSwc: 0,
      revealedSwcMin: 0,
      revealedSwcMax: 0,
      revealedOnTableCount: 0,
      revealedOffTableCount: 0,
      remainingPtsMin: 300,
      remainingPtsMax: 300,
      remainingSwcMin: 6,
      remainingSwcMax: 6,
      potentialSwcBonusMax: 0,
      holomaskPtsSlackMax: 0,
      holomaskSwcSlackMax: 0,
      holomaskAdjustedPtsMax: 300,
      holomaskAdjustedSwcMax: 6,
      holomaskUnitSummaries: [],
      isOrderPoolObserved,
      turnObservationMode: isOrderPoolObserved ? 'order_pool_observed' : 'going_first_blind',
      orderGapTotal: 0,
      orderGapSource: obsTotal != null ? 'observed' : 'none',
      observedTotalOrders: obsTotal,
      observedG1: obsG1,
      observedG2: obsG2,
      observedIrregular: obsIrregular,
      observedLtOrders: obsLtOrders,
      observedTacAware: obsTacAware,
      observedImpetuous: obsImpetuous,
      visibleRegularCount: 0,
      visibleIrregularCount: 0,
      visibleTacAwareCount: 0,
      visibleImpetuousCount: 0,
      visibleBaseOrderEstimate: 0,
      visibleNonOrderPeripheralCount: 0,
      itsSlotsRemaining: 15,
      specialOrderInsights: [],
      groupGaps: [],
      usedAvaByUnitId: {},
      usedAvaByGroupKey: {},
      multiGroupUnitIds: new Set(
        (factionData?.units || [])
          .filter((u) => (u.groups || []).filter((g) => (g.options || []).length > 0).length > 1)
          .map((u) => u.id)
      ),
      deploymentPhaseDropUnits: [],
      lockedLtUnit: null,
      visibleCount: 0,
      visibleOrderGeneratingCount: 0,
      revealedCount: 0,
    };
  }

  const maxPoints = list.maxPoints || 300;
  let maxSwc = list.maxSwc || Number((maxPoints / 50).toFixed(1));

  // Build full option index & multi-group registry per unitId for open-weapon-constrained Courtesy bounds
  const optionsByUnitId = new Map();
  const unitCostBounds = new Map();
  const multiGroupUnitIds = new Set();
  if (factionData) {
    for (const u of factionData.units || []) {
      const optBearingGroups = (u.groups || []).filter((g) => (g.options || []).length > 0);
      if (optBearingGroups.length > 1) multiGroupUnitIds.add(u.id);
      let minP = Infinity;
      let maxP = 0;
      let minS = Infinity;
      let maxS = 0;
      const flatOpts = [];
      for (const g of optBearingGroups) {
        for (const o of g.options || []) {
          if (o.pts < minP) minP = o.pts;
          if (o.pts > maxP) maxP = o.pts;
          if (o.swc < minS) minS = o.swc;
          if (o.swc > maxS) maxS = o.swc;
          flatOpts.push({
            unitId: u.id,
            groupId: g.id,
            optionId: o.id,
            pts: o.pts,
            swc: o.swc,
            weapons: o.weapons || [],
            skills: [...(g.baseSkills || []), ...(o.skills || [])],
            equip: [...(g.baseEquip || []), ...(o.equip || [])],
            flags: o.flags || {},
          });
        }
      }
      if (minP < Infinity) {
        unitCostBounds.set(u.id, { minP, maxP, minS, maxS });
        optionsByUnitId.set(u.id, flatOpts);
      }
    }
  }

  let visiblePtsMin = 0;
  let visiblePtsMax = 0;
  let visibleSwcMin = 0;
  let visibleSwcMax = 0;
  let visibleRegularCount = 0;
  let visibleIrregularCount = 0;
  let visibleTacAwareCount = 0;
  let visibleImpetuousCount = 0;
  let visibleOrderGeneratingCount = 0;
  let visibleItsTrooperCount = 0;
  let visibleNonOrderPeripheralCount = 0;
  let swcBonusCredit = 0;
  const usedAvaByUnitId = {};
  const usedAvaByGroupKey = {};
  const seenGJumperUnits = new Set();
  const seenGJumperByGroup = new Map();

  const visibleUnits = (list.entries || []).filter((e) => !e.isPeripheralCompanion);

  // Pre-compute open-signature-compatible options per visible entry, AND detect if a SINGLE
  // visible unit is 100% locked as the ONLY legal Lieutenant (zero stealth Lt options in faction,
  // or weapon-locked Lt, or Inspiring Leadership locked Lt) so its PTS/SWC & +SWC bonus tighten!
  const entryCompatMap = new Map();
  const canFilterEntry = (e) =>
    Boolean(
      e.hasOpenWeaponsInSource ||
      e.matchMethod === 'stat_fingerprint' ||
      e.matchMethod === 'stat_plus_ai' ||
      e.matchMethod === 'deepseek_semantic' ||
      e.matchMethod === 'army_code'
    );
  for (const e of visibleUnits) {
    if (e.unitId != null && optionsByUnitId.has(e.unitId)) {
      const uOpts = optionsByUnitId.get(e.unitId);
      const compat = canFilterEntry(e) ? uOpts.filter((o) => isOpenSignatureCompatible(e, o)) : [];
      entryCompatMap.set(e, compat.length > 0 ? compat : uOpts);
    }
  }

  const ltOrderCountOf = (o) => {
    if (o.flags?.strategos > 0) return 0;
    const ex = String(o.flags?.ltExtra || '');
    if (/\+2\s*order/i.test(ex)) return 3;
    if (/\+1\s*order/i.test(ex)) return 2;
    return 1;
  };
  const matchesObsLt = (o) => {
    if (obsLtOrders == null) return true;
    if (obsLtOrders === 0) return o.flags?.strategos > 0;
    if (obsLtOrders >= 2) return ltOrderCountOf(o) >= 2;
    return ltOrderCountOf(o) === 1;
  };

  let lockedLtUnit = null;
  let lockedLtEntryRef = null;
  let lockedLtMatchingOpts = null;
  if (factionData && visibleUnits.length > 0) {
    const hasExplicitLt = visibleUnits.some((e) => e.isRevealedLt);
    const hasFactionStealthLt = (factionData.units || []).some(
      (u) =>
        !u.isMercs &&
        !u.isSpecOps &&
        (u.groups || []).some((g) =>
          (g.options || []).some(
            (o) =>
              o.flags?.lt &&
              matchesObsLt(o) &&
              Boolean(
                o.flags.camo ||
                o.flags.holomask ||
                o.flags.holoprojector ||
                o.flags.impersonation ||
                o.flags.seedEmbryo
              )
          )
        )
    );
    const visIrregCountPre = visibleUnits.filter(
      (e) =>
        !(e.flags?.generatesOrder === false || (e.flags?.peripheral && e.flags?.peripheralType != null)) &&
        e.flags?.irregular
    ).length;
    const inspiringLockedPre =
      obsIrregular === 0 &&
      visIrregCountPre > 0 &&
      visibleUnits.some((e) => (entryCompatMap.get(e) || []).some((o) => o.flags?.lt && o.flags?.inspiringLeadership));

    if (!hasExplicitLt) {
      const visLtEntries = [];
      for (const e of visibleUnits) {
        const compat = entryCompatMap.get(e) || [];
        const ltMatches = compat.filter(
          (o) => o.flags?.lt && matchesObsLt(o) && (!inspiringLockedPre || o.flags?.inspiringLeadership)
        );
        if (ltMatches.length > 0) {
          const allCompatAreLt = canFilterEntry(e) && compat.length > 0 && compat.every((o) => o.flags?.lt);
          visLtEntries.push({ entry: e, ltMatches, allCompatAreLt });
        }
      }
      const weaponLockedOne = visLtEntries.find((x) => x.allCompatAreLt);
      const soleLegalOne =
        visLtEntries.length === 1 && (!hasFactionStealthLt || inspiringLockedPre) ? visLtEntries[0] : null;
      const chosenLocked = weaponLockedOne || soleLegalOne;
      if (chosenLocked) {
        lockedLtEntryRef = chosenLocked.entry;
        lockedLtMatchingOpts = chosenLocked.ltMatches;
        const ptsMin = Math.min(...chosenLocked.ltMatches.map((o) => o.pts));
        const ptsMax = Math.max(...chosenLocked.ltMatches.map((o) => o.pts));
        const swcMin = Math.min(...chosenLocked.ltMatches.map((o) => o.swc));
        const swcMax = Math.max(...chosenLocked.ltMatches.map((o) => o.swc));
        const minBonus = Math.min(...chosenLocked.ltMatches.map((o) => Number(o.flags?.swcBonus || 0)));
        lockedLtUnit = {
          unitId: chosenLocked.entry.unitId,
          unitName: chosenLocked.entry.unitName,
          ptsMin,
          ptsMax,
          swcMin,
          swcMax,
          swcBonus: minBonus > 0 ? minBonus : 0,
        };
        if (minBonus > 0) swcBonusCredit = Math.max(swcBonusCredit, minBonus);
      }
    }
  }

  for (const e of visibleUnits) {
    const isNonOrderPeripheral = Boolean(
      e.flags?.generatesOrder === false ||
      (e.flags?.peripheral && e.flags?.peripheralType != null)
    );
    const isGJumper = Boolean(e.flags?.gJumper);
    const firstGJumperInstance = isGJumper ? !seenGJumperUnits.has(e.unitId) : true;
    if (isGJumper && e.unitId != null) {
      seenGJumperUnits.add(e.unitId);
      if (!seenGJumperByGroup.has(e.groupNo)) seenGJumperByGroup.set(e.groupNo, new Set());
    }

    // Peripherals (Servant/Control/Cyberplug) & secondary Posthuman Proxy bodies generate 0 orders & 0 ITS slots!
    if (isNonOrderPeripheral) visibleNonOrderPeripheralCount += 1;
    const countsOrderAndSlot = !isNonOrderPeripheral && firstGJumperInstance;
    if (countsOrderAndSlot) {
      visibleOrderGeneratingCount += 1;
      visibleItsTrooperCount += 1;
      if (e.flags?.irregular) visibleIrregularCount += 1;
      else visibleRegularCount += 1;
    }
    if (e.flags?.tacticalAwareness) visibleTacAwareCount += 1;
    if (e.flags?.impetuous) visibleImpetuousCount += 1;
    if (e.flags?.swcBonus > 0 && (e.isRevealedLt || !e.optionAmbiguous)) {
      swcBonusCredit = Math.max(swcBonusCredit, Number(e.flags.swcBonus));
    }

    if (e.unitId != null) {
      usedAvaByUnitId[e.unitId] = (usedAvaByUnitId[e.unitId] || 0) + 1;
      if (e.groupId != null) {
        const gk = `${e.unitId}:${e.groupId}`;
        usedAvaByGroupKey[gk] = (usedAvaByGroupKey[gk] || 0) + 1;
      }
    }
    if (e === lockedLtEntryRef && lockedLtMatchingOpts?.length > 0 && !e.ptsVisibleInSource) {
      // 100% locked sole legal Lieutenant -> tighten PTS/SWC strictly to its Lt options!
      visiblePtsMin += Math.min(...lockedLtMatchingOpts.map((o) => o.pts));
      visiblePtsMax += Math.max(...lockedLtMatchingOpts.map((o) => o.pts));
      visibleSwcMin += Math.min(...lockedLtMatchingOpts.map((o) => o.swc));
      visibleSwcMax += Math.max(...lockedLtMatchingOpts.map((o) => o.swc));
    } else if (e.ptsVisibleInSource || !e.optionAmbiguous) {
      visiblePtsMin += e.pts || 0;
      visiblePtsMax += e.pts || 0;
      visibleSwcMin += e.swc || 0;
      visibleSwcMax += e.swc || 0;
    } else if (e.unitId != null && optionsByUnitId.has(e.unitId)) {
      // Tighten Courtesy-List bounds strictly to open-weapon-compatible options (5-11x more accurate!)
      const uOpts = optionsByUnitId.get(e.unitId);
      const compat = canFilterEntry(e) ? uOpts.filter((o) => isOpenSignatureCompatible(e, o)) : [];
      if (compat.length > 0) {
        visiblePtsMin += Math.min(...compat.map((o) => o.pts));
        visiblePtsMax += Math.max(...compat.map((o) => o.pts));
        visibleSwcMin += Math.min(...compat.map((o) => o.swc));
        visibleSwcMax += Math.max(...compat.map((o) => o.swc));
      } else {
        const b = unitCostBounds.get(e.unitId);
        visiblePtsMin += b.minP;
        visiblePtsMax += b.maxP;
        visibleSwcMin += b.minS;
        visibleSwcMax += b.maxS;
      }
    } else {
      visiblePtsMin += e.pts || 0;
      visiblePtsMax += e.pts || 0;
      visibleSwcMin += e.swc || 0;
      visibleSwcMax += e.swc || 0;
    }
  }
  maxSwc = Number((maxSwc + swcBonusCredit).toFixed(1));

  let revealedPtsMin = 0;
  let revealedPtsMax = 0;
  let revealedSwcMin = 0;
  let revealedSwcMax = 0;
  let revealedOnTableCount = 0;
  let revealedOffTableCount = 0;
  let revealedOnTableIrregular = 0;
  let revealedOnTableTacAware = 0;
  let revealedOnTableImpetuous = 0;
  let revealedItsSlots = 0;
  for (const r of revealed || []) {
    const pMin = r.ptsMin != null ? Number(r.ptsMin) : Number(r.pts || 0);
    const pMax = r.ptsMax != null ? Number(r.ptsMax) : Number(r.pts || 0);
    const sMin = r.swcMin != null ? Number(r.swcMin) : Number(r.swc || 0);
    const sMax = r.swcMax != null ? Number(r.swcMax) : Number(r.swc || 0);

    const isRevNonOrder = Boolean(r.flags?.generatesOrder === false);
    const isRevDupGJumper = Boolean(r.flags?.gJumper && r.unitId != null && seenGJumperUnits.has(r.unitId));
    if (r.flags?.gJumper && r.unitId != null) seenGJumperUnits.add(r.unitId);

    // Respect explicit offTableAtStart=false (e.g., on-table Camo Sphinx / Malignos / Dasyu revealed!)
    // Deployment-phase Combat Jump beacons (Netrods / Ímetron) MUST drop during Deployment Phase -> ON table!
    const isOffTable =
      r.offTableAtStart != null
        ? Boolean(r.offTableAtStart)
        : Boolean(
            (r.flags?.combatJump && !isDeploymentPhaseCombatJump(r.flags, r.unitId)) ||
            r.flags?.parachutist ||
            (r.flags?.hiddenDeploy && !r.flags?.camo)
          );

    // A HoloMask unit revealed on-table from a Courtesy List REPLACED an existing visible same-Silhouette shell!
    // Never double-count its ITS slot, on-table order, or full PTS on top of the fake shell it disguised as!
    const isHoloMaskShellReplacement = Boolean(list.listType === 'courtesy' && r.flags?.holomask && !isOffTable);
    if (isHoloMaskShellReplacement) {
      const targetS = r.s ?? r.stats?.s ?? 2;
      const sameSShells = visibleUnits.filter(
        (e) =>
          !(e.flags?.generatesOrder === false || (e.flags?.peripheral && e.flags?.peripheralType != null)) &&
          (e.stats?.s == null || e.stats.s === targetS)
      );
      if (sameSShells.length > 0) {
        const shellPtsBounds = sameSShells.map((e) => {
          const compat = entryCompatMap.get(e) || [];
          return {
            minP: compat.length ? Math.min(...compat.map((o) => o.pts)) : Number(e.pts || 0),
            maxP: compat.length ? Math.max(...compat.map((o) => o.pts)) : Number(e.pts || 0),
            minS: compat.length ? Math.min(...compat.map((o) => o.swc)) : Number(e.swc || 0),
            maxS: compat.length ? Math.max(...compat.map((o) => o.swc)) : Number(e.swc || 0),
          };
        });
        const minShellPts = Math.min(...shellPtsBounds.map((b) => b.minP));
        const maxShellPts = Math.max(...shellPtsBounds.map((b) => b.maxP));
        const minShellSwc = Math.min(...shellPtsBounds.map((b) => b.minS));
        const maxShellSwc = Math.max(...shellPtsBounds.map((b) => b.maxS));
        revealedPtsMin += pMin - maxShellPts;
        revealedPtsMax += pMax - minShellPts;
        revealedSwcMin += sMin - maxShellSwc;
        revealedSwcMax += sMax - minShellSwc;
      } else {
        revealedPtsMin += pMin;
        revealedPtsMax += pMax;
        revealedSwcMin += sMin;
        revealedSwcMax += sMax;
      }
    } else {
      revealedPtsMin += pMin;
      revealedPtsMax += pMax;
      revealedSwcMin += sMin;
      revealedSwcMax += sMax;
      if (!isRevNonOrder && !isRevDupGJumper) revealedItsSlots += 1;

      if (isOffTable) {
        revealedOffTableCount += 1;
      } else if (!isRevNonOrder && !isRevDupGJumper) {
        revealedOnTableCount += 1;
        if (r.flags?.irregular) revealedOnTableIrregular += 1;
        if (r.flags?.tacticalAwareness) revealedOnTableTacAware += 1;
        if (r.flags?.impetuous) revealedOnTableImpetuous += 1;
      }
    }

    if (r.unitId != null) {
      usedAvaByUnitId[r.unitId] = (usedAvaByUnitId[r.unitId] || 0) + 1;
      if (r.groupId != null) {
        const gk = `${r.unitId}:${r.groupId}`;
        usedAvaByGroupKey[gk] = (usedAvaByGroupKey[gk] || 0) + 1;
      }
    }
  }

  const round1 = (n) => Number(Math.max(0, n).toFixed(1));

  // Potential extra SWC bonus from visible unlocked Lt(+1/+1.5 SWC) or non-Lt +SWC units (e.g. Joan, Achilles, Maximus, Priya Harper)
  let potentialSwcBonusMax = 0;
  for (const e of visibleUnits) {
    const compat = entryCompatMap.get(e) || [];
    if (compat.length > 0 && compat.every((o) => Number(o.flags?.swcBonus || 0) > 0)) {
      const guaranteed = Math.min(...compat.map((o) => Number(o.flags?.swcBonus || 0)));
      swcBonusCredit = Math.max(swcBonusCredit, guaranteed);
    }
    for (const o of compat) {
      const b = Number(o.flags?.swcBonus || 0);
      if (b > swcBonusCredit) potentialSwcBonusMax = Math.max(potentialSwcBonusMax, b - swcBonusCredit);
    }
  }
  maxSwc = Number((Number((maxPoints / 50).toFixed(1)) + swcBonusCredit).toFixed(1));

  const remainingPtsMax = Math.max(0, maxPoints - visiblePtsMin - revealedPtsMin);
  const remainingPtsMin = Math.max(0, maxPoints - visiblePtsMax - revealedPtsMax);
  const remainingSwcMax = round1(maxSwc + potentialSwcBonusMax - visibleSwcMin - revealedSwcMin);
  const remainingSwcMin = round1(maxSwc - visibleSwcMax - revealedSwcMax);

  // HoloMask shell-cost slack: on a Courtesy List in a faction with HoloMask units (e.g. Táowù 16pt,
  // Hafza 16pt, Katherine Cho 19pt), a cheap HoloMask unit may disguise itself as a MORE expensive
  // same-Silhouette model on the Courtesy List — inflating visiblePtsMin and artificially hiding real dark units!
  let holomaskPtsSlackMax = 0;
  let holomaskSwcSlackMax = 0;
  const holomaskUnitSummaries = [];
  if (factionData && list.listType === 'courtesy' && visibleUnits.length > 0) {
    const minHoloPtsByS = new Map();
    const minHoloSwcByS = new Map();
    const holoUnitMap = new Map();
    for (const u of factionData.units || []) {
      if (u.isMercs || u.isSpecOps) continue;
      for (const g of u.groups || []) {
        const s = g.stats?.s;
        if (s == null) continue;
        for (const o of g.options || []) {
          if (!o.flags?.holomask) continue;
          if (!minHoloPtsByS.has(s) || o.pts < minHoloPtsByS.get(s)) minHoloPtsByS.set(s, o.pts);
          if (!minHoloSwcByS.has(s) || o.swc < minHoloSwcByS.get(s)) minHoloSwcByS.set(s, o.swc);
          if (!holoUnitMap.has(u.id)) {
            holoUnitMap.set(u.id, { name: u.name, minP: o.pts, maxP: o.pts, s });
          } else {
            const rec = holoUnitMap.get(u.id);
            rec.minP = Math.min(rec.minP, o.pts);
            rec.maxP = Math.max(rec.maxP, o.pts);
          }
        }
      }
    }
    for (const hu of holoUnitMap.values()) {
      const pStr = hu.minP === hu.maxP ? `${hu.minP}pt` : `${hu.minP}-${hu.maxP}pt`;
      holomaskUnitSummaries.push(`${hu.name}(${pStr},S${hu.s})`);
    }
    if (minHoloPtsByS.size > 0) {
      for (const e of visibleUnits) {
        const s = e.stats?.s;
        if (s == null || !minHoloPtsByS.has(s)) continue;
        const compat = entryCompatMap.get(e) || [];
        const eMinPts = compat.length ? Math.min(...compat.map((o) => o.pts)) : Number(e.pts || 0);
        const eMinSwc = compat.length ? Math.min(...compat.map((o) => o.swc)) : Number(e.swc || 0);
        const ptsDelta = Math.max(0, eMinPts - minHoloPtsByS.get(s));
        const swcDelta = Math.max(0, eMinSwc - (minHoloSwcByS.get(s) || 0));
        if (ptsDelta > holomaskPtsSlackMax) holomaskPtsSlackMax = ptsDelta;
        if (swcDelta > holomaskSwcSlackMax) holomaskSwcSlackMax = swcDelta;
      }
    }
  }
  const holomaskAdjustedPtsMax = remainingPtsMax + holomaskPtsSlackMax;
  const holomaskAdjustedSwcMax = round1(remainingSwcMax + holomaskSwcSlackMax);

  // Order gap per combat group (exclude non-order peripherals & duplicate G:Jumper bodies!)
  const obsByGroup = { 1: obsG1, 2: obsG2 };
  const baseGroups =
    list.combatGroups && list.combatGroups.length
      ? list.combatGroups
      : [
          { groupNo: 1, declaredOrderTotal: null },
          ...(obsG2 != null || visibleUnits.some((e) => e.groupNo === 2) ? [{ groupNo: 2, declaredOrderTotal: null }] : []),
        ];
  const groupNos = new Set(baseGroups.map((g) => g.groupNo));
  if (obsG2 != null && !groupNos.has(2)) baseGroups.push({ groupNo: 2, declaredOrderTotal: null });

  const globalSeenGJumperForGroups = new Set();
  const groupGaps = baseGroups.map((g) => {
    let visibleOrderModelsInGroup = 0;
    for (const e of visibleUnits) {
      if (e.groupNo !== g.groupNo) continue;
      if (e.flags?.generatesOrder === false || (e.flags?.peripheral && e.flags?.peripheralType != null)) continue;
      if (e.flags?.gJumper && e.unitId != null) {
        if (globalSeenGJumperForGroups.has(e.unitId)) continue;
        globalSeenGJumperForGroups.add(e.unitId);
      }
      visibleOrderModelsInGroup += 1;
    }
    const observedForGroup = obsByGroup[g.groupNo] ?? null;
    const effectiveOrderTotal = observedForGroup != null ? observedForGroup : g.declaredOrderTotal;
    const gap = effectiveOrderTotal != null ? Math.max(0, effectiveOrderTotal - visibleOrderModelsInGroup) : null;
    return {
      groupNo: g.groupNo,
      declaredOrderTotal: g.declaredOrderTotal,
      observedOrderTotal: observedForGroup,
      effectiveOrderTotal,
      visibleCount: visibleOrderModelsInGroup,
      gap,
    };
  });

  const itsSlotsRemaining = Math.max(0, 15 - visibleItsTrooperCount - revealedItsSlots);

  // Account for Strategos (obsLtOrders === 0 converts ALL Special Lt orders into Regular main orders!)
  // Strictly checks open-weapon-compatible visible Strategos options, AND enforces 10-man group cap /
  // 15-trooper ITS cap / cheapest hidden on-table unit cost to disambiguate +1 vs +2 Regular Orders (e.g. Kornak / Sun Tze)!
  const factionStrategosLts = [];
  let cheapestOnTableHiddenPts = Infinity;
  if (factionData) {
    for (const u of factionData.units || []) {
      if (u.isMercs || u.isSpecOps) continue;
      for (const g of u.groups || []) {
        for (const o of g.options || []) {
          const f = o.flags || {};
          if (f.lt && f.strategos > 0) {
            factionStrategosLts.push({ unitId: u.id, opt: o });
          }
          if (
            f.generatesOrder !== false &&
            (f.camo || f.seedEmbryo || f.impersonation || isDeploymentPhaseCombatJump(f, u.id))
          ) {
            if (o.pts < cheapestOnTableHiddenPts) cheapestOnTableHiddenPts = o.pts;
          }
        }
      }
    }
  }
  const hasFactionStrategos = factionStrategosLts.length > 0;
  let strategosExtraRegular = 0;
  let strategosExtraRegularRange = null;
  if (obsLtOrders === 0 && hasFactionStrategos) {
    const visStratEntries = [];
    for (const e of visibleUnits) {
      const compat = entryCompatMap.get(e) || [];
      const stratOpts = compat.filter((o) => o.flags?.lt && o.flags?.strategos > 0);
      if (stratOpts.length > 0) visStratEntries.push({ entry: e, opts: stratOpts });
    }
    const poolOpts =
      visStratEntries.length > 0
        ? visStratEntries.flatMap((x) => x.opts)
        : factionStrategosLts.map((x) => x.opt);
    const minStrat = Math.min(...poolOpts.map((o) => (/\+1\s*order/i.test(String(o.flags?.ltExtra || '')) ? 2 : 1)));
    const maxStrat = Math.max(...poolOpts.map((o) => (/\+1\s*order/i.test(String(o.flags?.ltExtra || '')) ? 2 : 1)));

    if (minStrat === maxStrat) {
      strategosExtraRegular = minStrat;
    } else {
      // Both +1 and +2 Strategos options match open weapons (e.g. Morat Kornak Mk12, Yu Jing Sun Tze Vulkan Shotgun)!
      // Deduce +2 deterministically whenever +1 is mathematically impossible or exceeds budget/trooper caps:
      const stratGroupNos = new Set(visStratEntries.map((x) => x.entry.groupNo));
      const groupCapForcesTwo = groupGaps.some(
        (g) => stratGroupNos.has(g.groupNo) && g.observedOrderTotal != null && g.observedOrderTotal >= 12
      );
      const itsCapForcesTwo = obsTotal != null && obsTotal >= 17; // 15 troopers + 1 Strategos max = 16!
      const rawDeltaIfOne =
        obsTotal != null
          ? Math.max(0, obsTotal - 1 - (visibleRegularCount + visibleIrregularCount) - revealedOnTableCount)
          : 0;
      const budgetForcesTwo =
        obsTotal != null &&
        rawDeltaIfOne >= 1 &&
        (rawDeltaIfOne > itsSlotsRemaining ||
          (cheapestOnTableHiddenPts < Infinity && rawDeltaIfOne * cheapestOnTableHiddenPts > remainingPtsMax));
      // Also check per-group 10-man cap: if Strategos group has observedOrderTotal === 11 and adding hidden trooper(s)
      // to reach 10 real bodies in that group would exceed remaining ITS slots or remaining budget -> forces +2!
      const perGroupBudgetForcesTwo = groupGaps.some((g) => {
        if (!stratGroupNos.has(g.groupNo) || g.observedOrderTotal == null) return false;
        const neededHiddenInGIfOne = Math.max(0, g.observedOrderTotal - 1 - g.visibleCount);
        return (
          neededHiddenInGIfOne > 0 &&
          (g.visibleCount + neededHiddenInGIfOne > 10 ||
            (cheapestOnTableHiddenPts < Infinity && neededHiddenInGIfOne * cheapestOnTableHiddenPts > remainingPtsMax))
        );
      });

      if (groupCapForcesTwo || itsCapForcesTwo || budgetForcesTwo || perGroupBudgetForcesTwo) {
        strategosExtraRegular = 2;
      } else {
        // Keep conservative 1 and expose exact range [1, 2] unless mathematically forced above!
        strategosExtraRegular = minStrat;
        strategosExtraRegularRange = [minStrat, maxStrat];
      }
    }
    // Sync Strategos-converted regular orders into the Strategos Lt's combat group gap so G1/G2
    // never shows a fake +1/+2 hidden-trooper gap when Strategos lives in that group!
    if (strategosExtraRegular > 0) {
      const stratGroups = [...new Set(visStratEntries.map((x) => x.entry.groupNo))];
      if (stratGroups.length === 1) {
        const sg = groupGaps.find((g) => g.groupNo === stratGroups[0]);
        if (sg && sg.gap != null) {
          sg.strategosConverted = strategosExtraRegular;
          sg.gap = Math.max(0, sg.gap - strategosExtraRegular);
        }
      }
    }
  }

  const isOrderPoolObserved =
    obsTotal != null || obsLtOrders != null || obsTacAware != null || obsIrregular != null || obsImpetuous != null;
  const turnObservationMode = isOrderPoolObserved ? 'order_pool_observed' : 'going_first_blind';

  const visibleBaseOrderEstimate = visibleRegularCount + visibleIrregularCount;
  let orderGapTotal = 0;
  let orderGapSource = 'none';
  if (obsTotal != null) {
    orderGapTotal = Math.max(0, obsTotal - strategosExtraRegular - visibleBaseOrderEstimate - revealedOnTableCount);
    orderGapSource = 'observed';
  } else {
    const hasDeclared = groupGaps.some((g) => g.effectiveOrderTotal != null);
    if (hasDeclared) {
      const knownGapSum = groupGaps.reduce((acc, g) => acc + (g.gap || 0), 0);
      orderGapTotal = Math.max(0, knownGapSum - strategosExtraRegular - revealedOnTableCount);
      orderGapSource = 'list_header';
    }
  }

  // Detect deployment-phase Combat Jump order batteries (Netrods / Ímetron) hidden on Courtesy Lists
  // yet MANDATED to drop onto the table during Deployment Phase (generating Turn-1 Regular orders!)
  const deploymentPhaseDropUnits = [];
  if (factionData) {
    const tempBudgetDp = { usedAvaByUnitId, usedAvaByGroupKey, multiGroupUnitIds };
    const seenDp = new Set();
    for (const u of factionData.units || []) {
      if (u.isMercs || u.isSpecOps) continue;
      for (const g of u.groups || []) {
        for (const o of g.options || []) {
          if (!isDeploymentPhaseCombatJump(o.flags, u.id)) continue;
          const optLike = { unitId: u.id, groupId: g.id, ava: g.ava };
          const avaRem = getOptionAvaRemaining(optLike, tempBudgetDp, true);
          if (avaRem <= 0 || o.pts > remainingPtsMax || o.swc > remainingSwcMax + 0.01) continue;
          const dk = `${u.id}:${g.id}`;
          if (seenDp.has(dk)) continue;
          seenDp.add(dk);
          deploymentPhaseDropUnits.push({
            unitId: u.id,
            groupId: g.id,
            unitName: u.name,
            pts: o.pts,
            swc: o.swc,
            avaRemaining: avaRem,
          });
        }
      }
    }
  }

  // Build deterministic Special Order Insights (Lt orders / Strategos / Inspiring Leadership / TA / Impetuous / Irregular / Deployment-phase beacons)
  const specialOrderInsights = [];
  if (
    factionData &&
    (obsLtOrders != null ||
      obsTacAware != null ||
      obsImpetuous != null ||
      obsIrregular != null ||
      (orderGapTotal > 0 && deploymentPhaseDropUnits.length > 0))
  ) {
    const allUnits = factionData.units || [];
    const visUnitIds = new Set(visibleUnits.map((e) => e.unitId).filter((x) => x != null));
    const unitOptionsList = [];
    let factionHasHolomask = false;
    for (const u of allUnits) {
      if (u.isMercs || u.isSpecOps) continue;
      for (const g of u.groups || []) {
        for (const o of g.options || []) {
          if (o.flags?.holomask) factionHasHolomask = true;
          unitOptionsList.push({
            unitId: u.id,
            groupId: g.id,
            unitName: u.name,
            ava: g.ava,
            pts: o.pts,
            swc: o.swc,
            flags: o.flags || {},
          });
        }
      }
    }
    const tempBudget = { usedAvaByUnitId, usedAvaByGroupKey, multiGroupUnitIds };
    const isAffordable = (o) => {
      const avaRem = getOptionAvaRemaining(o, tempBudget, true);
      return avaRem > 0 && o.pts <= remainingPtsMax && o.swc <= remainingSwcMax + 0.01;
    };
    const isOnTableStealth = (f) =>
      Boolean(f.camo || f.holomask || f.holoprojector || f.impersonation || f.seedEmbryo);

    const dedupUnitPts = (optsArr) => {
      const m = new Map();
      for (const o of optsArr) {
        if (!m.has(o.unitId)) m.set(o.unitId, { name: o.unitName, min: o.pts, max: o.pts });
        else {
          const r = m.get(o.unitId);
          r.min = Math.min(r.min, o.pts);
          r.max = Math.max(r.max, o.pts);
        }
      }
      return [...m.values()].map((r) => `${r.name}(${r.min === r.max ? r.min : `${r.min}-${r.max}`}pt)`);
    };

    if (obsLtOrders != null) {
      if (obsLtOrders === 0) {
        const stratNames = [
          ...new Set(
            unitOptionsList
              .filter((o) => o.flags.lt && o.flags.strategos > 0 && (visUnitIds.has(o.unitId) || isAffordable(o)))
              .map((o) => `${o.unitName}${visUnitIds.has(o.unitId) ? ' (visible)' : ' (hidden)'}`)
          ),
        ];
        specialOrderInsights.push({
          type: 'lt_orders',
          level: 'high',
          title: `👑 0 Lt Orders observed -> Locks Strategos (+${strategosExtraRegular || 1} converted Regular Order!)`,
          detail: stratNames.length
            ? `Strategos Lt candidates in faction: ${stratNames.slice(0, 6).join(', ')} (converted Regular Order automatically deducted from pool math).`
            : 'No Strategos profiles found in standard faction pool — verify whether opponent forgot to place Lt Order or started in LoL.',
        });
      } else if (obsLtOrders >= 2) {
        const extraLtNames = [
          ...new Set(
            unitOptionsList
              .filter((o) => o.flags.lt && /\+1\s*order|\+2\s*order/i.test(o.flags.ltExtra || ''))
              .map((o) => `${o.unitName}${visUnitIds.has(o.unitId) ? ' (visible)' : ' (hidden)'}`)
          ),
        ];
        specialOrderInsights.push({
          type: 'lt_orders',
          level: 'high',
          title: `👑 ${obsLtOrders} Lt Orders observed -> Locks Lieutenant (+1 Order) profiles`,
          detail: extraLtNames.length
            ? `Only these faction troopers have bonus Lt Orders: ${extraLtNames.slice(0, 8).join(', ')} (all standard 1-Order Lts eliminated!).`
            : 'No +1 Lt Order profile found in standard faction pool — verify special characters or order count.',
        });
      } else if (obsLtOrders === 1) {
        specialOrderInsights.push({
          type: 'lt_orders',
          level: 'info',
          title: '👑 1 Lt Order observed -> Eliminates Strategos-only & mandatory (+1 Order) Lt profiles',
          detail: 'Opponent Lieutenant is a standard 1-Order Lt profile.',
        });
      }
    }

    if (obsTacAware != null) {
      const taGap = obsTacAware - (visibleTacAwareCount + revealedOnTableTacAware);
      if (taGap > 0) {
        const hiddenTa = dedupUnitPts(
          unitOptionsList.filter((o) => o.flags.tacticalAwareness && isOnTableStealth(o.flags) && isAffordable(o))
        );
        const visOptionalTa = [
          ...new Set(
            visibleUnits
              .filter((e) => (entryCompatMap.get(e) || []).some((o) => o.flags?.tacticalAwareness))
              .map((e) => e.unitName)
          ),
        ];
        const parts = [];
        if (hiddenTa.length) parts.push(`Hidden/Camo TA candidates: ${hiddenTa.slice(0, 6).join(', ')}`);
        if (visOptionalTa.length) parts.push(`Visible units with optional TA profile: ${visOptionalTa.slice(0, 6).join(', ')} (likely chose TA loadout)`);
        if (!parts.length) parts.push('No stealth TA profiles fit remaining budget — check if a visible HI/REM/TAG took a TA option or was missed on import.');
        specialOrderInsights.push({
          type: 'tac_aware',
          level: 'high',
          title: `⚡ ${obsTacAware} Tactical Awareness (TA) Orders observed (${visibleTacAwareCount} visible, +${taGap} extra)`,
          detail: parts.join('; '),
        });
      } else if (taGap < 0) {
        specialOrderInsights.push({
          type: 'tac_aware',
          level: 'warn',
          title: `⚡ Observed TA Orders (${obsTacAware}) fewer than visible estimate (${visibleTacAwareCount})`,
          detail: factionHasHolomask
            ? 'A visible unit took a non-TA loadout, or a HoloMask disguise shell is in play!'
            : 'A visible unit took a non-TA loadout (faction has no HoloMask).',
        });
      }
    }

    const visibleInspiringUnits = visibleUnits.filter((e) =>
      (optionsByUnitId.get(e.unitId) || []).some((o) => o.flags?.inspiringLeadership && o.flags?.lt)
    );
    if (obsIrregular != null) {
      if (obsIrregular === 0 && visibleIrregularCount > 0 && visibleInspiringUnits.length > 0) {
        const names = [...new Set(visibleInspiringUnits.map((e) => e.unitName))].join(', ');
        specialOrderInsights.push({
          type: 'inspiring_leadership',
          level: 'high',
          title: `👑 0 Irregular Orders + visible Inspiring Leadership -> 100% locks ${names} as Lieutenant!`,
          detail: `${visibleIrregularCount} visible Irregular trooper(s) but 0 Irregular Orders on table proves ${names}'s Inspiring Leadership is active (not a non-Lt/CoC profile).`,
        });
      } else {
        const irrGap = obsIrregular - (visibleIrregularCount + revealedOnTableIrregular);
        if (irrGap > 0) {
          const hiddenIrr = dedupUnitPts(
            unitOptionsList.filter((o) => o.flags.irregular && isOnTableStealth(o.flags) && isAffordable(o))
          );
          specialOrderInsights.push({
            type: 'irregular',
            level: 'high',
            title: `🔸 ${obsIrregular} Irregular Orders observed (${visibleIrregularCount} visible, +${irrGap} hidden Irregular body)`,
            detail: hiddenIrr.length
              ? `Budget-legal stealth/Camo Irregular candidates: ${hiddenIrr.slice(0, 8).join(', ')}`
              : 'No stealth Irregular profiles fit remaining budget — check for an unimported visible Irregular trooper (e.g. Warcor).',
          });
        } else if (irrGap < 0) {
          specialOrderInsights.push({
            type: 'irregular',
            level: 'warn',
            title: `🔸 Observed Irregular Orders (${obsIrregular}) fewer than visible Irregular models (${visibleIrregularCount})`,
            detail: factionHasHolomask
              ? 'Strong tell: a visible Irregular trooper may be a HoloMask disguise shell, or an Irregular model is off-table!'
              : 'Faction has no HoloMask — verify whether an Irregular unit took a Regular FTO option or stayed off-table.',
          });
        }
      }
    }

    if (obsImpetuous != null) {
      const impGap = obsImpetuous - (visibleImpetuousCount + revealedOnTableImpetuous);
      if (impGap > 0) {
        const hiddenImp = dedupUnitPts(
          unitOptionsList.filter((o) => o.flags.impetuous && isOnTableStealth(o.flags) && isAffordable(o))
        );
        specialOrderInsights.push({
          type: 'impetuous',
          level: 'high',
          title: `🔥 ${obsImpetuous} Impetuous Orders observed (${visibleImpetuousCount} visible, +${impGap} extra)`,
          detail: hiddenImp.length
            ? `Budget-legal stealth/Camo Impetuous candidates: ${hiddenImp.slice(0, 6).join(', ')}`
            : `Check: (1) visible Frenzy unit already triggered; ${factionHasHolomask ? '(2) HoloMask true body is Impetuous; ' : ''}(3) missed visible Impetuous model.`,
        });
      } else if (impGap < 0) {
        specialOrderInsights.push({
          type: 'impetuous',
          level: 'warn',
          title: `🔥 Observed Impetuous Orders (${obsImpetuous}) fewer than visible Impetuous models (${visibleImpetuousCount})`,
          detail: factionHasHolomask
            ? 'Strong tell: a visible Impetuous model may be a HoloMask fake shell (disguise shells do not generate Impetuous Orders), or it is off-table!'
            : 'Faction has no HoloMask — verify if an Impetuous model is off-table or already down.',
        });
      }
    }

    if (orderGapTotal > 0 && deploymentPhaseDropUnits.length > 0) {
      const dpSummary = deploymentPhaseDropUnits
        .map((d) => `${d.unitName} (${d.pts}pt, AVA rem ${d.avaRemaining})`)
        .join(', ');
      specialOrderInsights.push({
        type: 'deployment_phase_drop',
        level: 'high',
        title: `📡 Hidden on Courtesy List, Mandatory Deployment-Phase Drop Beacons: ${dpSummary}`,
        detail: `Omitted from Courtesy Lists due to Combat Jump, yet N5 mandates deploying them in the Deployment Phase so they generate Turn-1 Regular Orders! If the Order gap (${orderGapTotal}) exceeds on-table Camo bodies, check how many ${deploymentPhaseDropUnits.map((d) => d.unitName).join('/')} landed on the board before guessing hidden troopers.`,
      });
    }
  }

  return {
    maxPoints,
    maxSwc,
    swcBonusCredit,
    visiblePtsMin,
    visiblePtsMax,
    visibleSwcMin: round1(visibleSwcMin),
    visibleSwcMax: round1(visibleSwcMax),
    revealedPts: revealedPtsMin,
    revealedPtsMin,
    revealedPtsMax,
    revealedSwc: round1(revealedSwcMin),
    revealedSwcMin: round1(revealedSwcMin),
    revealedSwcMax: round1(revealedSwcMax),
    revealedOnTableCount,
    revealedOffTableCount,
    remainingPtsMin,
    remainingPtsMax,
    remainingSwcMin,
    remainingSwcMax,
    potentialSwcBonusMax,
    holomaskPtsSlackMax,
    holomaskSwcSlackMax,
    holomaskAdjustedPtsMax,
    holomaskAdjustedSwcMax,
    holomaskUnitSummaries,
    isOrderPoolObserved,
    turnObservationMode,
    strategosExtraRegular,
    strategosExtraRegularRange,
    orderGapTotal,
    orderGapSource,
    observedTotalOrders: obsTotal,
    observedG1: obsG1,
    observedG2: obsG2,
    observedIrregular: obsIrregular,
    observedLtOrders: obsLtOrders,
    observedTacAware: obsTacAware,
    observedImpetuous: obsImpetuous,
    visibleRegularCount,
    visibleIrregularCount,
    visibleTacAwareCount,
    visibleImpetuousCount,
    visibleBaseOrderEstimate,
    visibleOrderGeneratingCount,
    visibleNonOrderPeripheralCount,
    itsSlotsRemaining,
    deploymentPhaseDropUnits,
    lockedLtUnit,
    specialOrderInsights,
    groupGaps,
    usedAvaByUnitId,
    usedAvaByGroupKey,
    multiGroupUnitIds,
    visibleCount: visibleUnits.length,
    revealedCount: (revealed || []).length,
  };
}
