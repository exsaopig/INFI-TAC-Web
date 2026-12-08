/**
 * Tab 4: High-Readability Offline Infinity N5.3 Rules & ITS Season 18 (Overheat) Reference.
 */

import { escapeHtml } from './markdown.js';
import { compactKey } from '../engine/vector-search.js';

const RULE_CATEGORIES = [
  'All',
  'N5.3 Updates',
  'Deployment Geometry',
  'Courtesy & Private Info',
  'Command & Lt',
  'Stealth & Markers',
  'Deployment Skills',
  'Extra Possibilities',
  'Counters',
  'Combat Mods',
];

function formatRuleSummaryHtml(summary) {
  const lines = String(summary || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (!lines.length) return '';

  const formatLeadIn = (text) => {
    const colonIdx = text.search(/:/);
    if (colonIdx > 0 && colonIdx <= 34) {
      const head = text.slice(0, colonIdx + 1);
      const rest = text.slice(colonIdx + 1).trim();
      return `<strong>${escapeHtml(head)}</strong> ${escapeHtml(rest)}`;
    }
    return escapeHtml(text);
  };

  const numberedLines = lines.filter((l) => /^\d+[.)]\s*/.test(l));
  if (numberedLines.length >= 2) {
    return `<ul class="rule-list">${lines
      .map((l) => {
        const m = l.match(/^(\d+)[.)]\s*(.+)$/);
        if (m) {
          return `<li class="rule-item"><span class="rule-num">${escapeHtml(m[1])}</span><div class="rule-item-text">${formatLeadIn(m[2])}</div></li>`;
        }
        return `<li class="rule-item"><div class="rule-item-text">${formatLeadIn(l)}</div></li>`;
      })
      .join('')}</ul>`;
  }

  return `<div class="text-body" style="white-space:pre-line">${lines.map(formatLeadIn).join('<br>')}</div>`;
}

