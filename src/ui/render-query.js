/**
 * Tab 3: Tactical Marker Solver & Multi-API Co-Pilot Workspace (Global English Edition).
 * Features 3 focused views + Desktop Split-View live opponent budget sidebar:
 *   1. Tactical Q&A (Offline English NLU or connected BYOK AI + Red-Team Auditor)
 *   2. 1-Tap Marker Solver (Instant zero-API multi-marker combo & mine/decoy breakdown)
 *   3. Faction Search (Zero-latency local search across all faction stealth tricks & weapons)
 */

import { escapeHtml, renderMarkdown } from './markdown.js';
import { L, isZh } from '../i18n/index.js';
import { getFactionData } from '../data/db.js';
import { computeBudgetSnapshot } from '../engine/match-state.js';
import { solveMarkerQuery, ZONE_LABELS } from '../engine/marker-solver.js';
import { searchFactionUnits } from '../harness/tools.js';
import { runHarnessTurn, formatLocalDeterministicAnswer } from '../harness/orchestrator.js';
import { isAiConfigured } from '../ai/provider-client.js';
import { showUnitInspectPopover } from './render-intel.js';

function getZones() {
  return [
    { id: 'dz', label: L('0–12" DZ', '0–12" 部署区') },
    { id: 'fd4', label: L('12–16" FD+4', '12–16" 前布+4') },
    { id: 'fd8', label: L('16–20" FD+8', '16–20" 前布+8') },
    { id: 'mid_own', label: L('20–24" Infil', '20–24" 己半场渗透') },
    { id: 'outside_dz', label: L('12–24" Midfield', '12–24" 部署区外') },
    { id: 'enemy_half', label: L('>24" Crossed', '>24" 过中线') },
    { id: 'any', label: L('Whole Table', '全图不限') },
    { id: 'airborne', label: L('Airborne / AD', '空降 / 伞降') },
  ];
}

function getMarkerTypes() {
  return [
    { id: 'camo', label: L('Camo Marker', '迷彩标') },
    { id: 'decoy', label: L('Decoy', '诱饵') },
    { id: 'perimeter', label: L('Perimeter / Open', '明面警戒物') },
    { id: 'hd', label: L('Hidden (HD)', '隐藏部署') },
    { id: 'holo', label: L('Holo', '全息') },
    { id: 'imp', label: L('IMP', '冒充') },
    { id: 'any', label: L('Any', '不限') },
  ];
}

const SILHOUETTES = [
  { val: 2, label: 'S2' },
  { val: 1, label: 'S1' },
  { val: null, label: 'Any' },
  { val: 3, label: 'S3' },
  { val: 4, label: 'S4' },
  { val: 5, label: 'S5' },
  { val: 6, label: 'S6' },
  { val: 7, label: 'S7' },
  { val: 8, label: 'S8' },
  { val: 0, label: 'S0' },
];

function getMimetisms() {
  return [
    { val: null, label: L('Unknown', '未知') },
    { val: 0, label: L('Mim 0 (No Mines)', '无拟态（排雷）') },
    { val: -3, label: L('Mim -3 (Incl. Mines)', '拟态 -3（含雷）') },
    { val: -6, label: L('Mim -6 (No Mines)', '拟态 -6（排雷）') },
  ];
}

const CLUSTERS = [
  { val: 1, label: '1' },
  { val: 2, label: '2' },
  { val: 3, label: '3' },
  { val: 4, label: '4' },
  { val: 5, label: '5' },
  { val: 6, label: '6' },
  { val: 8, label: '8' },
  { val: 10, label: '10' },
  { val: 12, label: '12' },
];

function getProximities() {
  return [
    { val: 'unknown', label: L('Unmeasured 8" (Default)', '未测 8"（默认）') },
    { val: 'clustered', label: L('Clustered (<8")', '扎堆（<8"）') },
    { val: 'dispersed', label: L('Dispersed (>8")', '分散（>8"）') },
  ];
}

const SEARCH_SHORTCUTS = ['Camo', 'Mim 0', 'Minelayer', 'Decoy', 'MadTrap', 'Repeater', 'Holo', 'IMP', 'HD', 'Airborne', 'Lieutenant', 'MSV'];

function getChatExamples() {
  return isZh()
    ? [
        '帮我综合分析这套对手暗表：谁最可能是尉官？开局有什么隐藏威胁？',
        '12–16" 前布区有 4 个迷彩标，最可能是什么本体+地雷组合？',
        '中线附近有 2 个 -3 迷彩标，是布雷手还是两个独立真身？',
        '对手桌上有 13 个主令和 2 个尉官令，帮我锁定暗面单位！',
      ]
    : [
        'Analyze this Courtesy List — who is the Lt and what are the opening threats?',
        '4 camo markers at 12-16" — what is the most likely body + mine combo?',
        '2 camo markers near the midline at mim -3 — Minelayer or two bodies?',
        'He has 13 main orders and 2 Lt orders — lock down the hidden units!',
      ];
}

const TOOL_HUMAN_LABELS = {
  solve_marker_or_zone: 'Marker Solver',
  analyze_enemy_lieutenants: 'Lt Audit',
  set_enemy_table_orders: 'Sync Orders',
  record_enemy_reveal: 'Log Reveal',
  get_match_overview: 'Match Ledger',
  get_faction_tactical_index: 'Faction Radar',
  lookup_faction_unit: 'Unit Lookup',
  search_n5_rules_and_its18: 'N5.3 Rules',
  search_infinity_wiki_live: 'Live Wiki',
  auto_continue: 'Continue',
  red_team_audit: 'Red-Team Audit',
};
const humanToolName = (name) => TOOL_HUMAN_LABELS[name] || name;

