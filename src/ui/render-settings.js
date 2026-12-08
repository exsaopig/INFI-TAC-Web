/**
 * Tab 5: Multi-API BYOK Provider Studio, Theme, Match Backup, Offline Database Info,
 * Credits (Valentine / 1531349142@qq.com), and Corvus Belli IP Disclaimer.
 */

import { escapeHtml } from './markdown.js';
import { copyTextWithFeedback } from './onboarding.js';
import {
  APP_NAME,
  APP_VERSION,
  APP_AUTHOR,
  APP_CONTACT_EMAIL,
  GITHUB_REPO_URL,
  GITHUB_ISSUES_URL,
} from '../version.js';
import {
  PROVIDER_PRESETS,
  REASONING_TIERS,
  switchProviderProfile,
  getActiveProviderConfig,
  isAiConfigured,
  testProviderConnection,
  fetchAvailableModels,
} from '../ai/provider-client.js';

export function renderSettingsTab(container, app) {
  const { settings, meta, uiState } = app;
  const cfg = getActiveProviderConfig(settings);
  const preset = cfg.preset;
  const curEffort = cfg.reasoningEffort === 'high' ? 'high' : 'low';
  const curTheme = app.theme === 'light' ? 'light' : 'dark';
  const connected = isAiConfigured(settings);
  const modelOptions = [
    ...new Set([
      ...(preset.suggestedModels || []),
      ...(uiState.fetchedModels || []),
      cfg.fastModel,
      cfg.deepModel,
    ].filter(Boolean)),
  ];

  const savedProvidersList = PROVIDER_PRESETS.filter((p) => {
    const prof = settings.profiles?.[p.id];
    return p.requiresApiKey ? Boolean(prof?.apiKey?.trim()) : p.id === cfg.provider;
  });

  container.innerHTML = `
    <div class="desktop-grid-2">
      <div class="card">
        <div class="card-title">
          <span>Multi-API BYOK Provider (Browser-Direct)</span>
          <span class="pill ${connected ? 'pill-green' : 'pill-muted'}">${connected ? `${escapeHtml(preset.shortName)} Ready` : 'Offline Core'}</span>
        </div>
        <div class="muted" style="margin-bottom:10px">
          Your API key stays strictly inside your browser (${cfg.storageMode === 'session' ? 'sessionStorage' : 'localStorage'}) and calls your chosen provider directly — zero backend relay.
        </div>

        <div class="section-label" style="margin-top:2px">Active Provider</div>
        <select id="sel-provider" class="select">
          ${PROVIDER_PRESETS.map(
            (p) =>
              `<option value="${p.id}" ${cfg.provider === p.id ? 'selected' : ''}>${escapeHtml(p.name)}${p.badge ? ` · ${p.badge}` : ''}</option>`
          ).join('')}
        </select>
        <div class="muted" style="margin-top:6px; margin-bottom:10px">${escapeHtml(preset.docsNote)}</div>

        ${
          preset.keyPortalUrl
            ? `<div class="row" style="margin-bottom:10px">
                <button id="btn-open-portal" type="button" class="btn-link-cta" style="flex:1">
                  Open ${escapeHtml(preset.shortName)} API Key Console ↗
                </button>
                <button id="btn-copy-portal" type="button" class="btn btn-sm">Copy URL</button>
              </div>`
            : ''
        }

        <div class="section-label" style="margin-top:4px">${preset.requiresApiKey ? `${escapeHtml(preset.shortName)} API Key` : 'API Key (Optional for Local)'}</div>
        <div class="row">
          <input id="inp-api-key" type="${uiState.showKey ? 'text' : 'password'}" class="input" placeholder="${escapeHtml(preset.keyPlaceholder)}" value="${escapeHtml(cfg.apiKey)}" autocomplete="off" />
          <button id="btn-toggle-key" type="button" class="btn btn-sm">${uiState.showKey ? 'Hide' : 'Show'}</button>
        </div>

        <div class="grid-2" style="margin-top:4px">
          <div>
            <div class="section-label">Fast Model (Quick / Align)</div>
            <input id="inp-fast-model" list="provider-model-datalist" class="input" placeholder="e.g. gemini-2.5-flash" value="${escapeHtml(cfg.fastModel)}" />
          </div>
          <div>
            <div class="section-label">Deep Model (✦ Complex)</div>
            <input id="inp-deep-model" list="provider-model-datalist" class="input" placeholder="e.g. gemini-2.5-pro" value="${escapeHtml(cfg.deepModel)}" />
          </div>
        </div>
        <datalist id="provider-model-datalist">
          ${modelOptions.map((m) => `<option value="${escapeHtml(m)}"></option>`).join('')}
        </datalist>

        <div class="section-label">Default Reasoning Mode (click top-right pill to toggle anytime)</div>
        <select id="sel-effort" class="select">
          ${REASONING_TIERS.map(
            (ef) => `<option value="${ef.id}" ${curEffort === ef.id ? 'selected' : ''}>${escapeHtml(ef.label)}</option>`
          ).join('')}
        </select>

        <details style="margin-top:10px" ${cfg.provider === 'custom' || cfg.provider === 'ollama' ? 'open' : ''}>
          <summary>Advanced Endpoint, Models &amp; Security Options</summary>
          <div style="margin-top:8px">
            <div class="section-label" style="margin-top:0">Base URL</div>
            <div class="row">
              <input id="inp-base-url" class="input" placeholder="https://api.openai.com/v1" value="${escapeHtml(cfg.baseUrl)}" />
              <button id="btn-fetch-models" type="button" class="btn btn-sm" title="Query GET /models from this provider">Fetch Models</button>
            </div>
            <label class="row" style="margin-top:10px; font-size:13px; color:var(--text-secondary); cursor:pointer">
              <input id="chk-vision" type="checkbox" ${cfg.supportsVision ? 'checked' : ''} />
              <span>Model supports Vision (enable screenshot &amp; scanned-PDF import)</span>
            </label>
            <label class="row" style="margin-top:8px; font-size:13px; color:var(--text-secondary); cursor:pointer">
              <input id="chk-session-only" type="checkbox" ${cfg.storageMode === 'session' ? 'checked' : ''} />
              <span>Session-only key storage (auto-wipe API keys when browser tab closes)</span>
            </label>
          </div>
        </details>

        <label class="row" style="margin-top:12px; font-size:13px; color:var(--text-secondary); cursor:pointer; align-items:flex-start">
          <input id="chk-red-team" type="checkbox" style="margin-top:3px" ${cfg.redTeamAudit !== false ? 'checked' : ''} />
          <span>Built-in Red-Team Adversarial Auditor (recommended — verifies every AI reply against exact per-option N5.3 database ground truth)</span>
        </label>

        <div class="row" style="margin-top:12px">
          <button id="btn-save-settings" type="button" class="btn btn-primary" style="flex:1">Save Configuration</button>
          <button id="btn-test-api" type="button" class="btn">Test Connection</button>
        </div>

        ${
          savedProvidersList.length > 1
            ? `<div class="tag-row" style="margin-top:10px">
                <span class="muted" style="font-size:11.5px">Saved profiles:</span>
                ${savedProvidersList
                  .map(
                    (p) =>
                      `<button type="button" class="tag ${p.id === cfg.provider ? 'tag-cyan' : ''}" data-quick-provider="${p.id}" style="cursor:pointer; border:none">${escapeHtml(p.shortName)}</button>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>

      <div>
        <div class="card">
          <div class="card-title">
            <span>Display Theme &amp; Readability</span>
            <span class="pill pill-cyan">${curTheme === 'light' ? 'Daylight' : 'Dark Tactical'}</span>
          </div>
          <div class="muted" style="margin-bottom:10px">
            Playing in a brightly lit hobby store or tournament hall? Switch to Daylight High-Contrast to cut screen glare.
          </div>
          <div class="seg-bar" style="margin-bottom:0">
            <button type="button" class="seg-btn ${curTheme === 'dark' ? 'active' : ''}" data-set-theme="dark">Dark Tactical</button>
            <button type="button" class="seg-btn ${curTheme === 'light' ? 'active' : ''}" data-set-theme="light">Daylight High-Contrast</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title">
            <span>Offline N5.3 Tactical Database</span>
            <span class="pill pill-green">Offline Ready</span>
          </div>
          <div class="text-body">
            • Edition: <strong style="color:var(--text-strong)">${escapeHtml(meta?.edition || 'Infinity N5.3 + ITS Season 18')}</strong><br>
            • Synced Date: <strong style="color:var(--text-strong)">${escapeHtml(meta?.dataDate || '2026-12-08')}</strong> (all 20 ITS18 missions included)<br>
            • Factions / Sectorials: <strong style="color:var(--text-strong)">${meta?.factions?.length || 46}</strong> (lazy-loaded &amp; PWA-cached for zero-signal tournament halls)<br>
            • Install PWA: iOS Safari → Share → Add to Home Screen · Chrome/Edge → Install App
          </div>
        </div>

        <div class="card">
          <div class="card-title"><span>Guides &amp; Match Data</span></div>
          <div class="row" style="margin-bottom:8px">
            <button id="btn-open-api-guide" type="button" class="btn" style="flex:1">AI Connect Guide</button>
            <button id="btn-open-usage-guide" type="button" class="btn" style="flex:1">1-Min Guide &amp; FAQ</button>
          </div>
          <div class="row" style="margin-bottom:8px">
            <button id="btn-export-match" type="button" class="btn btn-sm" style="flex:1">Export Match JSON</button>
            <button id="btn-reset-match" type="button" class="btn btn-sm btn-danger" style="flex:1">Reset Current Match</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title">
            <span>About &amp; Legal Disclaimer</span>
            <span class="pill pill-muted">v${escapeHtml(APP_VERSION)}</span>
          </div>
          <div class="text-body">
            • App: <strong style="color:var(--text-strong)">${escapeHtml(APP_NAME)} · Infinity N5.3 Courtesy List &amp; Marker Solver</strong><br>
            • License: <strong style="color:var(--text-strong)">MIT Open Source</strong><br>
            • Author: <strong style="color:var(--text-strong)">${escapeHtml(APP_AUTHOR)}</strong><br>
            • Contact: <strong id="btn-copy-email" style="color:var(--cyan); cursor:pointer; text-decoration:underline dotted" title="Click to copy email">${escapeHtml(APP_CONTACT_EMAIL)}</strong> <span class="muted">(click to copy)</span>
          </div>
          <div class="row" style="margin-top:10px">
            <button id="btn-report-issue" type="button" class="btn btn-sm" style="flex:1">Report Rules / Profile Bug ↗</button>
            <button id="btn-open-github" type="button" class="btn btn-sm">GitHub ↗</button>
          </div>
          <div class="muted" style="margin-top:10px; font-size:11.5px; line-height:1.55">
            Unofficial non-commercial community tool. Infinity, Infinity N5, ITS, and all faction/unit profiles are trademarks and copyrights of <strong>Corvus Belli S.L.</strong> Not affiliated with or endorsed by Corvus Belli.
          </div>
        </div>
      </div>
    </div>
  `;

  const saveFromInputs = () => {
    const pid = cfg.provider;
    const prof = settings.profiles[pid] || {};
    prof.apiKey = (container.querySelector('#inp-api-key')?.value ?? '').trim();
    prof.fastModel = (container.querySelector('#inp-fast-model')?.value ?? '').trim() || preset.fastModel;
    prof.deepModel = (container.querySelector('#inp-deep-model')?.value ?? '').trim() || prof.fastModel;
    prof.baseUrl = (container.querySelector('#inp-base-url')?.value ?? '').trim() || preset.baseUrl;
    prof.supportsVision = Boolean(container.querySelector('#chk-vision')?.checked);
    settings.profiles[pid] = prof;
    settings.apiKey = prof.apiKey;
    settings.baseUrl = prof.baseUrl;
    settings.fastModel = prof.fastModel;
    settings.deepModel = prof.deepModel;
    settings.supportsVision = prof.supportsVision;
    settings.reasoningEffort = container.querySelector('#sel-effort')?.value === 'high' ? 'high' : 'low';
    settings.redTeamAudit = container.querySelector('#chk-red-team')?.checked !== false;
    settings.storageMode = container.querySelector('#chk-session-only')?.checked ? 'session' : 'local';
    app.saveSettings();
    app.updateTopbar();
  };

  container.querySelector('#sel-provider')?.addEventListener('change', (e) => {
    saveFromInputs();
    app.settings = switchProviderProfile(app.settings, e.target.value);
    uiState.fetchedModels = [];
    app.saveSettings();
    app.updateTopbar();
    app.render();
  });

  container.querySelectorAll('[data-quick-provider]').forEach((b) => {
    b.addEventListener('click', () => {
      saveFromInputs();
      app.settings = switchProviderProfile(app.settings, b.dataset.quickProvider);
      uiState.fetchedModels = [];
      app.saveSettings();
      app.updateTopbar();
      app.render();
    });
  });

  container.querySelector('#btn-open-portal')?.addEventListener('click', () => {
    app.openExternalUrl(preset.keyPortalUrl);
  });
  container.querySelector('#btn-copy-portal')?.addEventListener('click', () => {
    copyTextWithFeedback(preset.keyPortalUrl, app, `Copied ${preset.shortName} URL`);
  });

  container.querySelector('#btn-toggle-key')?.addEventListener('click', () => {
    saveFromInputs();
    uiState.showKey = !uiState.showKey;
    app.render();
  });

  container.querySelector('#btn-fetch-models')?.addEventListener('click', async (ev) => {
    saveFromInputs();
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Loading...';
    try {
      const models = await fetchAvailableModels(app.settings);
      uiState.fetchedModels = models;
      app.toast(`Loaded ${models.length} models into autocomplete list.`);
      app.render();
    } catch (err) {
      app.toast(`Model list fetch failed: ${err.message}`);
      btn.disabled = false;
      btn.textContent = 'Fetch Models';
    }
  });

  container.querySelector('#btn-save-settings')?.addEventListener('click', () => {
    saveFromInputs();
    app.toast(`${preset.shortName} settings saved locally.`);
    app.render();
  });

  container.querySelector('#btn-test-api')?.addEventListener('click', async (ev) => {
    saveFromInputs();
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Testing...';
    try {
      const res = await testProviderConnection(app.settings);
      app.toast(`Connected to ${res.provider} (${res.modelTested}) — reply: ${res.reply}`);
    } catch (err) {
      app.toast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Test Connection';
    }
  });

  container.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.setTheme;
      app.applyTheme(next);
      app.toast(next === 'light' ? 'Switched to Daylight High-Contrast' : 'Switched to Dark Tactical');
      app.render();
    });
  });

  container.querySelector('#btn-open-api-guide')?.addEventListener('click', () => app.openGuide('api'));
  container.querySelector('#btn-open-usage-guide')?.addEventListener('click', () => app.openGuide('usage'));

  container.querySelector('#btn-export-match')?.addEventListener('click', () => {
    const payload = JSON.stringify(app.state, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `infi-tac-match-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    app.toast('Exported current match snapshot JSON.');
  });

  container.querySelector('#btn-reset-match')?.addEventListener('click', () => {
    app.resetMatch();
    app.toast('Match lists, reveals, and chat history cleared (AI settings preserved).');
    app.render();
  });

  container.querySelector('#btn-report-issue')?.addEventListener('click', () => {
    const title = encodeURIComponent(`[N5.3 Rules/Profile] v${APP_VERSION} `);
    const body = encodeURIComponent(
      `App Version: ${APP_VERSION}\nEnemy Faction: ${app.state.enemyList?.factionName || 'N/A'}\n\nDescribe the issue or N5.3 rule detail:\n`
    );
    app.openExternalUrl(`${GITHUB_ISSUES_URL}?title=${title}&body=${body}`);
  });

  container.querySelector('#btn-open-github')?.addEventListener('click', () => {
    app.openExternalUrl(GITHUB_REPO_URL);
  });

  container.querySelector('#btn-copy-email')?.addEventListener('click', () => {
    copyTextWithFeedback(APP_CONTACT_EMAIL, app, `Copied email: ${APP_CONTACT_EMAIL}`);
  });
}
