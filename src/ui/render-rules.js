/**
 * Tab 4: High-Readability Offline Infinity N5.3 Rules & ITS Season 18 (Overheat) Reference.
 * Automatically adapts to active locale ('en' or 'zh').
 */

import { escapeHtml } from './markdown.js';
import { compactKey } from '../engine/vector-search.js';
import { L, t } from '../i18n/index.js';

function formatRuleSummaryHtml(summary) {
  const lines = String(summary || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (!lines.length) return '';

  const formatLeadIn = (text) => {
    const colonIdx = text.search(/[:：]/);
    if (colonIdx > 0 && colonIdx <= 34) {
      const head = text.slice(0, colonIdx + 1);
      const rest = text.slice(colonIdx + 1).trim();
      return `<strong>${escapeHtml(head)}</strong> ${escapeHtml(rest)}`;
    }
    return escapeHtml(text);
  };

  const numberedLines = lines.filter((l) => /^\d+[.)、]\s*/.test(l));
  if (numberedLines.length >= 2) {
    return `<ul class="rule-list">${lines
      .map((l) => {
        const m = l.match(/^(\d+)[.)、]\s*(.+)$/);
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
  const dynamicCategories = [
    ...new Set((rules?.entries || []).map((r) => r.category).filter(Boolean)),
  ];
  const rawCat = uiState.rulesCategory || '';
  const cat = rawCat && dynamicCategories.includes(rawCat) ? rawCat : '';
  const hasEnemy = Boolean(state.enemyList?.factionId);

  const buildResultsHtml = (rawSearch) => {
    const raw = String(rawSearch || '').trim();
    const qCompact = compactKey(raw);
    const qTokens = raw
      .split(/[\s,，/]+/)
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
          if (!qCompact && cat && r.category !== cat) return false;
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
          ? `<div class="section-label"><span>${L('Infinity N5.3 Core Reference', 'Infinity N5.3 核心规则速查')}</span><span>${L(`${filteredRules.length} entries`, `${filteredRules.length} 条`)}</span></div>` +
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
            <div class="section-label"><span>${escapeHtml(its18?.season || 'ITS Season 18: Overheat')}</span><span>${L(`${filteredMissions.length} missions`, `${filteredMissions.length} 个任务`)}</span></div>
            ${
              !qCompact && its18?.highlights
                ? `<div class="card card-tight"><div class="card-title"><span>${L('Season 18 Highlights & Hotfix', 'ITS18 赛季新机制与热修速览')}</span><span class="pill pill-amber">Overheat</span></div>${formatRuleSummaryHtml(its18.highlights)}</div>`
                : ''
            }
            <div class="desktop-grid-2">
            ${filteredMissions
              .map(
                (m) => `
              <div class="card">
                <div class="card-title">
                  <span>${escapeHtml(m.name)}${m.isNew ? ` <span class="pill pill-amber" style="margin-left:4px">${L('NEW', '新任务')}</span>` : ''}</span>
                  <span class="pill pill-muted">DZ ${escapeHtml(m.dz)} · ${m.classifieds} ${L('Class.', '机密卡')}</span>
                </div>
                <div class="text-body">${escapeHtml(m.summary)}</div>
                <div class="tag-row">
                  ${(m.keyRoles || []).map((kr) => `<span class="tag tag-cyan">${escapeHtml(kr)}</span>`).join('')}
                  ${
                    state.missionName === m.name
                      ? `<span class="tag tag-green">${L('Active Mission', '当前对局任务')}</span>`
                      : `<button class="btn btn-xs btn-tinted" data-set-mission="${escapeHtml(m.name)}" style="margin-left:auto">${L('Set Active', '设为当前任务')}</button>`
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
              <div style="font-weight:700; color:var(--text-strong); margin-bottom:6px">${L(`No local matches for "${escapeHtml(raw)}"`, `本地规则库未找到“${escapeHtml(raw)}”`)}</div>
              <div class="muted" style="margin-bottom:12px">${L('Try another keyword, or ask the live Wiki / AI co-pilot in Solver.', '可换个关键词，或在「排雷」页直接向在线 Wiki / AI 提问。')}</div>
              ${
                hasEnemy
                  ? `<button type="button" class="btn btn-sm btn-tinted" id="btn-ask-rule-ai">${L('Ask Solver / Wiki Live →', '去排雷页查 Wiki / 问 AI →')}</button>`
                  : ''
              }
            </div>`
          : ''
      }
    `;
  };

  container.innerHTML = `
    <div class="seg-bar">
      <button type="button" class="seg-btn ${section === 'rules' ? 'active' : ''}" data-rsec="rules">${L('N5.3 Rules', 'N5.3 规则速查')} (${rules?.entries?.length || 0})</button>
      <button type="button" class="seg-btn ${section === 'missions' ? 'active' : ''}" data-rsec="missions">${L('ITS18 Missions', 'ITS18 任务库')} (${its18?.missions?.length || 0})</button>
    </div>

    <div class="card card-tight">
      <input id="rules-search" class="input" placeholder="${escapeHtml(t('rules.searchPlaceholder'))}" value="${escapeHtml(uiState.rulesSearch || '')}" />
      ${
        section === 'rules'
          ? `<div class="chip-rail" style="margin-top:8px">
              <button type="button" class="chip ${cat === '' ? 'active' : ''}" data-rcat="">${escapeHtml(t('rules.allCategory'))}</button>
              ${dynamicCategories
                .map(
                  (c) => `<button type="button" class="chip ${cat === c ? 'active' : ''}" data-rcat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
                )
                .join('')}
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
        app.toast(L(`Active ITS18 mission set: ${b.dataset.setMission}`, `已设定当前 ITS18 任务：${b.dataset.setMission}`));
        app.render();
      })
    );
    root.querySelector('#btn-ask-rule-ai')?.addEventListener('click', () => {
      uiState.querySubTab = 'chat';
      uiState.pendingAutoPrompt = L(
        `Explain the Infinity N5.3 rule for: ${uiState.rulesSearch}`,
        `请解释 Infinity N5.3 规则：${uiState.rulesSearch}`
      );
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