function buildConciseCandidateTags(u) {
  const out = [];
  const seen = new Set();
  const push = (label, cls = '') => {
    const key = label.toLowerCase();
    if (seen.has(key) || out.length >= 5) return;
    seen.add(key);
    out.push(`<span class="tag ${cls}">${escapeHtml(label)}</span>`);
  };

  if (u.maxMarkersPerCopy > 1) push(`Up to ${u.maxMarkersPerCopy} markers`, 'tag-green');

  for (const b of u.threatBadges || []) {
    if (/Lt/i.test(b)) push(b, 'tag-red');
    else if (/^Mine/i.test(b)) push(b, 'tag-amber');
    else if (/Mimetism/i.test(b)) push(b, 'tag-cyan');
    else if (/Hacker/i.test(b)) push('Hacker', 'tag-cyan');
  }

  for (const t of u.tags || []) {
    if (/^HD$/i.test(t)) push('HD', 'tag-red');
    else if (/^Infiltration$/i.test(t)) push('Infiltration', 'tag-cyan');
    else if (/^FD\+/i.test(t)) push(t, 'tag-cyan');
    else if (/^Camo/i.test(t)) push(t, 'tag-amber');
    else if (/^Decoy/i.test(t)) push(t, 'tag-cyan');
    else if (/^Holo/i.test(t)) push(t, 'tag-cyan');
    else if (/^IMP/i.test(t)) push(t, 'tag-red');
    else if (/^Minelayer/i.test(t) && ![...seen].some((k) => k.startsWith('mine'))) push('Minelayer', 'tag-amber');
  }

  return out.join('');
}

function pickDiffOptionTags(o, unitTags) {
  const baseSet = new Set((unitTags || []).map((t) => String(t).toLowerCase()));
  const raw = [...new Set([...(o.tags || []), ...(o.isLt ? ['Lt'] : [])])];
  const keep = raw.filter((t) => {
    const low = t.toLowerCase();
    if (low === 'lt' || low === 'minelayer' || low === 'hacker' || low === 'coc') return true;
    return !baseSet.has(low);
  });
  return keep.slice(0, 3);
}

function renderDeterministicResultHtml(res) {
  if (!res || res.status !== 'ok') return '';

  const diagHtml = res.natureDiagnosis
    ? `
      <div class="alert alert-info" style="margin-bottom:10px">
        <div style="font-weight:800; color:var(--cyan); margin-bottom:4px">Marker Nature Diagnosis</div>
        <div>${renderMarkdown(res.natureDiagnosis.verdict)}</div>
        <div class="tag-row">
          ${(res.natureDiagnosis.presentMechs || []).map((m) => `<span class="tag tag-amber">Has: ${escapeHtml(m)}</span>`).join('')}
          ${(res.natureDiagnosis.absentMechs || []).map((m) => `<span class="tag">No: ${escapeHtml(m)}</span>`).join('')}
        </div>
      </div>
    `
    : '';

  const combosHtml =
    res.multiMarkerCombos?.length > 0
      ? `
        <div class="section-label" style="margin-top:4px">Top ${res.query.clusterCount}-Marker Combinations (${res.multiMarkerCombos.length})</div>
        ${res.multiMarkerCombos
          .slice(0, 4)
          .map((c) => {
            const cls = c.likelihood === 'high' ? 'alert-high' : c.likelihood === 'medium' ? 'alert-warn' : 'alert-info';
            const badge =
              c.likelihood === 'high'
                ? '<span class="pill pill-red">High</span>'
                : c.likelihood === 'medium'
                  ? '<span class="pill pill-amber">Likely</span>'
                  : '<span class="pill pill-muted">Alt</span>';
            return `
              <div class="alert ${cls}">
                <div class="row-between" style="align-items:flex-start; gap:6px">
                  <div class="row-wrap" style="align-items:center">
                    ${badge}
                    <strong style="font-size:13.5px">${escapeHtml(c.composition)}</strong>
                  </div>
                  <span class="pill pill-cyan">${c.totalPts}pt / ${c.totalSwc}</span>
                </div>
                <div class="text-body" style="margin-top:5px">${escapeHtml(c.headline)}</div>
              </div>
            `;
          })
          .join('')}
      `
      : '';

  const directHtml = res.directCandidates.length
    ? res.directCandidates
        .map(
          (u) => `
        <div class="unit-item">
          <div class="row-between" style="align-items:flex-start">
            <div style="min-width:0; flex:1">
              <div class="unit-name">
                <button type="button" class="unit-inspect-link" data-q-inspect="${u.unitId}">${escapeHtml(u.unitName)}<span class="unit-inspect-hint"> ▾</span></button>
              </div>
              <div class="unit-subname">${escapeHtml(u.type)} · S${u.s ?? '-'} · AVA rem ${u.avaRemaining}</div>
            </div>
            <span class="pill pill-amber">${u.ptsRange} PT / ${u.swcRange}</span>
          </div>
          <div class="tag-row">${buildConciseCandidateTags(u)}</div>
          ${
            u.options?.length
              ? `<div class="loadout-list">${u.options
                  .slice(0, 4)
                  .map((o) => {
                    const diffTags = pickDiffOptionTags(o, u.tags);
                    return `
                      <div class="loadout-row">
                        <span class="loadout-price">${o.pts}pt / ${o.swc}</span>
                        <div class="loadout-body">
                          ${diffTags.length ? `<span class="loadout-role-tags">[${escapeHtml(diffTags.join(' · '))}] </span>` : ''}
                          ${escapeHtml((o.weapons || []).slice(0, 3).join(' · ') || o.optionName || 'Base Loadout')}
                        </div>
                      </div>
                    `;
                  })
                  .join('')}</div>`
              : `<div class="unit-weapons">Weapons: ${escapeHtml(u.keyWeapons.join(' · '))}</div>`
          }
        </div>
      `
        )
        .join('')
    : '<div class="alert alert-warn">No direct stealth bodies match current zone, silhouette, and remaining budget — inspect Marker Diagnosis &amp; Extra Possibilities below!</div>';

  const adjacentHtml = res.adjacentZoneCandidates?.length
    ? `
      <div class="alert alert-info" style="margin-top:10px">
        <strong>${escapeHtml(res.adjacentZoneNote)}</strong>
        <div class="text-body" style="margin-top:5px">
          ${res.adjacentZoneCandidates
            .map((u) => `• <strong>${escapeHtml(u.unitName)}</strong> (${u.ptsRange}pt / ${u.swcRange}swc · ${escapeHtml(u.tags.slice(0, 3).join(' / '))})`)
            .join('<br>')}
        </div>
      </div>
    `
    : res.adjacentZoneNote
      ? `<div class="muted" style="margin-top:8px">${escapeHtml(res.adjacentZoneNote)}</div>`
      : '';

  const overHtml = res.overBudgetCandidates?.length
    ? `
      <details style="margin-top:8px">
        <summary>Over Current Estimated Budget / AVA (${res.overBudgetCandidates.length})</summary>
        <div class="muted" style="margin-top:5px">
          ${res.overBudgetCandidates.map((u) => `${escapeHtml(u.unitName)} (${u.ptsRange}pt/${u.swcRange}swc)`).join(' · ')}
        </div>
      </details>
    `
    : '';

  const extraHtml = res.extraPossibilities.length
    ? res.extraPossibilities
        .map((ep) => {
          const cls = ep.priority === 'high' ? 'alert-high' : ep.priority === 'medium' ? 'alert-warn' : 'alert-info';
          return `
            <div class="alert ${cls}">
              <strong>${escapeHtml(ep.category)}</strong>
              <div style="margin-top:2px">${escapeHtml(ep.headline)}</div>
              <div class="text-body" style="margin-top:5px">
                ${ep.items.slice(0, 6).map((it) => `• ${escapeHtml(it)}`).join('<br>')}
              </div>
            </div>
          `;
        })
        .join('')
    : '<div class="muted">No extra Mines / Holos / Decoys / Impersonators in this zone.</div>';

  const countersHtml = res.myCounters?.length
    ? `
      <div class="section-label">Your Anti-Stealth Counter-Tools</div>
      ${res.myCounters
        .map(
          (c) => `
        <div class="unit-item">
          <div class="unit-name">${escapeHtml(c.unitName)} <span class="muted">WIP ${c.wip ?? '-'}</span></div>
          <div class="unit-weapons">${escapeHtml(c.tools.join(' · '))}</div>
        </div>
      `
        )
        .join('')}
    `
    : '';

  const mimBadge =
    res.query.mimetism === 0
      ? ' · Mim 0'
      : res.query.mimetism === -3
        ? ' · Mim -3'
        : res.query.mimetism === -6
          ? ' · Mim -6'
          : '';

  return `
    <div class="card">
      <div class="card-title">
        <span>${escapeHtml(res.factionName)} · ${escapeHtml(res.query.zoneLabel)}${mimBadge}${res.query.clusterCount > 1 ? ` · ${res.query.clusterCount} markers` : ''}</span>
        ${
          res.budget
            ? `<span class="pill pill-amber">Rem ${res.budget.remainingPtsMin}–${res.budget.remainingPtsMax} PT / ${res.budget.remainingSwcMax}</span>`
            : '<span class="pill pill-muted">Unfiltered</span>'
        }
      </div>

      ${diagHtml}
      ${combosHtml}

      <div class="section-label">Direct Legal Candidates (${res.directCandidates.length}) <span class="muted" style="font-weight:500">Tap unit for full stats</span></div>
      ${directHtml}
      ${adjacentHtml}
      ${overHtml}

      <div class="section-label">Extra Possibilities (Mines / Decoys / Holos / IMP / HD)</div>
      ${extraHtml}

      ${countersHtml}
    </div>
  `;
}

