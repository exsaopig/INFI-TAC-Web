/**
 * Non-blocking Multi-API BYOK Quick-Connect Modal & 1-Minute Tabletop / Sportsmanship Guide.
 */

import { escapeHtml } from './markdown.js';
import {
  PROVIDER_PRESETS,
  getProviderPreset,
  switchProviderProfile,
  getActiveProviderConfig,
  testProviderConnection,
} from '../ai/provider-client.js';

export function openExternalLink(url, app = null) {
  const clean = String(url || '').trim();
  if (!/^https?:\/\//i.test(clean)) return;
  const win = window.open(clean, '_blank', 'noopener,noreferrer');
  if (!win && app?.toast) {
    app.toast(`Open in browser: ${clean}`);
  }
}

export async function copyTextWithFeedback(text, app, okMsg = 'Copied to clipboard') {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      app?.toast?.(okMsg);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    app?.toast?.(okMsg);
    return true;
  } catch {
    app?.toast?.(`Copy manually: ${text}`);
    return false;
  }
}

export function openOnboardingModal(app, { initialTab = 'api' } = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return;

  let activeSub = initialTab === 'usage' ? 'usage' : 'api';
  let statusMsg = '';
  let statusKind = '';
  let showKey = false;
  let draftSettings = app.settings;

  const close = () => {
    root.classList.add('hidden');
    root.innerHTML = '';
    document.removeEventListener('keydown', onEsc);
  };
  const onEsc = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onEsc);

  const paint = () => {
    const cfg = getActiveProviderConfig(draftSettings);
    const preset = cfg.preset;

    root.innerHTML = `
      <div class="modal-sheet">
        <div class="modal-head">
          <div style="min-width:0">
            <div class="modal-title">${activeSub === 'api' ? 'Connect Optional BYOK AI' : '1-Minute Tabletop Guide & Etiquette'}</div>
            <div class="modal-sub">
              ${
                activeSub === 'api'
                  ? '100% client-side — your API key never leaves your browser'
                  : 'Zero-hallucination N5.3 math first · AI co-pilot optional'
              }
            </div>
          </div>
          <button type="button" class="modal-close" id="btn-modal-close" aria-label="Close">✕</button>
        </div>

        <div class="modal-body">
          <div class="seg-bar" style="margin-bottom:12px">
            <button type="button" class="seg-btn ${activeSub === 'api' ? 'active' : ''}" data-msub="api">Connect BYOK AI</button>
            <button type="button" class="seg-btn ${activeSub === 'usage' ? 'active' : ''}" data-msub="usage">1-Min Guide &amp; FAQ</button>
          </div>

          ${
            activeSub === 'api'
              ? `
                <div class="alert alert-info" style="margin-bottom:10px">
                  <strong>Offline Core is already 100% free &amp; active.</strong> Connect a BYOK key only if you want natural-language Q&amp;A, photo/scanned-PDF roster import, and Red-Team auditing.
                </div>

                <div class="section-label" style="margin-top:4px">Choose Provider</div>
                <select id="modal-provider-sel" class="select">
                  ${PROVIDER_PRESETS.map(
                    (p) =>
                      `<option value="${p.id}" ${cfg.provider === p.id ? 'selected' : ''}>${escapeHtml(p.name)}${p.badge ? ` · ${p.badge}` : ''}</option>`
                  ).join('')}
                </select>
                <div class="muted" style="margin-top:6px; margin-bottom:10px">${escapeHtml(preset.docsNote)}</div>

                ${
                  preset.keyPortalUrl
                    ? `<div class="row" style="margin-bottom:10px">
                        <button type="button" id="btn-modal-portal" class="btn-link-cta" style="flex:1">Get ${escapeHtml(preset.shortName)} API Key ↗</button>
                        <button type="button" id="btn-modal-copy-portal" class="btn btn-sm">Copy URL</button>
                      </div>`
                    : ''
                }

                <div class="section-label" style="margin-top:4px">${preset.requiresApiKey ? `${escapeHtml(preset.shortName)} API Key` : 'API Key (Optional for Local)'}</div>
                <div class="row">
                  <input id="modal-api-key" type="${showKey ? 'text' : 'password'}" class="input" placeholder="${escapeHtml(preset.keyPlaceholder)}" value="${escapeHtml(cfg.apiKey)}" autocomplete="off" />
                  <button type="button" id="btn-modal-toggle-key" class="btn btn-sm">${showKey ? 'Hide' : 'Show'}</button>
                </div>

                ${
                  cfg.provider === 'custom' || cfg.provider === 'ollama'
                    ? `<div class="section-label">Base URL</div>
                       <input id="modal-base-url" class="input" placeholder="https://api.example.com/v1" value="${escapeHtml(cfg.baseUrl)}" />
                       <div class="section-label">Model ID</div>
                       <input id="modal-fast-model" class="input" placeholder="model-name" value="${escapeHtml(cfg.fastModel)}" />`
                    : `<div class="muted" style="margin-top:6px">
                         Default models: <code>${escapeHtml(cfg.fastModel)}</code> (Fast) / <code>${escapeHtml(cfg.deepModel)}</code> (Deep). Customize anytime in Settings.
                       </div>`
                }

                <label class="row" style="margin-top:10px; font-size:12.5px; color:var(--text-secondary); cursor:pointer">
                  <input id="modal-session-only" type="checkbox" ${draftSettings.storageMode === 'session' ? 'checked' : ''} />
                  <span>Session-only key (clears automatically when tab closes — great for shared PCs)</span>
                </label>

                <div class="row" style="margin-top:12px">
                  <button type="button" id="btn-modal-save-test" class="btn btn-primary" style="flex:1">Save &amp; Test Connection</button>
                  <button type="button" id="btn-modal-skip" class="btn">Stay Offline</button>
                </div>

                ${
                  statusMsg
                    ? `<div class="alert ${statusKind === 'ok' ? 'alert-info' : 'alert-high'}" style="margin-top:10px; margin-bottom:0">${escapeHtml(statusMsg)}</div>`
                    : ''
                }

                <div class="muted" style="margin-top:10px; font-size:11.5px">
                  🔒 Privacy: Zero backend relay. Your browser connects directly to <code>${escapeHtml(cfg.baseUrl || 'your endpoint')}</code>. We recommend setting a small monthly cap (e.g. \$5) on paid provider dashboards.
                </div>
              `
              : `
                <div class="guide-step">
                  <span class="step-badge">1</span>
                  <div class="guide-step-body">
                    <strong>Drop an Infinity Army Courtesy PDF, Army Code, or Text</strong>
                    Official English Courtesy PDFs parse locally in &lt;100ms with zero API cost. Or click a 1-tap Demo List to test immediately!
                  </div>
                </div>
                <div class="guide-step">
                  <span class="step-badge">2</span>
                  <div class="guide-step-body">
                    <strong>Inspect Intel: Remaining PTS/SWC, Lt Shell Game &amp; Threat Radar</strong>
                    See weapon-locked Lieutenants, eliminated non-Lts, Chain of Command / HoloMask alerts, and tap any hidden threat to inspect exact profiles or log reveals mid-game.
                  </div>
                </div>
                <div class="guide-step">
                  <span class="step-badge">3</span>
                  <div class="guide-step-body">
                    <strong>Solve Camo Markers &amp; Mines in 1 Tap</strong>
                    Pick deployment zone (FD +4", FD +8", Midfield), Silhouette, Discover Mimetism (0 / -3 / -6), and marker count to break down Minelayer/Decoy vs stacked Camo bodies.
                  </div>
                </div>

                <div class="alert alert-info" style="margin-top:12px">
                  <strong>Tournament Etiquette &amp; Fair Play:</strong><br>
                  INFI-TAC calculates strictly from official public Infinity N5.3 profiles and your opponent's legal Courtesy List — the exact same open facts available in Infinity Army or Human Sphere. Ideal for tournament prep, TTS, and learning hidden-info factions. For timed ITS tournament rounds, always check with your opponent and TO before using live table assistants.
                </div>

                <div class="row" style="margin-top:12px">
                  <button type="button" id="btn-modal-done" class="btn btn-primary" style="flex:1">Start Using INFI-TAC</button>
                  <button type="button" id="btn-modal-go-api" class="btn">Connect AI Key</button>
                </div>
              `
          }
        </div>
      </div>
    `;

    root.classList.remove('hidden');

    root.querySelector('#btn-modal-close')?.addEventListener('click', close);
    root.onclick = (e) => {
      if (e.target === root) close();
    };

    root.querySelectorAll('[data-msub]').forEach((b) => {
      b.addEventListener('click', () => {
        activeSub = b.dataset.msub;
        paint();
      });
    });

    root.querySelector('#modal-provider-sel')?.addEventListener('change', (e) => {
      draftSettings = switchProviderProfile(draftSettings, e.target.value);
      statusMsg = '';
      paint();
    });

    root.querySelector('#btn-modal-portal')?.addEventListener('click', () => {
      openExternalLink(preset.keyPortalUrl, app);
    });

    root.querySelector('#btn-modal-copy-portal')?.addEventListener('click', () => {
      copyTextWithFeedback(preset.keyPortalUrl, app, `Copied ${preset.shortName} portal URL`);
    });

    root.querySelector('#btn-modal-toggle-key')?.addEventListener('click', () => {
      const k = root.querySelector('#modal-api-key')?.value ?? cfg.apiKey;
      draftSettings.profiles[cfg.provider].apiKey = k;
      draftSettings.apiKey = k;
      showKey = !showKey;
      paint();
    });

    const syncModalInputs = () => {
      const k = (root.querySelector('#modal-api-key')?.value ?? '').trim();
      const bUrl = root.querySelector('#modal-base-url')?.value?.trim();
      const fMod = root.querySelector('#modal-fast-model')?.value?.trim();
      const sess = Boolean(root.querySelector('#modal-session-only')?.checked);
      draftSettings.profiles[cfg.provider].apiKey = k;
      if (bUrl !== undefined) draftSettings.profiles[cfg.provider].baseUrl = bUrl;
      if (fMod !== undefined && fMod) {
        draftSettings.profiles[cfg.provider].fastModel = fMod;
        draftSettings.profiles[cfg.provider].deepModel = fMod;
      }
      draftSettings.apiKey = k;
      draftSettings.storageMode = sess ? 'session' : 'local';
    };

    root.querySelector('#btn-modal-save-test')?.addEventListener('click', async (ev) => {
      syncModalInputs();
      const activeCfg = getActiveProviderConfig(draftSettings);
      if (activeCfg.requiresApiKey && !activeCfg.apiKey) {
        statusKind = 'err';
        statusMsg = `Please paste your ${activeCfg.preset.shortName} API key first.`;
        paint();
        return;
      }
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Testing...';
      try {
        const res = await testProviderConnection(draftSettings);
        app.settings = draftSettings;
        app.saveSettings();
        app.updateTopbar();
        app.toast(`Connected to ${res.provider} (${res.modelTested})!`);
        close();
        app.render();
      } catch (err) {
        statusKind = 'err';
        statusMsg = err.message;
        paint();
      }
    });

    root.querySelector('#btn-modal-skip')?.addEventListener('click', close);
    root.querySelector('#btn-modal-done')?.addEventListener('click', close);
    root.querySelector('#btn-modal-go-api')?.addEventListener('click', () => {
      activeSub = 'api';
      paint();
    });
  };

  paint();
}