export function renderRulesTab(container, app) {
  const { rules, its18, uiState, state } = app;
  const section = uiState.rulesSection || 'rules';
  const cat = uiState.rulesCategory || 'All';
  const hasEnemy = Boolean(state.enemyList?.factionId);

  const buildResultsHtml = (rawSearch) => {
    const raw = String(rawSearch || '').trim();
    const qCompact = compactKey(raw);
    const qTokens = raw
      .split(/[\s,/]+/)
      .map(compactKey)
      .filter(Boolean);

    const matchKw = (text) => {
      if (!qCompact) return true;
      const hay = compactKey(text);
      if (hay.includes(qCompact)) return true;
      return qTokens.length > 1 && qTokens.every((tok) => hay.includes(tok));
    };

    const showRules = Boolean(qCompact) || section === 'rules';
    const showMissions = Boolean(qCompact) || section === 'missions';

    const filteredRules = !showRules
      ? []
      : (rules?.entries || []).filter((r) => {
          if (!qCompact && cat !== 'All' && r.category !== cat) return false;
          return matchKw(`${r.title} ${(r.tags || []).join(' ')} ${r.summary}`);
        });

    const filteredMissions = !showMissions
      ? []
      : (its18?.missions || []).filter((m) =>
          matchKw(`${m.name} ${(m.keyRoles || []).join(' ')} ${m.summary}`)
        );

    return `
      ${
        filteredRules.length
          ? `<div class="section-label"><span>Infinity N5.3 Core Reference</span><span>${filteredRules.length} entries</span></div>` +
            `<div class="desktop-grid-2">` +
            filteredRules
              .map(
                (r) => `
            <div class="card">
              <div class="card-title">
                <span>${escapeHtml(r.title)}</span>
                <span class="pill pill-cyan">${escapeHtml(r.category || 'N5.3')}</span>
              </div>
              ${formatRuleSummaryHtml(r.summary)}
            </div>
          `
              )
              .join('') +
            `</div>`
          : ''
      }

      ${
        filteredMissions.length
          ? `
            <div class="section-label"><span>${escapeHtml(its18?.season || 'ITS Season 18: Overheat')}</span><span>${filteredMissions.length} missions</span></div>
            ${
              !qCompact && its18?.highlights
                ? `<div class="card card-tight"><div class="card-title"><span>Season 18 Highlights &amp; Hotfix</span><span class="pill pill-amber">Overheat</span></div>${formatRuleSummaryHtml(its18.highlights)}</div>`
                : ''
            }
            <div class="desktop-grid-2">
            ${filteredMissions
              .map(
                (m) => `
              <div class="card">
                <div class="card-title">
                  <span>${escapeHtml(m.name)}${m.isNew ? ' <span class="pill pill-amber" style="margin-left:4px">NEW</span>' : ''}</span>
                  <span class="pill pill-muted">DZ ${escapeHtml(m.dz)} · ${m.classifieds} Class.</span>
                </div>
                <div class="text-body">${escapeHtml(m.summary)}</div>
                <div class="tag-row">
                  ${(m.keyRoles || []).map((kr) => `<span class="tag tag-cyan">${escapeHtml(kr)}</span>`).join('')}
                  ${
                    state.missionName === m.name
                      ? '<span class="tag tag-green">Active Mission</span>'
                      : `<button class="btn btn-xs btn-tinted" data-set-mission="${escapeHtml(m.name)}" style="margin-left:auto">Set Active</button>`
                  }
                </div>
              </div>
            `
              )
              .join('')}
            </div>
          `
          : ''
      }

      ${
        !filteredRules.length && !filteredMissions.length
          ? `<div class="card" style="text-align:center; padding:24px 16px">
              <div style="font-weight:700; color:var(--text-strong); margin-bottom:6px">No local matches for "${escapeHtml(raw)}"</div>
              <div class="muted" style="margin-bottom:12px">Try another keyword, or ask the live Wiki / AI co-pilot in Solver.</div>
              ${
                hasEnemy
                  ? `<button type="button" class="btn btn-sm btn-tinted" id="btn-ask-rule-ai">Ask Solver / Wiki Live →</button>`
                  : ''
              }
            </div>`
          : ''
      }
    `;
  };

  container.innerHTML = `
    <div class="seg-bar">
      <button type="button" class="seg-btn ${section === 'rules' ? 'active' : ''}" data-rsec="rules">N5.3 Rules (${rules?.entries?.length || 0})</button>
      <button type="button" class="seg-btn ${section === 'missions' ? 'active' : ''}" data-rsec="missions">ITS18 Missions (${its18?.missions?.length || 0})</button>
    </div>

    <div class="card card-tight">
      <input id="rules-search" class="input" placeholder="Press / to search: Discover, Minelayer, HoloMask, Double Bind..." value="${escapeHtml(uiState.rulesSearch || '')}" />
      ${
        section === 'rules'
          ? `<div class="chip-rail" style="margin-top:8px">
              ${RULE_CATEGORIES.map(
                (c) => `<button type="button" class="chip ${cat === c ? 'active' : ''}" data-rcat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
              ).join('')}
            </div>`
          : ''
      }
    </div>

    <div id="rules-results-pane">${buildResultsHtml(uiState.rulesSearch || '')}</div>
  `;

  const bindMissionButtons = (root) => {
    root.querySelectorAll('[data-set-mission]').forEach((b) =>
      b.addEventListener('click', () => {
        state.missionName = b.dataset.setMission;
        app.saveState();
        app.updateTopbar();
        app.toast(`Active ITS18 mission set: ${b.dataset.setMission}`);
        app.render();
      })
    );
    root.querySelector('#btn-ask-rule-ai')?.addEventListener('click', () => {
      uiState.querySubTab = 'chat';
      uiState.pendingAutoPrompt = `Explain the Infinity N5.3 rule for: ${uiState.rulesSearch}`;
      app.switchTab('query');
    });
  };

  bindMissionButtons(container);

  container.querySelectorAll('[data-rsec]').forEach((b) =>
    b.addEventListener('click', () => {
      uiState.rulesSection = b.dataset.rsec;
      app.render();
    })
  );

  const inp = container.querySelector('#rules-search');
  const resultsPane = container.querySelector('#rules-results-pane');
  if (inp && resultsPane) {
    inp.addEventListener('input', () => {
      uiState.rulesSearch = inp.value;
      resultsPane.innerHTML = buildResultsHtml(inp.value);
      bindMissionButtons(resultsPane);
    });
  }

  container.querySelectorAll('[data-rcat]').forEach((b) =>
    b.addEventListener('click', () => {
      uiState.rulesCategory = b.dataset.rcat;
      app.render();
    })
  );
}
