/**
 * Non-blocking Multi-API BYOK Quick-Connect Modal & 1-Minute Tabletop / Sportsmanship Guide.
 */

import { escapeHtml } from './markdown.js';
import { L } from '../i18n/index.js';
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
            <div class="modal-title">${activeSub === 'api' ? L('Connect Optional BYOK AI', '可选接入多厂商 BYOK AI') : L('1-Minute Tabletop Guide & Etiquette', '1 分钟上手与桌面礼仪指南')}</div>
            <div class="modal-sub">
              ${
                activeSub === 'api'
                  ? L('100% client-side — your API key never leaves your browser', '100% 纯前端直连 — 你的 API Key 仅留在本地浏览器')
                  : L('Zero-hallucination N5.3 math first · AI co-pilot optional', '优先本地 N5.3 确定性算账 · AI 助手完全可选')
              }
            </div>
          </div>
          <button type="button" class="modal-close" id="btn-modal-close" aria-label="Close">✕</button>
        </div>

        <div class="modal-body">
          <div class="seg-bar" style="margin-bottom:12px">
            <button type="button" class="seg-btn ${activeSub === 'api' ? 'active' : ''}" data-msub="api">${L('Connect BYOK AI', '接入 BYOK AI')}</button>
            <button type="button" class="seg-btn ${activeSub === 'usage' ? 'active' : ''}" data-msub="usage">${L('1-Min Guide & FAQ', '1 分钟上手指南')}</button>
          </div>

          ${
            activeSub === 'api'
              ? `
                <div class="alert alert-info" style="margin-bottom:10px">
                  <strong>${L('Offline Core is already 100% free & active.', '离线确定性引擎已 100% 免费就绪。')}</strong> ${L(
                    'Connect a BYOK key only if you want natural-language Q&A, photo/scanned-PDF roster import, and Red-Team auditing.',
                    '仅当你需要自然语言战术问答、截图/扫描 PDF 识图导入与红队审计时，才需要填入你自己的 API Key。'
                  )}
                </div>

                <div class="section-label" style="margin-top:4px">${L('Choose Provider', '选择 AI 厂商')}</div>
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
                  <button type="button" id="btn-modal-save-test" class="btn btn-primary" style="flex:1">${L('Save & Test Connection', '保存并测试连通')}</button>
                  <button type="button" id="btn-modal-skip" class="btn">${L('Stay Offline', '先用离线版')}</button>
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
                    <strong>${L('Drop an Infinity Army Courtesy PDF, Army Code, or Text', '拖入 Infinity Army 暗表 PDF、Army Code 或文本')}</strong>
                    ${L(
                      'Official English Courtesy PDFs parse locally in <100ms with zero API cost. Or click a 1-tap Demo List to test immediately!',
                      '官方文字 PDF 100% 本地毫秒解析，零 API 消耗；也可点首页 Demo 按钮一键体验！'
                    )}
                  </div>
                </div>
                <div class="guide-step">
                  <span class="step-badge">2</span>
                  <div class="guide-step-body">
                    <strong>${L('Inspect Intel: Remaining PTS/SWC, Lt Shell Game & Threat Radar', '查看「情报」：暗面分数、尉官排查与隐藏威胁雷达')}</strong>
                    ${L(
                      'See weapon-locked Lieutenants, eliminated non-Lts, Chain of Command / HoloMask alerts, and tap any hidden threat to inspect exact profiles or log reveals mid-game.',
                      '一键识别武器锁死尉官、排除项与 CoC/HoloMask 风险，点任意威胁行即可查属性或登记局中翻标。'
                    )}
                  </div>
                </div>
                <div class="guide-step">
                  <span class="step-badge">3</span>
                  <div class="guide-step-body">
                    <strong>${L('Solve Camo Markers & Mines in 1 Tap', '「排雷」一键反推迷彩标、地雷与假标组合')}</strong>
                    ${L(
                      'Pick deployment zone (FD +4", FD +8", Midfield), Silhouette, Discover Mimetism (0 / -3 / -6), and marker count to break down Minelayer/Decoy vs stacked Camo bodies.',
                      '点选部署区域、剪影、Discover 拟态修正（0 / -3 / -6）与标数，自动给出布雷/假标与独立扎堆真身组合。'
                    )}
                  </div>
                </div>

                <div class="alert alert-info" style="margin-top:12px">
                  <strong>${L('Tournament Etiquette & Fair Play:', '赛事礼仪与公平提示：')}</strong><br>
                  ${L(
                    'INFI-TAC calculates strictly from official public Infinity N5.3 profiles and your opponent\'s legal Courtesy List — the exact same open facts available in Infinity Army or Human Sphere. Ideal for tournament prep, TTS, and learning hidden-info factions. For timed ITS tournament rounds, always check with your opponent and TO before using live table assistants.',
                    'INFI-TAC 严格基于官方公开 N5.3 资料与合法对手暗表推演，非常适合赛前备战、TTS 切磋与熟悉全阵营暗面机制；线下计时 ITS 赛事请遵守裁判（TO）与对手约定。'
                  )}
                </div>

                <div class="row" style="margin-top:12px">
                  <button type="button" id="btn-modal-done" class="btn btn-primary" style="flex:1">${L('Start Using INFI-TAC', '开始使用 INFI-TAC')}</button>
                  <button type="button" id="btn-modal-go-api" class="btn">${L('Connect AI Key', '去连 AI Key')}</button>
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
