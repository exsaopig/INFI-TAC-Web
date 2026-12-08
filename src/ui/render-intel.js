/**
 * Tab 2: Deterministic Intel Dashboard (Global English Edition) —
 * Sticky Live Budget Ribbon, 3 focused views (Overview & Lt / Hidden Threat Radar / Reveal Log),
 * Self-Audit Simulator, and Unit Quick-Inspect Popover.
 */

import { escapeHtml, splitBilingualUnitName } from './markdown.js';
import { L } from '../i18n/index.js';
import { getFactionData, flattenFactionOptions } from '../data/db.js';
import { getOptionAvaRemaining, isDeploymentPhaseCombatJump } from '../engine/match-state.js';
import { analyzeLieutenants } from '../engine/lt-analyzer.js';
import { buildFactionTacticalIndex, searchFactionUnits } from '../harness/tools.js';
import { isAiConfigured } from '../ai/provider-client.js';

const BUCKET_META = {
  hd: { label: 'Hidden Deployment (HD)', match: (o) => Boolean(o.flags?.hiddenDeploy) },
  camo: { label: 'Camo / Infiltration', match: (o) => Boolean(o.flags?.camo || o.flags?.seedEmbryo || o.flags?.infiltration) },
  minelayer: { label: 'Minelayer', match: (o) => Boolean(o.flags?.minelayer) },
  decoys: { label: 'Decoy / Holo', match: (o) => Boolean(o.flags?.decoy > 0 || o.flags?.holoprojector || o.flags?.holomask) },
  imp: { label: 'Impersonation (IMP)', match: (o) => Boolean(o.flags?.impersonation) },
  deployment_drop: {
    label: 'Deployment-Phase Drop (T1 Order)',
    match: (o) => isDeploymentPhaseCombatJump(o.flags, o.unitId),
  },
  airborne: {
    label: 'Airborne Deployment (AD)',
    match: (o) => Boolean((o.flags?.combatJump && !isDeploymentPhaseCombatJump(o.flags, o.unitId)) || o.flags?.parachutist),
  },
  hidden_lt: { label: 'Hidden Stealth Lt', match: (o) => Boolean(o.flags?.lt) },
  visible_lt: { label: 'Visible Lt Candidate', match: (o) => Boolean(o.flags?.lt) },
};

function formatRadarTagHtml(rawTag) {
  const t = String(rawTag || '').trim();
  if (!t) return '';
  if (/^HD$/i.test(t)) return '<span class="tag tag-red">HD</span>';
  if (/^IMP/i.test(t) || /Impersonat/i.test(t)) return `<span class="tag tag-red">${escapeHtml(t)}</span>`;
  if (/^Minelayer\((.+)\)$/i.test(t)) {
    const inner = t.replace(/^Minelayer\((.+)\)$/i, '$1');
    const shortMine = inner.split('·')[0].trim();
    return `<span class="tag tag-amber">Minelayer · ${escapeHtml(shortMine)}</span>`;
  }
  if (/^Minelayer/i.test(t)) return '<span class="tag tag-amber">Minelayer</span>';
  if (/^Camo/i.test(t)) return `<span class="tag tag-amber">${escapeHtml(t)}</span>`;
  if (/^Mim-?\d/i.test(t)) return `<span class="tag tag-cyan">${escapeHtml(t)}</span>`;
  if (/^(FD\+|Infiltration|Sup\.?\s*Infil|Inf\.?\s*Infil)/i.test(t)) {
    return `<span class="tag tag-cyan">${escapeHtml(t)}</span>`;
  }
  if (/Decoy|Holo/i.test(t)) return `<span class="tag tag-cyan">${escapeHtml(t)}</span>`;
  if (/Combat Jump|Parachutist|Deploy-Phase/i.test(t)) return `<span class="tag tag-green">${escapeHtml(t)}</span>`;
  return `<span class="tag">${escapeHtml(t)}</span>`;
}