function buildDesktopSidePanelHtml(enemyFactionData, state, budget) {
  const ptsStr = budget.remainingPtsMin === budget.remainingPtsMax ? `${budget.remainingPtsMax}` : `${budget.remainingPtsMin}–${budget.remainingPtsMax}`;
  const swcStr = budget.remainingSwcMin === budget.remainingSwcMax ? `${budget.remainingSwcMax}` : `${budget.remainingSwcMin}–${budget.remainingSwcMax}`;
  const visEntries = (state.enemyList?.entries || []).filter((e) => !e.isPeripheralCompanion);
  const revealed = state.enemyRevealed || [];

  return `
    <aside class="desktop-context-rail">
      <div class="card card-tight">
        <div class="card-title">
          <span>${escapeHtml(enemyFactionData.name)}</span>
          <span class="pill pill-cyan">${L('Live Ledger', '实时账本')}</span>
        </div>
        <div class="grid-2" style="margin-bottom:8px">
          <div class="metric-box ${budget.remainingPtsMax >= 25 ? 'accent-warn' : ''}">
            <div class="metric-val ${budget.remainingPtsMax >= 25 ? 'warn' : ''}" style="font-size:16px">${ptsStr}</div>
            <div class="metric-lbl">${L('Hidden PTS', '暗面余分')}</div>
          </div>
          <div class="metric-box">
            <div class="metric-val" style="font-size:16px">${swcStr}</div>
            <div class="metric-lbl">${L('Rem SWC', '剩余 SWC')}</div>
          </div>
        </div>
        <div class="tag-row" style="margin-top:0">
          <span class="tag">${budget.visibleCount} ${L('visible', '明面')}</span>
          <span class="tag">${budget.itsSlotsRemaining} ${L('ITS slots left', 'ITS 剩坑')}</span>
          ${
            budget.turnObservationMode === 'going_first_blind' && budget.orderGapSource === 'none'
              ? `<span class="tag tag-cyan">${L('T1 Blind', '先手盲态')}</span>`
              : `<span class="tag tag-amber">${budget.orderGapTotal} ${L('hidden ord', '暗面令差')}</span>`
          }
        </div>
      </div>

      <div class="card card-tight">
        <div class="card-title">
          <span>${L('Visible Roster', '明面名单')} (${visEntries.length})</span>
          <button type="button" class="btn btn-xs btn-ghost" id="btn-rail-open-intel">${L('Full Intel →', '完整情报 →')}</button>
        </div>
        <div class="rail-unit-list">
          ${visEntries
            .slice(0, 15)
            .map(
              (e) =>
                `<div class="rail-unit-row"><span>G${e.groupNo} · ${escapeHtml(e.unitName)}</span><span class="muted">${e.pts}pt</span></div>`
            )
            .join('')}
        </div>
      </div>

      ${
        revealed.length
          ? `<div class="card card-tight">
              <div class="card-title"><span>Revealed Mid-Game (${revealed.length})</span></div>
              ${revealed
                .map(
                  (r) =>
                    `<div class="rail-unit-row"><span>${escapeHtml(r.unitName)}</span><span class="pill pill-amber" style="font-size:10.5px">${r.ptsMin ?? r.pts}pt</span></div>`
                )
                .join('')}
            </div>`
          : ''
      }
    </aside>
  `;
}