export function showUnitInspectPopover({
  app,
  factionData,
  targetList,
  budget,
  unitId,
  groupId = null,
  bucketKey = '',
  viewMode = 'enemy',
}) {
  document.getElementById('unit-inspect-popover')?.remove();
  const allFactionOpts = flattenFactionOptions(factionData, {
    includeMercs: false,
    includeSpecOps: false,
    includeTeamOps: true,
  });
  let uOpts = allFactionOpts.filter((o) => o.unitId === unitId);
  if (groupId != null && Number.isFinite(groupId)) {
    const gFiltered = uOpts.filter((o) => o.groupId === groupId);
    if (gFiltered.length) uOpts = gFiltered;
  }
  if (!uOpts.length) return;

  const rep = uOpts[0];
  const st = rep.stats || {};
  const bMeta = BUCKET_META[bucketKey] || null;
  const isVisibleMode = bucketKey === 'visible_lt' || !budget;
  const avaRem = budget ? getOptionAvaRemaining(rep, budget, true) : rep.ava;
  const avaDisp = rep.ava != null && Number(rep.ava) >= 200 ? 'Total' : String(rep.ava ?? '-');
  const displayName =
    groupId != null && budget?.multiGroupUnitIds?.has?.(unitId) && rep.optionName && rep.optionName !== rep.unitName
      ? `${rep.unitName} · ${rep.optionName}`
      : rep.unitName;

  const alreadyOnTable = (targetList?.entries || []).some(
    (e) => !e.isPeripheralCompanion && e.unitId === unitId
  );

  const isAffordable = (o) =>
    isVisibleMode ||
    (alreadyOnTable && (bucketKey === 'minelayer' || bucketKey === 'decoys')) ||
    (o.pts <= budget.remainingPtsMax && o.swc <= budget.remainingSwcMax + 0.01);

  const legalOpts = uOpts.filter(isAffordable);
  const overBudgetOpts = uOpts.filter((o) => !isAffordable(o));

  legalOpts.sort((a, bOpt) => {
    const am = bMeta ? (bMeta.match(a) ? 0 : 1) : 0;
    const bm = bMeta ? (bMeta.match(bOpt) ? 0 : 1) : 0;
    return am - bm || a.pts - bOpt.pts || a.swc - bOpt.swc;
  });
  overBudgetOpts.sort((a, bOpt) => a.pts - bOpt.pts || a.swc - bOpt.swc);

  const formatOptBadges = (o) => {
    const f = o.flags || {};
    const tags = [];
    if (f.lt) tags.push(`<span class="tag tag-red">${f.ltExtra ? `Lt (${escapeHtml(f.ltExtra)})` : 'Lieutenant'}</span>`);
    if (f.coc) tags.push('<span class="tag tag-red">CoC</span>');
    if (f.hiddenDeploy) tags.push('<span class="tag tag-red">HD</span>');
    if (f.camo) tags.push(`<span class="tag tag-amber">${f.camoOneUse ? 'Camo(1Use)' : 'Camo'}</span>`);
    if (f.seedEmbryo) tags.push('<span class="tag tag-amber">Hatching · S2</span>');
    if (f.camo || f.seedEmbryo || f.hiddenDeploy) {
      if ((f.mimetism || 0) <= -6) tags.push('<span class="tag tag-cyan">Mim -6</span>');
      else if ((f.mimetism || 0) <= -3) tags.push('<span class="tag tag-cyan">Mim -3</span>');
      else tags.push('<span class="tag tag-green">Mim 0</span>');
    }
    if (f.minelayer) {
      const mc = f.minelayerCount || 1;
      const mlTxt = mc > 1 ? `Minelayer(${mc})` : 'Minelayer';
      tags.push(`<span class="tag tag-amber">${mlTxt}${f.mines?.length ? ' · Opening Mine (-3)' : ''}</span>`);
    } else if ((o.weapons || []).some((w) => /\bmine\b|\bmines\b|cybermine/i.test(w))) {
      tags.push('<span class="tag">Mine Weapon Only (No Minelayer)</span>');
    }
    if (f.decoy > 0) tags.push(`<span class="tag tag-cyan">Decoy(${f.decoy})</span>`);
    if (f.holoprojector) tags.push('<span class="tag tag-cyan">Holoprojector</span>');
    if (f.holomask) tags.push('<span class="tag tag-cyan">HoloMask</span>');
    if (f.impersonation) tags.push(`<span class="tag tag-red">${escapeHtml(f.impersonation)}</span>`);
    if (f.combatJump) tags.push('<span class="tag tag-cyan">Combat Jump</span>');
    else if (f.parachutist) tags.push('<span class="tag tag-cyan">Parachutist</span>');
    if (f.superiorInfil) tags.push('<span class="tag tag-cyan">Sup. Infil</span>');
    else if (f.inferiorInfil) tags.push('<span class="tag">Inf. Infil</span>');
    else if (f.infiltration) tags.push('<span class="tag tag-cyan">Infiltration</span>');
    if (f.fdInches > 0) tags.push(`<span class="tag tag-cyan">FD +${f.fdInches}"</span>`);
    if (f.tacticalAwareness) tags.push('<span class="tag tag-green">TA +1</span>');
    if (f.irregular) tags.push('<span class="tag tag-amber">Irregular</span>');
    if (f.impetuous) tags.push('<span class="tag tag-amber">Impetuous</span>');
    if (f.hacker) tags.push('<span class="tag tag-cyan">Hacker</span>');
    else if (f.specialist) tags.push('<span class="tag tag-green">Specialist</span>');
    return tags.join('');
  };

  const renderOptCard = (o, { isOver = false } = {}) => {
    const roleMatch = Boolean(bMeta && bMeta.match(o));
    const extraSkills = [
      ...(o.optionSkills || []),
      ...(o.equip || []).filter((eq) => !(rep.baseEquip || []).includes(eq)),
    ];
    return `
      <div class="popover-opt-card ${isOver ? 'opt-over' : roleMatch ? 'opt-highlight' : ''}">
        <div class="row-between" style="gap:8px; align-items:flex-start">
          <div style="min-width:0; flex:1">
            <div style="font-size:13.5px; font-weight:800; color:var(--text-strong)">
              ${escapeHtml(o.optionName)}
              ${!isOver && roleMatch && bMeta ? `<span class="tag tag-cyan" style="margin-left:5px">${escapeHtml(bMeta.label)}</span>` : ''}
            </div>
            <div class="unit-weapons" style="margin-top:4px">
              <strong style="color:var(--text-strong)">Weapons:</strong> ${escapeHtml((o.weapons || []).join(', ') || 'None')}
            </div>
            ${
              extraSkills.length
                ? `<div class="unit-meta" style="margin-top:3px"><strong>Skills/Gear:</strong> ${escapeHtml(extraSkills.join(' · '))}</div>`
                : ''
            }
          </div>
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:6px; flex-shrink:0">
            <span class="pill ${isOver ? 'pill-muted' : 'pill-amber'}">${o.pts} PT / ${o.swc} SWC</span>
            ${
              viewMode === 'enemy' && !isVisibleMode
                ? `<button type="button" class="btn btn-xs btn-primary" data-pop-reveal="${o.unitId}:${o.groupId}:${o.optionId}">+ Log Reveal</button>`
                : ''
            }
          </div>
        </div>
        <div class="tag-row">${formatOptBadges(o)}</div>
      </div>
    `;
  };

  const statPairs = [
    ['MOV', st.mov ?? '-'],
    ['CC', st.cc ?? '-'],
    ['BS', st.bs ?? '-'],
    ['PH', st.ph ?? '-'],
    ['WIP', st.wip ?? '-'],
    ['ARM', st.arm ?? '-'],
    ['BTS', st.bts ?? '-'],
    [st.str ? 'STR' : 'W', st.w ?? '-'],
    ['S', rep.flags?.seedEmbryo ? '0(S2)' : (st.s ?? '-')],
  ];

  const backdrop = document.createElement('div');
  backdrop.id = 'unit-inspect-popover';
  backdrop.className = 'unit-popover-backdrop';
  backdrop.innerHTML = `
    <div class="unit-popover-sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(displayName)}">
      <div class="unit-popover-head">
        <div class="row-between" style="align-items:flex-start">
          <div style="min-width:0; flex:1">
            <div style="font-size:15.5px; font-weight:800; color:var(--text-strong)">${escapeHtml(displayName)}</div>
            <div class="muted" style="margin-top:2px">
              ${escapeHtml(rep.type || '')} · AVA ${escapeHtml(avaDisp)}${budget ? ` (rem ${avaRem})` : ''}
              ${!isVisibleMode && budget ? ` · Remaining cap <strong style="color:var(--text-strong)">${budget.remainingPtsMax} PT / ${budget.remainingSwcMax} SWC</strong>` : ''}
            </div>
          </div>
          <button type="button" class="modal-close" id="btn-close-unit-pop" aria-label="Close">✕</button>
        </div>
        <div class="stat-grid">
          ${statPairs.map(([k, v]) => `<div class="stat-cell"><div class="stat-k">${k}</div><div class="stat-v">${escapeHtml(String(v))}</div></div>`).join('')}
        </div>
        ${
          rep.baseSkills?.length || rep.baseEquip?.length
            ? `<div class="unit-meta" style="margin-top:8px">
                ${rep.baseSkills?.length ? `<strong style="color:var(--text-strong)">Base Skills:</strong> ${escapeHtml(rep.baseSkills.join(' · '))}` : ''}
                ${rep.baseSkills?.length && rep.baseEquip?.length ? '<br>' : ''}
                ${rep.baseEquip?.length ? `<strong style="color:var(--text-strong)">Base Gear:</strong> ${escapeHtml(rep.baseEquip.join(' · '))}` : ''}
              </div>`
            : ''
        }
      </div>
      <div class="unit-popover-body">
        <div class="section-label" style="margin-top:0">
          ${
            isVisibleMode
              ? `All Official Profiles (${legalOpts.length})`
              : `Legal Profiles Within Remaining Budget (${legalOpts.length} / ${uOpts.length})`
          }
        </div>
        ${
          legalOpts.length
            ? legalOpts.map((o) => renderOptCard(o, { isOver: false })).join('')
            : `<div class="alert alert-warn">No profiles fit the current estimated budget (≤${budget.remainingPtsMax} PT / ≤${budget.remainingSwcMax} SWC). Expand over-budget options below if visible estimates are high.</div>`
        }
        ${
          overBudgetOpts.length
            ? `<details style="margin-top:8px">
                <summary>Over Current Remaining Budget / SWC (${overBudgetOpts.length})</summary>
                <div style="margin-top:6px">${overBudgetOpts.map((o) => renderOptCard(o, { isOver: true })).join('')}</div>
              </details>`
            : ''
        }
      </div>
    </div>
  `;

  const closePop = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onEsc);
  };
  const onEsc = (e) => {
    if (e.key === 'Escape') closePop();
  };
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closePop();
  });
  backdrop.querySelector('#btn-close-unit-pop')?.addEventListener('click', closePop);
  document.addEventListener('keydown', onEsc);

  backdrop.querySelectorAll('[data-pop-reveal]').forEach((rbtn) => {
    rbtn.addEventListener('click', () => {
      const [uid, gid, oid] = rbtn.dataset.popReveal.split(':').map(Number);
      const hit = allFactionOpts.find((o) => o.unitId === uid && o.groupId === gid && o.optionId === oid);
      if (!hit) return;
      const offTableAtStart = Boolean(
        (hit.flags?.combatJump && !isDeploymentPhaseCombatJump(hit.flags, hit.unitId)) ||
          hit.flags?.parachutist ||
          (hit.flags?.hiddenDeploy && !hit.flags?.camo)
      );
      app.state.enemyRevealed = [
        ...(app.state.enemyRevealed || []),
        {
          id: `rev_${Date.now()}`,
          unitId: hit.unitId,
          unitName: hit.unitName,
          groupId: hit.groupId,
          optionId: hit.optionId,
          optionName: `${hit.optionName} (${(hit.weapons || []).slice(0, 2).join(', ')})`,
          isFuzzy: false,
          status: 'confirmed',
          pts: hit.pts,
          ptsMin: hit.pts,
          ptsMax: hit.pts,
          swc: hit.swc,
          swcMin: hit.swc,
          swcMax: hit.swc,
          offTableAtStart,
          flags: hit.flags,
          note: 'Quick-inspect reveal',
          timestamp: Date.now(),
        },
      ];
      closePop();
      app.saveState();
      app.toast(`Logged reveal: ${hit.unitName} (-${hit.pts} PT / -${hit.swc} SWC)`);
      app.render();
    });
  });

  document.body.appendChild(backdrop);
}

function renderRadarBucket(title, badgeCls, items, bucketKey) {
  if (!items || !items.length) return '';

  const renderRow = (u) => {
    const gidAttr = u.groupId != null ? String(u.groupId) : '';
    const tagsHtml = (u.tags || []).slice(0, 5).map(formatRadarTagHtml).filter(Boolean).join('');
    return `
      <button type="button" class="radar-row" data-inspect-unit="${u.unitId}:${gidAttr}" data-inspect-bucket="${escapeHtml(bucketKey)}">
        <div class="radar-row-top">
          <div class="radar-row-name">${escapeHtml(u.unitName)}</div>
          <div class="radar-row-cost">${escapeHtml(u.ptsRange)} PT · ${escapeHtml(u.swcRange)} SWC</div>
        </div>
        <div class="radar-row-sub">
          <div class="tag-row" style="margin-top:0; flex:1">
            <span class="tag">S${u.s ?? '-'} · AVA rem ${u.avaRemaining}</span>
            ${tagsHtml}
          </div>
          <span class="radar-row-chevron" aria-hidden="true">›</span>
        </div>
      </button>
    `;
  };

  const headRows = items.slice(0, 6).map(renderRow).join('');
  const extraRows =
    items.length > 6
      ? `<details style="margin-top:6px"><summary>Show ${items.length - 6} more unit(s)</summary><div style="margin-top:6px">${items.slice(6).map(renderRow).join('')}</div></details>`
      : '';

  return `
    <div class="radar-bucket">
      <div class="radar-bucket-head">
        <span class="pill ${badgeCls}">${escapeHtml(title)}</span>
        <span class="muted">${items.length} unit${items.length === 1 ? '' : 's'}</span>
      </div>
      ${headRows}
      ${extraRows}
    </div>
  `;
}