export async function renderQueryTab(container, app) {
  const { state, uiState, settings } = app;
  const q = uiState.quickQuery;
  const subTab = uiState.querySubTab || 'filter';
  const hasEnemy = Boolean(state.enemyList?.factionId);
  const aiReady = isAiConfigured(settings);

  const subBarHtml = `
    <div class="seg-bar seg-3">
      <button class="seg-btn ${subTab === 'filter' ? 'active' : ''}" data-qsub="filter">${L('1-Tap Solver', '一键排雷')}</button>
      <button class="seg-btn ${subTab === 'chat' ? 'active' : ''}" data-qsub="chat">${L('Tactical Q&A', '战术问答')}</button>
      <button class="seg-btn ${subTab === 'search' ? 'active' : ''}" data-qsub="search">${L('Faction Search', '阵营速查')}</button>
    </div>
  `;

  if (!hasEnemy) {
    container.innerHTML = `
      ${subBarHtml}
      <div class="card" style="text-align:center; padding:32px 16px">
        <div style="font-weight:800; font-size:16px; color:var(--text-strong); margin-bottom:6px">${L('Load an Opponent Courtesy List or Pick a Faction First', '请先导入对手暗表或选定对手阵营')}</div>
        <div class="muted" style="margin-bottom:16px">${L('Once an opponent faction is loaded, solve camo markers, Minelayer combos, Decoys, and hidden threats instantly.', '选定对手阵营后，即可立刻反推迷彩标、布雷手、假标组合与暗面威胁。')}</div>
        <button class="btn btn-primary" id="btn-q-goto-import">${L('Go to Import', '前往导入')}</button>
      </div>
    `;
    container.querySelectorAll('[data-qsub]').forEach((b) =>
      b.addEventListener('click', () => {
        uiState.querySubTab = b.dataset.qsub;
        app.render();
      })
    );
    container.querySelector('#btn-q-goto-import')?.addEventListener('click', () => app.switchTab('import'));
    return;
  }

  const enemyFactionData = await getFactionData(state.enemyList.factionId);
  const liveBudget = computeBudgetSnapshot(
    state.enemyList,
    state.enemyRevealed,
    enemyFactionData,
    state.enemyObservedOrders
  );
  const desktopSideHtml = buildDesktopSidePanelHtml(enemyFactionData, state, liveBudget);

  const bindUnitInspect = (root, budgetObj = liveBudget) => {
    root.querySelectorAll('[data-q-inspect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = Number(btn.dataset.qInspect);
        if (Number.isFinite(uid)) {
          showUnitInspectPopover({
            app,
            factionData: enemyFactionData,
            targetList: state.enemyList,
            budget: budgetObj,
            unitId: uid,
            bucketKey: 'camo',
            viewMode: 'enemy',
          });
        }
      });
    });
    root.querySelector('#btn-rail-open-intel')?.addEventListener('click', () => app.switchTab('intel'));
  };

  const paintLiveBubble = () => {
    const statusEl = document.getElementById('live-status-text');
    const bodyEl = document.getElementById('live-stream-body');
    const pane = document.getElementById('chat-scroll-pane');
    const sec = uiState.sendingStartedAt ? Math.max(0, Math.floor((Date.now() - uiState.sendingStartedAt) / 1000)) : 0;
    const toolsBadge = uiState.liveToolsDone?.length ? ` · ${uiState.liveToolsDone.length} checked` : '';
    if (statusEl) {
      statusEl.textContent = `${uiState.sendingStatus || 'Analyzing...'}${toolsBadge} (${sec}s)`;
    }
    if (bodyEl && uiState.liveStreamContent) {
      const stickBottom = !pane || pane.scrollHeight - pane.scrollTop - pane.clientHeight < 90;
      bodyEl.innerHTML = renderMarkdown(uiState.liveStreamContent);
      if (pane && stickBottom) pane.scrollTop = pane.scrollHeight;
    }
  };

  const sendQuestion = async (text) => {
    const clean = String(text || '').trim();
    if (!clean || uiState.isSending) return;
    uiState.querySubTab = 'chat';
    uiState.chatMessages.push({ role: 'user', content: clean });
    uiState.chatDraft = '';
    uiState.isSending = true;
    uiState.sendingStartedAt = Date.now();
    uiState.liveStreamContent = '';
    uiState.liveToolsDone = [];
    uiState.activeAbortCtrl = new AbortController();
    const persona = app.getAiPersona();
    uiState.sendingStatus = aiReady ? `${persona.icon} ${persona.connectVerb}...` : 'Running offline deterministic N5.3 core...';
    app.render();

    let lastDeltaPaint = 0;
    const tickTimer = setInterval(paintLiveBubble, 1000);

    try {
      const historyForApi = uiState.chatMessages
        .slice(0, -1)
        .filter((m) => m.mode !== 'error' && !m.stopped)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));
      const res = await runHarnessTurn({
        userText: clean,
        history: historyForApi,
        settings: app.settings,
        matchState: state,
        signal: uiState.activeAbortCtrl.signal,
        onStateMutated: () => {
          app.saveState();
          app.updateTopbar();
        },
        onToolEvent: (ev) => {
          const pNow = app.getAiPersona();
          if (ev.phase === 'model_start') {
            uiState.sendingStatus =
              ev.effort === 'high' ? `${pNow.icon} ${pNow.name} deep analysis...` : `${pNow.icon} ${pNow.name} thinking...`;
          } else if (ev.phase === 'model_generating') {
            uiState.liveStreamContent = '';
            uiState.sendingStatus = `N5.3 data verified · ${pNow.name} drafting briefing...`;
          } else if (ev.phase === 'start') {
            uiState.sendingStatus =
              ev.name === 'red_team_audit'
                ? 'Running Red-Team fact audit...'
                : ev.name === 'auto_continue'
                  ? 'Finishing remaining points...'
                  : `Running ${humanToolName(ev.name)}...`;
          } else if (ev.phase === 'end') {
            uiState.liveToolsDone = [...(uiState.liveToolsDone || []), ev.name];
            uiState.sendingStatus =
              ev.name === 'red_team_audit'
                ? ev.fixedCount > 0
                  ? `Red-Team caught & fixed ${ev.fixedCount} issue(s)`
                  : 'Red-Team audit passed'
                : `${pNow.name} synthesizing...`;
          }
          paintLiveBubble();
        },
        onStreamDelta: (delta) => {
          const pNow = app.getAiPersona();
          if (delta.content) {
            uiState.liveStreamContent = delta.content;
            uiState.sendingStatus = `${pNow.icon} ${pNow.name} streaming`;
          } else if (delta.hasToolCalls) {
            const tn = delta.toolNames?.length ? ` (${delta.toolNames.map(humanToolName).join(' / ')})` : '';
            uiState.sendingStatus = `${pNow.name} querying N5.3 tools${tn}...`;
          } else if (delta.reasoning) {
            uiState.sendingStatus = `${pNow.name} reasoning (${delta.reasoning.length} chars)...`;
          }
          const now = Date.now();
          if (now - lastDeltaPaint >= 80) {
            lastDeltaPaint = now;
            paintLiveBubble();
          }
        },
      });
      uiState.chatMessages.push({
        role: 'assistant',
        content: res.answer,
        mode: res.mode,
        providerName: res.providerName || '',
        model: res.model,
        effort: res.effort,
        toolTrace: res.toolTrace,
        redTeamAudit: res.redTeamAudit || null,
      });
    } catch (err) {
      const partial = (uiState.liveStreamContent || '').trim();
      if (err?.name === 'AbortError') {
        uiState.chatMessages.push({
          role: 'assistant',
          content: partial ? `${partial}\n\n*(Stopped by user)*` : 'Stopped by user.',
          mode: 'stopped',
          stopped: true,
          toolTrace: [],
        });
      } else {
        uiState.chatMessages.push({
          role: 'assistant',
          content:
            (partial ? `${partial}\n\n---\n` : '') +
            `Request failed: ${err.message}\n\nRetry or switch to the **1-Tap Solver** tab for instant 100% offline deduction.`,
          mode: 'error',
          toolTrace: [],
        });
      }
    } finally {
      clearInterval(tickTimer);
      uiState.isSending = false;
      uiState.sendingStatus = '';
      uiState.sendingStartedAt = 0;
      uiState.liveStreamContent = '';
      uiState.liveToolsDone = [];
      uiState.activeAbortCtrl = null;
      app.render();
      const pane = document.getElementById('chat-scroll-pane');
      if (pane) pane.scrollTop = pane.scrollHeight;
    }
  };

  // === SUB-VIEW 1: Tactical Q&A ===
  if (subTab === 'chat') {
    const chatHtml = (uiState.chatMessages || [])
      .map((m) => {
        if (m.role === 'user') {
          return `<div class="msg msg-user">${escapeHtml(m.content)}</div>`;
        }
        const traces = (m.toolTrace || [])
          .map((t) => {
            if (t.name === 'red_team_audit') {
              if (t.fixedCount > 0) {
                return `<span class="tag tag-amber">Red-Team Fixed ${t.fixedCount}</span>`;
              }
              return '<span class="tag tag-green">Red-Team Verified</span>';
            }
            return `<span class="tag">${escapeHtml(humanToolName(t.name))}</span>`;
          })
          .join('');
        const rtDetailsHtml =
          m.redTeamAudit?.fixedCount > 0 && m.redTeamAudit?.issues?.length
            ? `<details style="margin-top:8px"><summary style="color:var(--amber)">View ${m.redTeamAudit.issues.length} Red-Team fix(es)</summary><div class="text-body" style="margin-top:5px">${m.redTeamAudit.issues.map((it) => `• ${escapeHtml(it)}`).join('<br>')}</div></details>`
            : '';
        const pNow = app.getAiPersona();
        const modeBadge =
          m.mode && m.mode !== 'local_deterministic' && m.mode !== 'error' && m.mode !== 'stopped'
            ? `<span class="trace-pill">${pNow.icon} ${escapeHtml(m.providerName || pNow.providerName)}${m.effort === 'high' ? ' ✦' : ''}</span>`
            : '<span class="trace-pill">Offline N5.3 Core</span>';
        return `
          <div class="msg msg-ai">
            <div class="trace-bar">${modeBadge}${traces}</div>
            ${renderMarkdown(m.content)}
            ${rtDetailsHtml}
          </div>
        `;
      })
      .join('');

    const personaNow = app.getAiPersona();

    container.innerHTML = `
      <div class="solver-workbench-split">
        <div class="chat-shell">
          ${subBarHtml}
          <div class="row-between" style="margin-bottom:6px">
            <div class="chip-rail" style="flex:1">
              <button class="chip" data-quick-prompt="${escapeHtml(L('Analyze this opponent Courtesy List — give your Top Call Lt, hidden package, and opening threats.', '综合分析这套对手暗表：给出最可能的尉官、暗面核心组合与开局威胁。'))}">${L('Analyze List', '整表拆解')}</button>
              <button class="chip" data-quick-prompt="${escapeHtml(L('4 camo markers at 12-16 inches — what is the most likely combination?', '12-16 寸前布区有 4 个迷彩标，最可能是什么组合？'))}">${L('4 Camo 12–16"', '前布4·四标')}</button>
              <button class="chip" data-quick-prompt="${escapeHtml(L('2 camo markers near midline at mim -3 — Minelayer or independent bodies?', '中线附近有 2 个 -3 迷彩标，是布雷还是双本体？'))}">${L('2 Midline Mim-3', '中线·两-3标')}</button>
              <button class="chip" data-quick-prompt="${escapeHtml(L('Who is the most likely enemy Lieutenant and are there CoC or HoloMask traps?', '谁最可能是对手尉官？有没有 CoC 或 HoloMask 陷阱？'))}">${L('Who is the Lt?', '谁是尉官？')}</button>
            </div>
            ${uiState.chatMessages?.length ? `<button id="btn-clear-chat" class="btn btn-xs btn-ghost">${L('Clear', '清空')}</button>` : ''}
          </div>

          <div id="chat-scroll-pane" class="chat-scroll-pane">
            <div class="chat-stream">
              ${
                chatHtml ||
                `<div class="card card-tight">
                  <div class="row-between" style="margin-bottom:6px">
                    <strong style="font-size:14px; color:var(--text-strong)">${L('Opponent', '对手阵营')}: ${escapeHtml(enemyFactionData.name)}</strong>
                    <span class="pill ${personaNow.deployed ? 'pill-cyan' : 'pill-muted'}">${escapeHtml(personaNow.name)}</span>
                  </div>
                  <div class="muted">${L('Ask in plain English (works offline with our deterministic NLU, or with your connected BYOK AI):', '直接用中文或英文提问（离线确定性引擎立即可用，接入 BYOK AI 可深度综合推演）：')}</div>
                  <div class="prompt-card-list">
                    ${getChatExamples().map(
                      (ex) => `
                      <button type="button" class="prompt-card-btn" data-quick-prompt="${escapeHtml(ex)}">
                        <span>"${escapeHtml(ex)}"</span>
                        <span style="color:var(--cyan); font-weight:800">→</span>
                      </button>
                    `
                    ).join('')}
                  </div>
                </div>`
              }
              ${
                uiState.isSending
                  ? `<div class="msg msg-ai" id="live-stream-msg">
                      <div class="trace-bar"><span class="trace-pill" id="live-status-text">⏳ ${escapeHtml(uiState.sendingStatus || L('Analyzing...', '推演中...'))}</span></div>
                      <div id="live-stream-body">${uiState.liveStreamContent ? renderMarkdown(uiState.liveStreamContent) : `<span class="muted">${L('Querying official N5.3 data & reasoning...', '正在检索 N5.3 官库并推演...')}</span>`}</div>
                    </div>`
                  : ''
              }
            </div>
          </div>

          <div class="composer-fixed">
            <input id="chat-input" class="input" placeholder="${L('Ask: 3 camo markers at 16-20 mim -3 / revealed a Fiday...', '输入问题：前8有3个-3迷彩标 / 翻出 Fiday...')}" value="${escapeHtml(uiState.chatDraft || '')}" ${uiState.isSending ? 'disabled' : ''} />
            ${
              uiState.isSending
                ? `<button id="btn-stop-chat" class="btn btn-danger">${L('Stop', '停止')}</button>`
                : `<button id="btn-send-chat" class="btn btn-primary">${L('Ask', '发送')}</button>`
            }
          </div>
        </div>
        ${desktopSideHtml}
      </div>
    `;

    bindUnitInspect(container, liveBudget);
    container.querySelectorAll('[data-qsub]').forEach((b) =>
      b.addEventListener('click', () => {
        uiState.querySubTab = b.dataset.qsub;
        app.render();
      })
    );
    container.querySelectorAll('[data-quick-prompt]').forEach((b) =>
      b.addEventListener('click', () => sendQuestion(b.dataset.quickPrompt))
    );
    const chatInput = container.querySelector('#chat-input');
    chatInput?.addEventListener('input', () => {
      uiState.chatDraft = chatInput.value;
    });
    chatInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendQuestion(chatInput.value);
      }
    });
    container.querySelector('#btn-send-chat')?.addEventListener('click', () => sendQuestion(chatInput?.value));
    container.querySelector('#btn-stop-chat')?.addEventListener('click', () => {
      if (uiState.activeAbortCtrl) uiState.activeAbortCtrl.abort();
    });
    container.querySelector('#btn-clear-chat')?.addEventListener('click', () => {
      uiState.chatMessages = [];
      app.render();
    });
    const pane = document.getElementById('chat-scroll-pane');
    if (pane) pane.scrollTop = pane.scrollHeight;
    if (uiState.pendingAutoPrompt && !uiState.isSending) {
      const autoQ = uiState.pendingAutoPrompt;
      uiState.pendingAutoPrompt = '';
      sendQuestion(autoQ);
    }
    return;
  }

  // === SUB-VIEW 2: 1-Tap Marker Solver ===
  if (subTab === 'filter') {
    const instantResult = solveMarkerQuery({
      enemyFactionData,
      enemyList: state.enemyList,
      enemyRevealed: state.enemyRevealed,
      observedOrders: state.enemyObservedOrders,
      myList: state.myList,
      zone: q.zone,
      markerType: q.zone === 'airborne' ? 'airborne' : q.markerType,
      silhouette: q.silhouette,
      mimetism: q.mimetism ?? null,
      clusterCount: q.clusterCount,
      proximityMode: q.proximityMode || 'unknown',
      respectBudget: q.respectBudget,
    });

    const advOpen = Boolean(uiState.filterAdvancedOpen);
    const sSummary = q.silhouette != null ? `S${q.silhouette}` : 'Any S';
    const mimSummary =
      q.mimetism === 0 ? 'Mim 0' : q.mimetism === -3 ? 'Mim -3' : q.mimetism === -6 ? 'Mim -6' : 'Any Mim';
    const proxSummary =
      q.clusterCount >= 2
        ? q.proximityMode === 'clustered'
          ? ' · <8"'
          : q.proximityMode === 'dispersed'
            ? ' · >8"'
            : ' · Unmeasured'
        : '';
    const budgetSummary = q.respectBudget ? 'Budget-filtered' : 'Unfiltered';

    container.innerHTML = `
      <div class="solver-workbench-split">
        <div>
          ${subBarHtml}
          <div class="card card-tight">
            <div class="section-label" style="margin-top:0">${L('Deployment Zone', '部署区域')}</div>
            <div class="chip-rail">
              ${getZones().map((z) => `<button class="chip ${q.zone === z.id ? 'active' : ''}" data-q-zone="${z.id}">${escapeHtml(z.label)}</button>`).join('')}
            </div>

            <div class="section-label" style="margin-top:8px">${L('Marker Type', '标记类型')}${q.zone === 'airborne' ? L(' (locked to Airborne)', '（已锁定空降）') : ''}</div>
            <div class="chip-rail" style="${q.zone === 'airborne' ? 'opacity:0.45; pointer-events:none' : ''}">
              ${getMarkerTypes().map((m) => `<button class="chip ${q.markerType === m.id ? 'active' : ''}" data-q-mtype="${m.id}">${escapeHtml(m.label)}</button>`).join('')}
            </div>

            <div class="section-label" style="margin-top:8px">${L('Marker Count (select 2–12 for combo solver)', '标记数量（选 2–12 激活多标组合求解）')}</div>
            <div class="chip-rail">
              ${CLUSTERS.map((c) => `<button class="chip ${q.clusterCount === c.val ? 'active-amber' : ''}" data-q-cluster="${c.val}">${c.label}</button>`).join('')}
            </div>

            <button type="button" id="btn-toggle-filter-adv" class="filter-summary-bar">
              <span>${L('Refine:', '精筛：')} <strong>${escapeHtml(sSummary)}</strong> · ${escapeHtml(mimSummary)}${escapeHtml(proxSummary)} · ${escapeHtml(budgetSummary)}</span>
              <span style="color:var(--cyan); font-weight:800">${advOpen ? L('Hide ▴', '收起 ▴') : L('Tune ▾', '展开 ▾')}</span>
            </button>

            ${
              advOpen
                ? `<div class="filter-drawer">
                    <div class="section-label" style="margin-top:0">
                      <span>${L('Silhouette', '剪影')}</span>
                      <label class="row" style="font-size:12px; color:var(--text-secondary); cursor:pointer; font-weight:600">
                        <input id="chk-budget" type="checkbox" ${q.respectBudget ? 'checked' : ''} />
                        ${L('Filter by remaining PTS/SWC', '按剩余分值 / SWC 过滤')}
                      </label>
                    </div>
                    <div class="chip-group">
                      ${SILHOUETTES.map((s) => `<button class="chip ${q.silhouette === s.val ? 'active-amber' : ''}" data-q-s="${s.val ?? 'null'}">${s.label}</button>`).join('')}
                    </div>

                    ${
                      q.zone !== 'airborne' && q.markerType !== 'perimeter'
                        ? `<div class="section-label">${L('Discover Mimetism MOD (Mines are ALWAYS -3)', 'Discover 拟态修正（地雷恒为 -3）')}</div>
                           <div class="chip-group">
                             ${getMimetisms().map((m) => `<button class="chip ${(q.mimetism ?? null) === m.val ? 'active-amber' : ''}" data-q-mim="${m.val === null ? 'null' : m.val}">${escapeHtml(m.label)}</button>`).join('')}
                           </div>`
                        : ''
                    }

                    ${
                      q.clusterCount >= 2
                        ? `<div class="section-label">${L('8" ZoC Spacing (unmeasured default preserves independent stacks)', '8" 距离关系（默认未测，保留多独立真身扎堆可能）')}</div>
                           <div class="chip-group" style="margin-bottom:2px">
                             ${getProximities().map((p) => `<button class="chip ${(q.proximityMode || 'unknown') === p.val ? 'active' : ''}" data-q-prox="${p.val}">${escapeHtml(p.label)}</button>`).join('')}
                           </div>`
                        : ''
                    }
                  </div>`
                : ''
            }

            <div class="row" style="margin-top:10px">
              <button id="btn-ask-selected-ai" class="btn btn-tinted btn-sm btn-block">
                ${aiReady ? L('Send This Marker Setup to AI Co-Pilot →', '把当前标况发给 AI 深度分析 →') : L('Generate Briefing Card in Tactical Q&A →', '在战术问答页生成简报卡 →')}
              </button>
            </div>
          </div>

          ${renderDeterministicResultHtml(instantResult)}
        </div>
        ${desktopSideHtml}
      </div>
    `;

    bindUnitInspect(container, instantResult.budget || liveBudget);

    container.querySelectorAll('[data-qsub]').forEach((b) =>
      b.addEventListener('click', () => {
        uiState.querySubTab = b.dataset.qsub;
        app.render();
      })
    );
    container.querySelector('#btn-toggle-filter-adv')?.addEventListener('click', () => {
      uiState.filterAdvancedOpen = !uiState.filterAdvancedOpen;
      app.render();
    });
    container.querySelectorAll('[data-q-zone]').forEach((b) =>
      b.addEventListener('click', () => {
        q.zone = b.dataset.qZone;
        if (q.zone === 'airborne') {
          q.silhouette = null;
          q.mimetism = null;
        }
        app.render();
      })
    );
    container.querySelectorAll('[data-q-mtype]').forEach((b) =>
      b.addEventListener('click', () => {
        q.markerType = b.dataset.qMtype;
        if (q.markerType === 'perimeter') {
          q.mimetism = null;
          q.silhouette = 1;
        }
        app.render();
      })
    );
    container.querySelectorAll('[data-q-mim]').forEach((b) =>
      b.addEventListener('click', () => {
        q.mimetism = b.dataset.qMim === 'null' ? null : Number(b.dataset.qMim);
        app.render();
      })
    );
    container.querySelectorAll('[data-q-s]').forEach((b) =>
      b.addEventListener('click', () => {
        q.silhouette = b.dataset.qS === 'null' ? null : Number(b.dataset.qS);
        app.render();
      })
    );
    container.querySelectorAll('[data-q-cluster]').forEach((b) =>
      b.addEventListener('click', () => {
        q.clusterCount = Number(b.dataset.qCluster);
        app.render();
      })
    );
    container.querySelectorAll('[data-q-prox]').forEach((b) =>
      b.addEventListener('click', () => {
        q.proximityMode = b.dataset.qProx;
        app.render();
      })
    );
    container.querySelector('#chk-budget')?.addEventListener('change', (e) => {
      q.respectBudget = e.target.checked;
      app.render();
    });
    container.querySelector('#btn-ask-selected-ai')?.addEventListener('click', () => {
      const zLabel = ZONE_LABELS[q.zone] || q.zone;
      const sLabel = q.silhouette != null ? `S${q.silhouette}` : 'any silhouette';
      const mimLabel = q.mimetism === 0 ? 'Mim 0' : q.mimetism === -3 ? 'Mim -3' : q.mimetism === -6 ? 'Mim -6' : '';
      const proxLabel =
        q.clusterCount >= 2
          ? q.proximityMode === 'clustered'
            ? ' (clustered <8")'
            : q.proximityMode === 'dispersed'
              ? ' (dispersed >8")'
              : ' (8" spacing unmeasured)'
          : '';
      const promptText = `Spotted ${q.clusterCount} ${sLabel} ${mimLabel} ${q.markerType} marker(s) in ${zLabel}${proxLabel}. Give your Top Call combination, alternatives, and mine/decoy breakdown within remaining enemy budget.`;
      if (!aiReady) {
        uiState.querySubTab = 'chat';
        uiState.chatMessages.push({ role: 'user', content: promptText });
        uiState.chatMessages.push({
          role: 'assistant',
          content: formatLocalDeterministicAnswer('solve_marker_or_zone', instantResult),
          mode: 'local_deterministic',
          toolTrace: [{ name: 'solve_marker_or_zone', args: instantResult.query, ok: true }],
        });
        app.render();
        const pane = document.getElementById('chat-scroll-pane');
        if (pane) pane.scrollTop = pane.scrollHeight;
        return;
      }
      sendQuestion(promptText);
    });
    return;
  }

  // === SUB-VIEW 3: Faction Quick Search ===
  const renderSearchResultsHtml = async (rawKw) => {
    const cleanKw = String(rawKw || '').trim();
    if (!cleanKw) {
      return '<div class="card card-tight muted">Tap a quick filter chip above (e.g. Minelayer, Decoy, HD, Mim 0) or type any unit, weapon, or skill to check opponent faction capabilities with zero latency.</div>';
    }
    const searchHits = await searchFactionUnits(enemyFactionData, cleanKw);
    return `<div class="card">
      <div class="card-title">
        <span>Matches: ${searchHits.length} unit${searchHits.length === 1 ? '' : 's'}</span>
        ${searchHits.length === 0 ? '<span class="pill pill-green">Not in Faction</span>' : '<span class="muted" style="font-weight:500">Tap unit for full stats</span>'}
      </div>
      ${
        searchHits.length
          ? searchHits
              .slice(0, 15)
              .map(
                (u) => `
              <div class="unit-item">
                <div class="row-between" style="align-items:flex-start">
                  <div style="min-width:0; flex:1">
                    <div class="unit-name">
                      <button type="button" class="unit-inspect-link" data-q-inspect="${u.unitId}">${escapeHtml(u.unitName)}<span class="unit-inspect-hint"> ▾</span></button>
                    </div>
                    <div class="unit-subname">${escapeHtml(u.type)} · AVA ${u.ava} · S${u.stats?.s ?? '-'}</div>
                  </div>
                  ${u.maxMarkersPerCopy > 1 ? `<span class="pill pill-green">Up to ${u.maxMarkersPerCopy} markers</span>` : ''}
                </div>
                ${
                  u.markerRoles?.length
                    ? `<div class="tag-row">${u.markerRoles.slice(0, 5).map((r) => `<span class="tag tag-amber">${escapeHtml(r)}</span>`).join('')}</div>`
                    : ''
                }
                <div class="loadout-list">
                  ${u.options
                    .slice(0, 5)
                    .map((o) => {
                      const rTags = o.roleTags?.length
                        ? o.roleTags.slice(0, 3).join(' · ')
                        : [o.isLt ? 'Lt' : '', o.isMinelayer ? 'Minelayer' : ''].filter(Boolean).join(' · ');
                      return `
                        <div class="loadout-row">
                          <span class="loadout-price">${o.pts}pt / ${o.swc}</span>
                          <div class="loadout-body">
                            <span class="loadout-opt-title">${escapeHtml(o.optionName)}</span>
                            ${rTags ? ` <span class="loadout-role-tags">(${escapeHtml(rTags)})</span>` : ''}
                            <div class="muted" style="font-size:12px">${escapeHtml((o.weapons || []).slice(0, 3).join(' · '))}</div>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            `
              )
              .join('')
          : `<div class="muted">No units in ${escapeHtml(enemyFactionData.name)} match "${escapeHtml(cleanKw)}" — you can safely rule out this mechanic!</div>`
      }
    </div>`;
  };

  const kw = uiState.factionSearchKw || '';
  const initialResultsHtml = await renderSearchResultsHtml(kw);

  container.innerHTML = `
    <div class="solver-workbench-split">
      <div>
        ${subBarHtml}
        <div class="card card-tight">
          <input id="faction-search-input" class="input" placeholder="${L(`Press / to search ${escapeHtml(enemyFactionData.name)} units, skills, or weapons...`, `按 / 搜索 ${escapeHtml(enemyFactionData.name)} 兵种、技能或武器（中英文皆可）...`)}" value="${escapeHtml(kw)}" />
          <div class="chip-rail" style="margin-top:8px">
            ${SEARCH_SHORTCUTS.map((sc) => `<button type="button" class="chip ${kw.toLowerCase() === sc.toLowerCase() ? 'active' : ''}" data-fsearch="${escapeHtml(sc)}">${escapeHtml(sc)}</button>`).join('')}
          </div>
        </div>
        <div id="faction-search-results">${initialResultsHtml}</div>
      </div>
      ${desktopSideHtml}
    </div>
  `;

  bindUnitInspect(container, liveBudget);

  container.querySelectorAll('[data-qsub]').forEach((b) =>
    b.addEventListener('click', () => {
      uiState.querySubTab = b.dataset.qsub;
      app.render();
    })
  );

  const fInp = container.querySelector('#faction-search-input');
  const fRes = container.querySelector('#faction-search-results');
  const refreshFactionSearch = async (val) => {
    uiState.factionSearchKw = val;
    if (fRes) {
      fRes.innerHTML = await renderSearchResultsHtml(val);
      bindUnitInspect(fRes, liveBudget);
    }
  };
  fInp?.addEventListener('input', () => refreshFactionSearch(fInp.value));
  container.querySelectorAll('[data-fsearch]').forEach((b) =>
    b.addEventListener('click', () => {
      const next = b.dataset.fsearch;
      if (fInp) fInp.value = next;
      refreshFactionSearch(next);
    })
  );
}