export async function renderIntelTab(container, app) {
  const { state, uiState } = app;
  const viewMode = uiState.intelMode || 'enemy';
  const subTab = uiState.intelSubTab || 'overview';
  const targetList = viewMode === 'enemy' ? state.enemyList : state.myList;

  if (!targetList || !targetList.factionId) {
    container.innerHTML = `
      <div class="seg-bar">
        <button class="seg-btn ${viewMode === 'enemy' ? 'active' : ''}" data-imode="enemy">Enemy Courtesy Intel</button>
        <button class="seg-btn ${viewMode === 'self_audit' ? 'active' : ''}" data-imode="self_audit">Self-Audit My List</button>
      </div>
      <div class="card" style="text-align:center; padding:32px 16px">
        <div style="font-size:16px; font-weight:800; color:var(--text-strong); margin-bottom:6px">
          ${viewMode === 'enemy' ? 'No Opponent Courtesy List Loaded' : 'No Personal Army List Loaded'}
        </div>
        <div class="muted" style="margin-bottom:16px">
          Drop an Infinity Army PDF, paste an Army Code, or click a 1-tap Demo on the Import tab to unlock instant Lt deduction &amp; Hidden Threat Radar.
        </div>
        <button class="btn btn-primary" id="btn-go-import">Go to Import</button>
      </div>
    `;
    container.querySelectorAll('[data-imode]').forEach((b) =>
      b.addEventListener('click', () => {
        uiState.intelMode = b.dataset.imode;
        app.render();
      })
    );
    container.querySelector('#btn-go-import')?.addEventListener('click', () => {
      uiState.importSide = viewMode === 'enemy' ? 'enemy' : 'my';
      app.switchTab('import');
    });
    return;
  }

  const factionData = await getFactionData(targetList.factionId);
  const obsOrders = viewMode === 'enemy' ? state.enemyObservedOrders || null : null;
  const analysis = analyzeLieutenants(
    targetList,
    factionData,
    viewMode === 'enemy' ? state.enemyRevealed : [],
    {
      simulateCourtesy: viewMode === 'self_audit' || targetList.listType === 'courtesy',
      stripPrivateUnits: viewMode === 'self_audit',
      observedOrders: obsOrders,
    }
  );
  const radar =
    viewMode === 'enemy'
      ? buildFactionTacticalIndex(factionData, state.enemyList, state.enemyRevealed, obsOrders)
      : null;

  const b = analysis.budget;
  const ptsStr = b.remainingPtsMin === b.remainingPtsMax ? `${b.remainingPtsMax}` : `${b.remainingPtsMin}–${b.remainingPtsMax}`;
  const swcStr = b.remainingSwcMin === b.remainingSwcMax ? `${b.remainingSwcMax}` : `${b.remainingSwcMin}–${b.remainingSwcMax}`;
  const isBlindT1 = b.turnObservationMode === 'going_first_blind' && b.orderGapSource === 'none';

  const groupGapPills = (b.groupGaps || [])
    .filter((g) => g.effectiveOrderTotal != null)
    .map(
      (g) =>
        `<span class="tag ${g.gap > 0 ? 'tag-amber' : ''}">G${g.groupNo} ${g.visibleCount}/${g.effectiveOrderTotal} ord${g.gap > 0 ? ` · ${g.gap} hidden` : ''}</span>`
    )
    .join('');

  const radarUniqueIds = new Set();
  if (radar) {
    [
      radar.hiddenDeployment,
      radar.camoAndInfil,
      radar.minelayers,
      radar.decoysAndHolo,
      radar.impersonators,
      radar.deploymentPhaseDrops,
      radar.airborne,
    ].forEach((arr) => (arr || []).forEach((u) => radarUniqueIds.add(u.unitId)));
  }
  const radarCount = radarUniqueIds.size;
  const revealedCount = state.enemyRevealed?.length || 0;

  const tierPill = (tier) => {
    if (tier === 'high') return '<span class="pill pill-red">High</span>';
    if (tier === 'medium') return '<span class="pill pill-amber">Medium</span>';
    return '<span class="pill pill-muted">Low</span>';
  };

  const visibleLtHtml = analysis.visibleCandidates.length
    ? analysis.visibleCandidates
        .map((c) => {
          const { primary } = splitBilingualUnitName(c.unitName);
          return `
        <div class="unit-item">
          <div class="row-between" style="align-items:flex-start">
            <div style="min-width:0; flex:1">
              <div class="unit-name">
                <button type="button" class="unit-inspect-link" data-inspect-unit="${c.unitId}:" data-inspect-bucket="visible_lt">${escapeHtml(primary)}<span class="unit-inspect-hint"> ▾</span></button>
              </div>
              <div class="unit-subname">
                ×${c.countOnTable} · G${c.groupNos.join('/G')} · ${c.ptsRange} PT · min ${c.minSwc} SWC
              </div>
            </div>
            ${tierPill(c.tier)}
          </div>
          <div class="unit-meta" style="color:var(--text-secondary)">${escapeHtml(c.reasons.join('; '))}</div>
          <div class="loadout-list">
            ${c.ltOptions
              .slice(0, 3)
              .map(
                (o) => `
              <div class="loadout-row">
                <span class="loadout-price">${o.pts}pt / ${o.swc}</span>
                <div class="loadout-body">
                  <span class="loadout-opt-title">${escapeHtml(o.optionName)}</span>
                  ${o.ltExtra ? `<span class="loadout-role-tags"> · ${escapeHtml(o.ltExtra)}</span>` : ''}
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `;
        })
        .join('')
    : '<div class="alert alert-high">Zero visible Lt-capable models → <strong>Lieutenant is 100% hidden</strong> (Camo Marker / HoloMask / Unlisted)!</div>';

  const hiddenLtHtml = analysis.hiddenCandidates.length
    ? analysis.hiddenCandidates
        .map(
          (h) => `
        <button type="button" class="radar-row" data-inspect-unit="${h.unitId}:" data-inspect-bucket="hidden_lt">
          <div class="radar-row-top">
            <div class="radar-row-name">${escapeHtml(h.unitName)}</div>
            <div class="radar-row-cost">${h.minPts}+ PT · ${h.minSwc} SWC</div>
          </div>
          <div class="radar-row-sub">
            <div class="tag-row" style="margin-top:0">
              ${(h.stealthTags || []).map((t) => `<span class="tag ${h.isStealthLt ? 'tag-amber' : ''}">${escapeHtml(t)}</span>`).join('') || '<span class="tag">Unlisted</span>'}
            </div>
            <span class="radar-row-chevron" aria-hidden="true">›</span>
          </div>
        </button>
      `
        )
        .join('')
    : '<div class="muted">No additional hidden Lt profiles fit remaining budget.</div>';

  const alertsHtml = analysis.commandAlerts.length
    ? analysis.commandAlerts
        .map(
          (a) => `
        <div class="alert alert-${a.level === 'high' ? 'high' : a.level === 'warn' ? 'warn' : 'info'}">
          <strong>${escapeHtml(a.title)}</strong><br>${escapeHtml(a.detail)}
        </div>
      `
        )
        .join('')
    : '<div class="muted">No special CoC / HoloMask / Counterintelligence warnings triggered.</div>';

  const radarBucketsHtml = radar
    ? [
        renderRadarBucket(L('Hidden Deployment (HD)', '隐藏部署（HD · 桌下伏兵）'), 'pill-red', radar.hiddenDeployment, 'hd'),
        renderRadarBucket(L('Camo / Infiltration', '迷彩 / 渗透（桌上迷彩标）'), 'pill-amber', radar.camoAndInfil, 'camo'),
        renderRadarBucket(L('Minelayers', '开局布雷手（Minelayer）'), 'pill-amber', radar.minelayers, 'minelayer'),
        renderRadarBucket(L('Decoy / Holoprojector / HoloMask', '诱饵 / 全息投影 / 全息伪装'), 'pill-cyan', radar.decoysAndHolo, 'decoys'),
        renderRadarBucket(L('Impersonation (IMP)', '冒充渗透（IMP）'), 'pill-red', radar.impersonators, 'imp'),
        renderRadarBucket(L('Deploy-Phase Drop Beacons (T1 Order)', '部署阶段空投桩（T1 产常规令）'), 'pill-green', radar.deploymentPhaseDrops, 'deployment_drop'),
        renderRadarBucket(L('Airborne / Parachutist (AD)', '空降 / 伞降单位（AD）'), 'pill-cyan', radar.airborne, 'airborne'),
      ]
        .filter(Boolean)
        .join('')
    : '';

  const allFactionOpts = flattenFactionOptions(factionData, {
    includeMercs: false,
    includeSpecOps: false,
    includeTeamOps: true,
  });
  const allEnemyOpts = viewMode === 'enemy' ? allFactionOpts : [];
  const optsByUnitId = new Map();
  for (const o of allFactionOpts) {
    if (!optsByUnitId.has(o.unitId)) optsByUnitId.set(o.unitId, []);
    optsByUnitId.get(o.unitId).push(o);
  }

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

  const buildRevealPickerHtml = async (kw) => {
    const cleanKw = String(kw || '').trim();
    let units = [];
    if (cleanKw) {
      units = (await searchFactionUnits(factionData, cleanKw)).slice(0, 20);
    } else {
      const seen = new Map();
      for (const o of allEnemyOpts) {
        if (!isHiddenOpt(o)) continue;
        if (!seen.has(o.unitId)) {
          seen.set(o.unitId, {
            unitId: o.unitId,
            unitName: o.unitName,
            type: o.type,
            options: optsByUnitId.get(o.unitId) || [],
          });
        }
      }
      units = [...seen.values()].sort((a, bOpt) => a.unitName.localeCompare(bOpt.unitName));
    }

    if (!units.length) {
      return '<div class="muted" style="padding:10px 2px">No matching unit found. Try another name or use "Tell Solver" to log verbally.</div>';
    }

    return units
      .map((u) => {
        const allUOpts = optsByUnitId.get(u.unitId) || u.options || [];
        const hidOpts = allUOpts.filter(isHiddenOpt);
        const defOpts = hidOpts.length ? hidOpts : allUOpts;
        const pMin = Math.min(...defOpts.map((x) => x.pts));
        const pMax = Math.max(...defOpts.map((x) => x.pts));
        const sMin = Math.min(...defOpts.map((x) => x.swc));
        const sMax = Math.max(...defOpts.map((x) => x.swc));
        const allMin = Math.min(...allUOpts.map((x) => x.pts));
        const allMax = Math.max(...allUOpts.map((x) => x.pts));
        const defPtsStr = pMin === pMax ? `${pMin} PT` : `${pMin}–${pMax} PT`;
        const defSwcStr = sMin === sMax ? `${sMin} SWC` : `${sMin}–${sMax} SWC`;
        const tagSet = new Set();
        for (const o of allUOpts) {
          if (o.flags?.combatJump) tagSet.add('Combat Jump');
          else if (o.flags?.parachutist) tagSet.add('Parachutist');
          if (o.flags?.hiddenDeploy) tagSet.add('HD');
          if (o.flags?.camo) tagSet.add('Camo');
          if (o.flags?.infiltration) tagSet.add('Infil');
          if (o.flags?.minelayer && o.flags?.mines?.length) tagSet.add('Minelayer');
          if (o.flags?.holomask) tagSet.add('HoloMask');
          if (o.flags?.holoprojector) tagSet.add('Holo');
          if (o.flags?.impersonation) tagSet.add(o.flags.impersonation);
        }
        const tagHtml = [...tagSet].slice(0, 4).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');
        const showWideBtn = hidOpts.length > 0 && hidOpts.length < allUOpts.length && (allMin !== pMin || allMax !== pMax);

        return `
          <div class="unit-item">
            <div class="row-between" style="align-items:flex-start">
              <div style="min-width:0; flex:1">
                <div class="unit-name">
                  <button type="button" class="unit-inspect-link" data-inspect-unit="${u.unitId}:" data-inspect-bucket="camo">${escapeHtml(u.unitName)}<span class="unit-inspect-hint"> ▾</span></button>
                </div>
                <div class="unit-meta">
                  <strong style="color:var(--text-strong)">${defPtsStr} · ${defSwcStr}</strong>${defOpts.length > 1 ? ` · ${defOpts.length} stealth profiles` : ''}
                </div>
                ${tagHtml ? `<div class="tag-row">${tagHtml}</div>` : ''}
              </div>
              <button class="btn btn-sm btn-primary" data-add-fuzzy="${u.unitId}:hidden">${defOpts.length > 1 ? '+ Log Range' : '+ Log'}</button>
            </div>
            <details style="margin-top:7px">
              <summary>Pick exact profile (${allUOpts.length})${showWideBtn ? ` · full range ${allMin}–${allMax} PT` : ''}</summary>
              <div class="loadout-list">
                ${
                  showWideBtn
                    ? `<div class="loadout-row" style="align-items:center">
                        <div class="loadout-body" style="color:var(--amber); font-weight:700">Full Unit Fuzzy Range (${allMin}–${allMax} PT)</div>
                        <button class="btn btn-xs" data-add-fuzzy="${u.unitId}:all">+ Full Range</button>
                      </div>`
                    : ''
                }
                ${allUOpts
                  .map(
                    (o) => `
                  <div class="loadout-row" style="align-items:center">
                    <span class="loadout-price">${o.pts}pt / ${o.swc}</span>
                    <div class="loadout-body">
                      <span class="loadout-opt-title">${escapeHtml(o.optionName)}</span>
                      ${o.flags?.parachutist ? ' <span class="loadout-role-tags">Parachutist</span>' : o.flags?.combatJump ? ' <span class="loadout-role-tags">CJ</span>' : ''}
                      ${o.flags?.minelayer ? ' <span class="loadout-role-tags">Minelayer</span>' : ''}${o.flags?.lt ? ' <span class="loadout-role-tags">Lt</span>' : ''}${o.flags?.coc ? ' <span class="loadout-role-tags">CoC</span>' : ''}
                      <div class="muted" style="font-size:12px">${escapeHtml((o.weapons || []).slice(0, 3).join(' · '))}</div>
                    </div>
                    <button class="btn btn-xs btn-tinted" data-add-reveal="${o.unitId}:${o.groupId}:${o.optionId}">+ Exact</button>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </details>
          </div>
        `;
      })
      .join('');
  };

  const revealSearch = uiState.revealSearch || '';
  const revealPickerHtml =
    viewMode === 'enemy' && subTab === 'reveal' ? await buildRevealPickerHtml(revealSearch) : '';

  const revealedListHtml =
    viewMode === 'enemy' && state.enemyRevealed?.length
      ? state.enemyRevealed
          .map((r, idx) => {
            const pStr =
              r.ptsMin != null && r.ptsMax != null && r.ptsMin !== r.ptsMax
                ? `${r.ptsMin}–${r.ptsMax}`
                : `${r.ptsMin ?? r.pts}`;
            const sStr =
              r.swcMin != null && r.swcMax != null && r.swcMin !== r.swcMax
                ? `${r.swcMin}–${r.swcMax}`
                : `${r.swcMin ?? r.swc}`;
            const badge =
              r.status === 'suspected'
                ? '<span class="tag tag-amber">Suspected</span>'
                : r.isFuzzy
                  ? '<span class="tag tag-amber">Fuzzy Range</span>'
                  : '<span class="tag tag-green">Confirmed</span>';
            const unitOpts = r.isFuzzy ? optsByUnitId.get(r.unitId) || [] : [];
            return `
          <div class="unit-item">
            <div class="row-between" style="align-items:flex-start">
              <div style="min-width:0; flex:1">
                <div class="unit-name">${escapeHtml(r.unitName)} ${badge}</div>
                <div class="unit-meta">
                  <strong style="color:var(--text-strong)">${pStr} PT · ${sStr} SWC</strong>
                  ${r.offTableAtStart ? ' · <span style="color:var(--cyan); font-weight:700">Off-table T1</span>' : ''}
                </div>
                ${
                  r.optionName || r.note
                    ? `<div class="unit-weapons">${escapeHtml([r.optionName, r.note].filter(Boolean).join(' · '))}</div>`
                    : ''
                }
              </div>
              <button class="btn btn-xs btn-danger" data-rm-reveal="${idx}">Undo</button>
            </div>
            ${
              r.isFuzzy && unitOpts.length
                ? `<details style="margin-top:6px">
                    <summary style="color:var(--cyan)">Lock exact weapon profile (${unitOpts.length})</summary>
                    <div class="loadout-list">
                      ${unitOpts
                        .map(
                          (o) => `
                        <div class="loadout-row" style="align-items:center">
                          <span class="loadout-price">${o.pts}pt / ${o.swc}</span>
                          <div class="loadout-body">
                            <span class="loadout-opt-title">${escapeHtml(o.optionName)}</span> · ${escapeHtml((o.weapons || []).slice(0, 3).join(', '))}
                          </div>
                          <button class="btn btn-xs btn-primary" data-refine-reveal="${idx}:${o.groupId}:${o.optionId}">Lock</button>
                        </div>
                      `
                        )
                        .join('')}
                    </div>
                  </details>`
                : ''
            }
          </div>
        `;
          })
          .join('')
      : '<div class="muted">When a Camo marker reveals or an Airborne troop lands, log it below to deduct its PTS/SWC &amp; AVA live.</div>';

  const buildOrdersStripHtml = () => {
    const hasAnyOrder =
      obsOrders?.total != null ||
      obsOrders?.g1 != null ||
      obsOrders?.g2 != null ||
      obsOrders?.ltOrders != null ||
      obsOrders?.tacAware != null ||
      obsOrders?.impetuous != null ||
      obsOrders?.irregular != null;

    const summaryPills = [];
    if (obsOrders?.total != null) summaryPills.push(`<span class="pill pill-cyan">Main ${obsOrders.total}</span>`);
    if (obsOrders?.g1 != null) summaryPills.push(`<span class="tag">G1:${obsOrders.g1}</span>`);
    if (obsOrders?.g2 != null) summaryPills.push(`<span class="tag">G2:${obsOrders.g2}</span>`);
    if (obsOrders?.ltOrders != null) summaryPills.push(`<span class="pill pill-red">Lt ×${obsOrders.ltOrders}</span>`);
    if (obsOrders?.tacAware != null) summaryPills.push(`<span class="pill pill-cyan">TA ×${obsOrders.tacAware}</span>`);
    if (obsOrders?.impetuous != null) summaryPills.push(`<span class="pill pill-amber">Imp ×${obsOrders.impetuous}</span>`);
    if (obsOrders?.irregular != null) summaryPills.push(`<span class="pill pill-amber">Irr ×${obsOrders.irregular}</span>`);

    const insightsHtml = (b.specialOrderInsights || [])
      .map(
        (i) =>
          `<div class="alert alert-${i.level === 'high' ? 'high' : i.level === 'warn' ? 'warn' : 'info'}" style="margin-top:8px"><strong>${escapeHtml(i.title)}</strong><br>${escapeHtml(i.detail)}</div>`
      )
      .join('');

    return `
      <div class="order-strip">
        <div class="row-between">
          <div style="min-width:0; flex:1">
            <div style="font-size:13.5px; font-weight:800; color:var(--text-strong)">${L('Observed Opponent Order Pool', '实测对手桌面指令池')}</div>
            ${
              hasAnyOrder
                ? `<div class="row-wrap" style="margin-top:5px">${summaryPills.join('')}</div>`
                : `<div class="muted" style="margin-top:2px">${L('Going First T1? Leave blank until opponent counts orders.', '我方先手 T1 留空即可，待对手回合亮出指令池再录入。')}</div>`
            }
          </div>
          <div class="row" style="gap:6px; flex-shrink:0">
            ${hasAnyOrder ? `<button class="btn btn-xs btn-ghost" id="btn-clear-orders">${L('Clear', '清空')}</button>` : ''}
            <button class="btn btn-sm ${uiState.ordersDrawerOpen ? '' : 'btn-tinted'}" id="btn-toggle-orders">
              ${uiState.ordersDrawerOpen ? L('Hide', '收起') : hasAnyOrder ? L('Edit', '修改') : L('+ Log Orders', '+ 录入指令')}
            </button>
          </div>
        </div>
        ${insightsHtml}
        ${
          uiState.ordersDrawerOpen
            ? `<div style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border-subtle)">
                <div class="muted" style="margin-bottom:8px">
                  Count <strong>Regular + Irregular Main Orders ONLY</strong> (exclude Lt, Tactical Awareness, and Impetuous). Log special tokens below for hard locks.
                </div>
                <div class="row" style="gap:6px; align-items:flex-end">
                  <div style="flex:1">
                    <div class="muted" style="font-size:11.5px; margin-bottom:3px">Total Main</div>
                    <input id="obs-orders-total" class="input" type="number" inputmode="numeric" min="0" max="20" placeholder="e.g. 11" value="${obsOrders?.total != null ? escapeHtml(String(obsOrders.total)) : ''}" />
                  </div>
                  <div style="flex:1">
                    <div class="muted" style="font-size:11.5px; margin-bottom:3px">Group 1</div>
                    <input id="obs-orders-g1" class="input" type="number" inputmode="numeric" min="0" max="10" placeholder="e.g. 8" value="${obsOrders?.g1 != null ? escapeHtml(String(obsOrders.g1)) : ''}" />
                  </div>
                  <div style="flex:1">
                    <div class="muted" style="font-size:11.5px; margin-bottom:3px">Group 2</div>
                    <input id="obs-orders-g2" class="input" type="number" inputmode="numeric" min="0" max="10" placeholder="e.g. 3" value="${obsOrders?.g2 != null ? escapeHtml(String(obsOrders.g2)) : ''}" />
                  </div>
                  <button class="btn btn-primary" id="btn-apply-orders">Sync</button>
                </div>
                <details style="margin-top:8px" ${obsOrders?.ltOrders != null || obsOrders?.tacAware != null || obsOrders?.impetuous != null || obsOrders?.irregular != null ? 'open' : ''}>
                  <summary>Special Order Clues (Lt / TA / Impetuous / Irregular)</summary>
                  <div class="grid-2" style="margin-top:8px">
                    <div>
                      <div class="muted" style="font-size:11.5px; margin-bottom:3px">Lt Orders (0 = Strategos, 2 = +1)</div>
                      <input id="obs-orders-lt" class="input" type="number" inputmode="numeric" min="0" max="4" placeholder="1 or 2" value="${obsOrders?.ltOrders != null ? escapeHtml(String(obsOrders.ltOrders)) : ''}" />
                    </div>
                    <div>
                      <div class="muted" style="font-size:11.5px; margin-bottom:3px">Tactical Awareness</div>
                      <input id="obs-orders-ta" class="input" type="number" inputmode="numeric" min="0" max="10" placeholder="Visible: ${b.visibleTacAwareCount}" value="${obsOrders?.tacAware != null ? escapeHtml(String(obsOrders.tacAware)) : ''}" />
                    </div>
                    <div>
                      <div class="muted" style="font-size:11.5px; margin-bottom:3px">Impetuous</div>
                      <input id="obs-orders-imp" class="input" type="number" inputmode="numeric" min="0" max="10" placeholder="Visible: ${b.visibleImpetuousCount}" value="${obsOrders?.impetuous != null ? escapeHtml(String(obsOrders.impetuous)) : ''}" />
                    </div>
                    <div>
                      <div class="muted" style="font-size:11.5px; margin-bottom:3px">Irregular</div>
                      <input id="obs-orders-irr" class="input" type="number" inputmode="numeric" min="0" max="15" placeholder="Visible: ${b.visibleIrregularCount}" value="${obsOrders?.irregular != null ? escapeHtml(String(obsOrders.irregular)) : ''}" />
                    </div>
                  </div>
                </details>
              </div>`
            : ''
        }
      </div>
    `;
  };

  const stickyRibbonHtml =
    viewMode === 'enemy'
      ? `
        <div class="budget-ribbon">
          <div class="budget-ribbon-stats">
            <span class="br-item">${L('Rem', '余分')} <span class="br-val ${b.remainingPtsMax >= 25 ? 'warn' : 'cyan'}">${ptsStr} PT</span></span>
            <span class="br-item">· SWC <span class="br-val cyan">${swcStr}</span></span>
            <span class="br-item">· <span class="br-val ${b.orderGapTotal > 0 ? 'danger' : ''}">${isBlindT1 ? L('T1 Blind', '先手盲态') : `${b.orderGapTotal} ${L('hidden ord', '暗面令差')}`}</span></span>
          </div>
          <button class="btn btn-xs btn-tinted" id="btn-intel-to-query">${L('Marker Solver →', '去排雷 →')}</button>
        </div>
      `
      : '';

  const selfAuditMeta = analysis.simulatedCourtesyMeta;
  const selfAuditHiddenSummary = selfAuditMeta?.strippedCount
    ? selfAuditMeta.strippedUnits
        .map((u) => `${escapeHtml(u.unitName)} (${escapeHtml(u.reason)})`)
        .join(', ')
    : '';

  const overviewHtml = `
    ${
      viewMode === 'self_audit'
        ? `<div class="alert alert-info" style="margin-bottom:12px"><strong>${L('Opponent Perspective Simulation:', '对手视角暗表自查：')}</strong> ${
            selfAuditMeta?.strippedCount
              ? L(
                  `Omitted ${selfAuditMeta.strippedCount} private/marker/AD unit(s) (${selfAuditHiddenSummary}), masked Lieutenant/CoC/CI tags, and stripped exact PTS/SWC to show what an opponent can actually deduce from your Courtesy List.`,
                  `已按 N5.3 暗表规则隐藏 ${selfAuditMeta.strippedCount} 个暗面/标记/空降单位（${selfAuditHiddenSummary}），并抹去尉官/CoC/反情报标签与精确分值，还原对手视角的真实可推演信息。`
                )
              : L(
                  'All troopers appear openly on your Courtesy List; masked Lieutenant/CoC/CI tags and stripped exact PTS/SWC to show what an opponent can deduce.',
                  '本表全部单位均在明面出场；已隐去尉官/CoC/反情报标签与精确分值，还原对手看你暗表时能直接反推的破绽。'
                )
          }</div>`
        : ''
    }

    <div class="card card-tight">
      <div class="grid-3">
        <div class="metric-box ${b.remainingPtsMax >= 25 ? 'accent-warn' : ''}">
          <div class="metric-val ${b.remainingPtsMax >= 25 ? 'warn' : ''}">${ptsStr}</div>
          <div class="metric-lbl">${L('Est. Hidden PTS', '估算暗面分值')}</div>
        </div>
        <div class="metric-box">
          <div class="metric-val">${swcStr}</div>
          <div class="metric-lbl">${L('Remaining SWC', '剩余可用 SWC')}</div>
        </div>
        <div class="metric-box ${b.orderGapTotal > 0 ? 'accent-danger' : ''}">
          <div class="metric-val ${b.orderGapTotal > 0 ? 'danger' : ''}">${isBlindT1 ? L('Blind', '盲态') : b.orderGapTotal}</div>
          <div class="metric-lbl">${isBlindT1 ? L('Going-First T1', '先手未见令') : L('Hidden Order Gap', '暗面产令缺口')}</div>
        </div>
      </div>

      <div class="tag-row" style="margin-top:9px">
        <span class="tag">${L('Visible', '明面')} ${b.visiblePtsMin === b.visiblePtsMax ? b.visiblePtsMin : `${b.visiblePtsMin}–${b.visiblePtsMax}`}/${b.maxPoints} PT</span>
        <span class="tag">${b.visibleCount} ${L('models', '明面单位')} · ${b.itsSlotsRemaining} ${L('ITS slots left', '个 ITS 剩坑')}</span>
        ${b.visibleTacAwareCount ? `<span class="tag tag-cyan">${L('Visible TA', '明面 TA')} +${b.visibleTacAwareCount}</span>` : ''}
        ${groupGapPills}
      </div>

      ${
        b.holomaskPtsSlackMax > 0
          ? `<div class="alert alert-warn" style="margin-top:9px; margin-bottom:0">
              <strong>HoloMask Budget Slack up to ${b.holomaskAdjustedPtsMax} PT:</strong> If a cheap HoloMask trooper masquerades as an expensive visible shell, actual hidden points can be higher.
            </div>`
          : ''
      }
      ${
        b.visiblePtsMin > b.maxPoints
          ? `<div class="alert alert-high" style="margin-top:9px; margin-bottom:0">
              Visible estimate exceeds ${b.maxPoints} PT cap — check Import for duplicates or raise the points cap.
            </div>`
          : ''
      }
    </div>

    ${viewMode === 'enemy' ? buildOrdersStripHtml() : ''}

    <div class="desktop-grid-2">
      <div class="card">
        <div class="card-title">
          <span>${L('Lieutenant Audit', '尉官排查')} · ${escapeHtml(factionData.name)}</span>
          <span class="pill pill-muted">${analysis.visibleCandidates.length} ${L('vis', '明')} · ${analysis.hiddenCandidates.length} ${L('hid', '暗')}</span>
        </div>
        ${
          analysis.explicitLt
            ? `<div class="alert alert-warn">${L('Explicit Lt in Full List:', '明表直接标注尉官：')} <strong>${escapeHtml(analysis.explicitLt.unitName)}</strong> (${analysis.explicitLt.pts} PT / ${analysis.explicitLt.swc} SWC)</div>`
            : ''
        }
        <div class="section-label" style="margin-top:2px">${L('Visible Candidates', '明面尉官候选')}</div>
        ${visibleLtHtml}
        ${
          analysis.eliminatedByWeapon?.length
            ? `<details style="margin-top:10px">
                <summary>${L('Eliminated by Visible Weapons / Orders', '已由明面武器/指令排除')} (${analysis.eliminatedByWeapon.length})</summary>
                <div class="text-body" style="margin-top:6px">
                  ${analysis.eliminatedByWeapon
                    .map(
                      (x) =>
                        `• <strong>${escapeHtml(x.unitName)}</strong> (${L('visible', '明面')} ${escapeHtml(x.visibleWeapons.join(', '))} ≠ Lt ${escapeHtml(x.ltWeapons.join(', '))})`
                    )
                    .join('<br>')}
                </div>
              </details>`
            : ''
        }
        <details ${analysis.visibleCandidates.length === 0 ? 'open' : ''} style="margin-top:10px">
          <summary>${L('Hidden / Camo / HoloMask Lt Candidates', '暗面 / 迷彩 / 全息伪装尉官候选')} (${analysis.hiddenCandidates.length})</summary>
          <div style="margin-top:8px">${hiddenLtHtml}</div>
        </details>
      </div>

      <div class="card">
        <div class="card-title"><span>${L('Chain of Command (CoC) & Deception Alerts', '指挥链（CoC）与欺骗警报')}</span></div>
        ${alertsHtml}
        ${
          analysis.eliminatedCocByWeapon?.length
            ? `<details style="margin-top:8px">
                <summary>${L('Eliminated Non-CoC Models', '武器已排除非 CoC 单位')} (${analysis.eliminatedCocByWeapon.length})</summary>
                <div class="text-body" style="margin-top:6px">
                  ${analysis.eliminatedCocByWeapon
                    .map(
                      (x) =>
                        `• <strong>${escapeHtml(x.unitName)}</strong> (${L('visible', '明面')} ${escapeHtml(x.visibleWeapons.join(', '))} ≠ CoC ${escapeHtml(x.cocWeapons.join(', '))})`
                    )
                    .join('<br>')}
                </div>
              </details>`
            : ''
        }
      </div>
    </div>
  `;

  const radarViewHtml = `
    <div class="card">
      <div class="card-title">
        <span>${L('Hidden Threat Radar', '暗面威胁雷达')}</span>
        <span class="pill pill-amber">${escapeHtml(factionData.name)}</span>
      </div>
      <div class="muted" style="margin-bottom:10px">
        ${L(
          'Filtered by remaining PTS, SWC, and AVA. <strong>Tap any unit row</strong> to inspect full stats, weapon loadouts, or log a mid-game reveal.',
          '已按剩余分值、SWC 与 AVA 实时过滤。<strong>点任意兵种行</strong>即可查看完整属性、武器档位或一键登记局中翻标。'
        )}
      </div>
      ${
        isAiConfigured(app.settings)
          ? `<button class="btn btn-primary btn-block" id="btn-ai-deep-read" style="margin-bottom:12px">${L('Ask AI Co-Pilot for Full Courtesy List Breakdown', '让 AI 深度拆解整套对手暗表')}</button>`
          : ''
      }
      <div class="desktop-grid-2">
        ${
          radarBucketsHtml ||
          `<div class="muted" style="padding:12px 0; text-align:center">${L('No additional hidden / Airborne / Camo threats fit remaining budget.', '当前剩余预算内无更多暗面 / 空降 / 迷彩威胁。')}</div>`
        }
      </div>
      ${
        radar?.excludedVisibleMinelayers?.length
          ? `<div class="alert alert-info" style="margin-top:12px">${L('Visible models excluded from Minelayer by open weapons:', '明面武器已排除非布雷单位：')} ${escapeHtml(radar.excludedVisibleMinelayers.join('; '))}</div>`
          : ''
      }
    </div>
  `;

  const revealViewHtml = `
    <div class="desktop-grid-2">
      <div class="card">
        <div class="card-title">
          <span>${L('Logged Mid-Game Reveals', '已登记局中翻标')}</span>
          <span class="pill pill-cyan">${revealedCount} ${L('logged', '条')}</span>
        </div>
        ${revealedListHtml}
      </div>

      <div class="card">
        <div class="card-title">
          <span>${L('Log Newly Revealed Trooper', '登记新翻出 / 空降单位')}</span>
          <button class="btn btn-xs btn-tinted" id="btn-verbal-reveal">${L('Log via Chat', '口语登记')}</button>
        </div>
        <input id="reveal-search" class="input" placeholder="${L('Search unit name, skill, or weapon (e.g. Fiday, Noctifer, Parachutist)...', '搜索兵种名、技能或武器（如 Fiday、Noctifer、伞兵）...')}" value="${escapeHtml(revealSearch)}" style="margin-bottom:8px" />
        <div id="reveal-picker-list">${revealPickerHtml}</div>
      </div>
    </div>
  `;

  container.innerHTML = `
    ${stickyRibbonHtml}

    <div class="seg-bar">
      <button class="seg-btn ${viewMode === 'enemy' ? 'active' : ''}" data-imode="enemy">${L('Enemy Courtesy Intel', '敌方暗表情报')}</button>
      <button class="seg-btn ${viewMode === 'self_audit' ? 'active' : ''}" data-imode="self_audit">${L('Self-Audit My List', '己方暗表自查')}</button>
    </div>

    ${
      viewMode === 'enemy'
        ? `<div class="seg-bar seg-3">
            <button class="seg-btn ${subTab === 'overview' ? 'active' : ''}" data-isub="overview">${L('Overview & Lt', '总览与尉官')}</button>
            <button class="seg-btn ${subTab === 'radar' ? 'active' : ''}" data-isub="radar">${L('Threat Radar', '威胁雷达')} (${radarCount})</button>
            <button class="seg-btn ${subTab === 'reveal' ? 'active' : ''}" data-isub="reveal">${L('Reveal Log', '翻标记录')} (${revealedCount})</button>
          </div>`
        : ''
    }

    ${
      viewMode === 'self_audit' || subTab === 'overview'
        ? overviewHtml
        : subTab === 'radar'
          ? radarViewHtml
          : revealViewHtml
    }
  `;

  container.querySelectorAll('[data-imode]').forEach((btn) =>
    btn.addEventListener('click', () => {
      uiState.intelMode = btn.dataset.imode;
      app.render();
    })
  );

  container.querySelectorAll('[data-isub]').forEach((btn) =>
    btn.addEventListener('click', () => {
      uiState.intelSubTab = btn.dataset.isub;
      const mv = document.getElementById('main-view');
      if (mv) mv.scrollTop = 0;
      app.render();
    })
  );

  container.querySelector('#btn-intel-to-query')?.addEventListener('click', () => {
    uiState.querySubTab = 'filter';
    app.switchTab('query');
  });

  container.querySelector('#btn-toggle-orders')?.addEventListener('click', () => {
    uiState.ordersDrawerOpen = !uiState.ordersDrawerOpen;
    app.render();
  });

  const applyObservedOrders = () => {
    const readNum = (sel) => {
      const v = container.querySelector(sel)?.value?.trim();
      if (v === '' || v == null) return null;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
    };
    const g1 = readNum('#obs-orders-g1');
    const g2 = readNum('#obs-orders-g2');
    const rawTot = readNum('#obs-orders-total');
    const groupCount = Math.max(1, (state.enemyList?.combatGroups || []).length);
    const canSumGroups = (g1 != null && g2 != null) || (groupCount <= 1 && g1 != null);
    const total = rawTot != null ? rawTot : canSumGroups ? (g1 || 0) + (g2 || 0) : null;
    const ltOrders = readNum('#obs-orders-lt');
    const tacAware = readNum('#obs-orders-ta');
    const impetuous = readNum('#obs-orders-imp');
    const irregular = readNum('#obs-orders-irr');

    state.enemyObservedOrders = {
      total,
      g1,
      g2,
      irregular,
      ltOrders,
      tacAware,
      impetuous,
      note: '',
    };
    uiState.ordersDrawerOpen = false;
    app.saveState();
    app.updateTopbar();
    const parts = [];
    if (total != null) parts.push(`${total} Main`);
    if (ltOrders != null) parts.push(`${ltOrders} Lt`);
    if (tacAware != null) parts.push(`TA×${tacAware}`);
    if (impetuous != null) parts.push(`Imp×${impetuous}`);
    if (irregular != null) parts.push(`Irr×${irregular}`);
    app.toast(parts.length ? `Synced observed orders: ${parts.join(' · ')}` : 'Cleared observed orders');
    app.render();
  };

  container.querySelector('#btn-apply-orders')?.addEventListener('click', applyObservedOrders);
  ['#obs-orders-g1', '#obs-orders-g2'].forEach((sel) => {
    container.querySelector(sel)?.addEventListener('input', () => {
      const g1v = container.querySelector('#obs-orders-g1')?.value?.trim();
      const g2v = container.querySelector('#obs-orders-g2')?.value?.trim();
      const totEl = container.querySelector('#obs-orders-total');
      if (totEl && (g1v !== '' || g2v !== '')) {
        totEl.value = String((Number(g1v) || 0) + (Number(g2v) || 0));
      }
    });
  });
  ['#obs-orders-total', '#obs-orders-g1', '#obs-orders-g2', '#obs-orders-lt', '#obs-orders-ta', '#obs-orders-imp', '#obs-orders-irr'].forEach((sel) => {
    container.querySelector(sel)?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') applyObservedOrders();
    });
  });
  container.querySelector('#btn-clear-orders')?.addEventListener('click', () => {
    state.enemyObservedOrders = {
      total: null,
      g1: null,
      g2: null,
      irregular: null,
      ltOrders: null,
      tacAware: null,
      impetuous: null,
      note: '',
    };
    app.saveState();
    app.updateTopbar();
    app.toast('Cleared observed orders and special clues.');
    app.render();
  });

  container.querySelector('#btn-ai-deep-read')?.addEventListener('click', () => {
    uiState.querySubTab = 'chat';
    uiState.pendingAutoPrompt =
      'Analyze this opponent Courtesy List: lead with your single 🎯 Top Call for (1) most likely Lieutenant, (2) most likely hidden package fitting remaining PTS/SWC/order gap, and (3) top 2-3 opening threats to respect. Keep it sharp and concise.';
    app.switchTab('query');
  });

  const bindInspectButtons = (root) => {
    root.querySelectorAll('[data-inspect-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [uidStr, gidStr] = (btn.dataset.inspectUnit || '').split(':');
        const uid = Number(uidStr);
        const gid = gidStr !== '' && gidStr != null ? Number(gidStr) : null;
        if (Number.isFinite(uid)) {
          showUnitInspectPopover({
            app,
            factionData,
            targetList,
            budget: b,
            unitId: uid,
            groupId: gid,
            bucketKey: btn.dataset.inspectBucket || '',
            viewMode,
          });
        }
      });
    });
  };

  const bindPickerButtons = (root) => {
    bindInspectButtons(root);

    root.querySelectorAll('[data-add-fuzzy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [uidStr, scope] = btn.dataset.addFuzzy.split(':');
        const uid = Number(uidStr);
        const allUOpts = optsByUnitId.get(uid) || [];
        if (!allUOpts.length) return;
        const hidOpts = allUOpts.filter(isHiddenOpt);
        const targetOpts = scope === 'all' || !hidOpts.length ? allUOpts : hidOpts;
        const ptsMin = Math.min(...targetOpts.map((o) => o.pts));
        const ptsMax = Math.max(...targetOpts.map((o) => o.pts));
        const swcMin = Math.min(...targetOpts.map((o) => o.swc));
        const swcMax = Math.max(...targetOpts.map((o) => o.swc));
        const isFuzzy = targetOpts.length > 1;
        const offTableAtStart = targetOpts.every(
          (o) =>
            (o.flags?.combatJump && !isDeploymentPhaseCombatJump(o.flags, o.unitId)) ||
            o.flags?.parachutist ||
            (o.flags?.hiddenDeploy && !o.flags?.camo)
        );
        const rep = targetOpts[0];
        const ptsStrLocal = ptsMin === ptsMax ? `${ptsMin}` : `${ptsMin}–${ptsMax}`;
        const swcStrLocal = swcMin === swcMax ? `${swcMin}` : `${swcMin}–${swcMax}`;

        state.enemyRevealed = [
          ...(state.enemyRevealed || []),
          {
            id: `rev_${Date.now()}`,
            unitId: rep.unitId,
            unitName: rep.unitName,
            groupId: isFuzzy ? null : rep.groupId,
            optionId: isFuzzy ? null : rep.optionId,
            optionName: isFuzzy
              ? `Fuzzy range (${targetOpts.length} profiles)`
              : `${rep.optionName} (${(rep.weapons || []).slice(0, 2).join(', ')})`,
            isFuzzy,
            status: 'confirmed',
            pts: ptsMin,
            ptsMin,
            ptsMax,
            swc: swcMin,
            swcMin,
            swcMax,
            offTableAtStart,
            flags: rep.flags,
            note: isFuzzy ? 'Fuzzy log' : 'Mid-game reveal',
            timestamp: Date.now(),
          },
        ];
        app.saveState();
        app.toast(`Logged: ${rep.unitName} (-${ptsStrLocal} PT / -${swcStrLocal} SWC)`);
        app.render();
      });
    });

    root.querySelectorAll('[data-add-reveal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [uid, gid, oid] = btn.dataset.addReveal.split(':').map(Number);
        const hit = allEnemyOpts.find((o) => o.unitId === uid && o.groupId === gid && o.optionId === oid);
        if (!hit) return;
        const offTableAtStart = Boolean(
          (hit.flags?.combatJump && !isDeploymentPhaseCombatJump(hit.flags, hit.unitId)) ||
            hit.flags?.parachutist ||
            (hit.flags?.hiddenDeploy && !hit.flags?.camo)
        );
        state.enemyRevealed = [
          ...(state.enemyRevealed || []),
          {
            id: `rev_${Date.now()}`,
            unitId: hit.unitId,
            unitName: hit.unitName,
            groupId: hit.groupId,
            optionId: hit.optionId,
            optionName: `${hit.optionName} (${(hit.weapons || []).slice(0, 2).join(', ')})`,
            isFuzzy: false,
            status: 'confirmed',
            pts: hit.pts,
            ptsMin: hit.pts,
            ptsMax: hit.pts,
            swc: hit.swc,
            swcMin: hit.swc,
            swcMax: hit.swc,
            offTableAtStart,
            flags: hit.flags,
            note: 'Confirmed reveal',
            timestamp: Date.now(),
          },
        ];
        app.saveState();
        app.toast(`Confirmed reveal: ${hit.unitName} (-${hit.pts} PT / -${hit.swc} SWC)`);
        app.render();
      });
    });
  };

  bindPickerButtons(container);

  container.querySelector('#btn-verbal-reveal')?.addEventListener('click', () => {
    uiState.querySubTab = 'chat';
    uiState.chatDraft = 'Revealed a ';
    app.switchTab('query');
  });

  const revInput = container.querySelector('#reveal-search');
  const pickerListEl = container.querySelector('#reveal-picker-list');
  if (revInput && pickerListEl) {
    const refreshPickerOnly = async () => {
      uiState.revealSearch = revInput.value;
      pickerListEl.innerHTML = await buildRevealPickerHtml(revInput.value);
      bindPickerButtons(pickerListEl);
    };
    revInput.addEventListener('input', refreshPickerOnly);
  }

  container.querySelectorAll('[data-refine-reveal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [idxStr, gidStr, oidStr] = btn.dataset.refineReveal.split(':');
      const idx = Number(idxStr);
      const gid = Number(gidStr);
      const oid = Number(oidStr);
      const existing = state.enemyRevealed?.[idx];
      if (!existing) return;
      const hit = allEnemyOpts.find((o) => o.unitId === existing.unitId && o.groupId === gid && o.optionId === oid);
      if (!hit) return;
      state.enemyRevealed[idx] = {
        ...existing,
        groupId: hit.groupId,
        optionId: hit.optionId,
        optionName: `${hit.optionName} (${(hit.weapons || []).slice(0, 2).join(', ')})`,
        isFuzzy: false,
        status: 'confirmed',
        pts: hit.pts,
        ptsMin: hit.pts,
        ptsMax: hit.pts,
        swc: hit.swc,
        swcMin: hit.swc,
        swcMax: hit.swc,
        offTableAtStart: Boolean(
          (hit.flags?.combatJump && !isDeploymentPhaseCombatJump(hit.flags, hit.unitId)) ||
            hit.flags?.parachutist ||
            (hit.flags?.hiddenDeploy && !hit.flags?.camo)
        ),
        flags: hit.flags,
        note: 'Refined & confirmed',
      };
      app.saveState();
      app.toast(`Locked profile: ${hit.unitName} (${hit.pts} PT / ${hit.swc} SWC)`);
      app.render();
    });
  });

  container.querySelectorAll('[data-rm-reveal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.rmReveal);
      state.enemyRevealed.splice(idx, 1);
      app.saveState();
      app.render();
    });
  });
}
