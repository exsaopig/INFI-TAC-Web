/**
 * Tab 5: Language Switcher (English / 简体中文), Multi-API BYOK Provider Studio
 * with 1-Click Live Model & Thinking Strength Prober, Theme, Match Backup,
 * Offline Database Info, Credits (Valentine / 1531349142@qq.com), and Legal Disclaimer.
 */

import { escapeHtml } from './markdown.js';
import { copyTextWithFeedback } from './onboarding.js';
import { getLocale, isZh, L } from '../i18n/index.js';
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
  detectModelCapabilities,
  isAiConfigured,
  testProviderConnection,
  probeModelThinking,
  probeProviderModelsAndThinking,
} from '../ai/provider-client.js';

function formatProbedBadge(caps, probedInfo) {
  const tp = caps.thinkingProtocol;
  const eff = caps.supportedEfforts || [];
  const ms = probedInfo?.latencyMs ? ` · ${probedInfo.latencyMs}ms` : '';
  const verifiedMark = probedInfo?.ok ? '✓ ' : '';

  if (tp === 'deepseek_thinking') {
    return {
      cls: probedInfo?.ok ? 'tag-green' : 'tag-cyan',
      text: `${verifiedMark}${L(`DeepSeek Thinking (${eff.join('/')})${ms}`, `DeepSeek 思考（${eff.join('/')}）${ms}`)}`,
    };
  }
  if (tp === 'anthropic_thinking') {
    return {
      cls: probedInfo?.ok ? 'tag-green' : 'tag-cyan',
      text: `${verifiedMark}${L(`Extended Thinking (${eff.join('/')})${ms}`, `Claude 扩展思考（${eff.join('/')}）${ms}`)}`,
    };
  }
  if (tp === 'reasoning_effort') {
    return {
      cls: probedInfo?.ok ? 'tag-green' : 'tag-cyan',
      text: `${verifiedMark}${L(`Thinking (${eff.join('/')})${ms}`, `思考强度（${eff.join('/')}）${ms}`)}`,
    };
  }
  if (tp === 'fixed_reasoning') {
    return {
      cls: probedInfo?.ok ? 'tag-amber' : 'tag-cyan',
      text: `${verifiedMark}${L(`Fixed Built-in Thinking${ms}`, `内置固定思考（无需调档）${ms}`)}`,
    };
  }
  return {
    cls: probedInfo?.ok ? 'tag-green' : '',
    text: `${verifiedMark}${L(`Standard Chat (no thinking toggle)${ms}`, `标准对话模型（无思考开关）${ms}`)}`,
  };
}

export function renderSettingsTab(container, app) {
  const { settings, meta, uiState } = app;
  const cfg = getActiveProviderConfig(settings);
  const preset = cfg.preset;
  const curEffort = ['none', 'low', 'medium', 'high', 'max'].includes(cfg.reasoningEffort) ? cfg.reasoningEffort : 'low';
  const curTheme = app.theme === 'light' ? 'light' : 'dark';
  const curLocale = getLocale();
  const connected = isAiConfigured(settings);

  // Merge live-fetched models with suggested & configured models (deduplicated)
  const modelMap = new Map();
  const addModelDesc = (desc) => {
    if (!desc?.id) return;
    if (!modelMap.has(desc.id)) {
      modelMap.set(desc.id, desc);
    } else {
      const prev = modelMap.get(desc.id);
      modelMap.set(desc.id, {
        ...prev,
        ...desc,
        fromApi: Boolean(prev.fromApi || desc.fromApi),
      });
    }
  };
  for (const m of cfg.cachedModels || []) {
    if (typeof m === 'string') {
      const c = detectModelCapabilities(cfg.provider, m, cfg.probedCaps?.[m]);
      addModelDesc({ id: m, visionHint: c.supportsVision, thinkingHint: c.thinkingProtocol !== 'none', fromApi: true });
    } else if (m?.id) {
      addModelDesc(m);
    }
  }
  for (const id of [...(preset.suggestedModels || []), cfg.fastModel, cfg.deepModel].filter(Boolean)) {
    const c = detectModelCapabilities(cfg.provider, id, cfg.probedCaps?.[id]);
    addModelDesc({
      id,
      visionHint: c.supportsVision,
      thinkingHint: c.thinkingProtocol !== 'none',
      supportedEffortsHint: c.supportedEfforts,
      fromApi: false,
    });
  }
  const allModelDescs = [...modelMap.values()];
  const apiModelCount = allModelDescs.filter((m) => m.fromApi).length;

  const fastProbed = cfg.fastModel ? cfg.probedCaps?.[cfg.fastModel] || null : null;
  const deepProbed = cfg.deepModel ? cfg.probedCaps?.[cfg.deepModel] || null : null;
  const fastCaps = detectModelCapabilities(cfg.provider, cfg.fastModel, fastProbed);
  const deepCaps = detectModelCapabilities(cfg.provider, cfg.deepModel, deepProbed);
  const activeCaps = curEffort === 'high' || curEffort === 'medium' || curEffort === 'max' ? deepCaps : fastCaps;
  const fastBadge = formatProbedBadge(fastCaps, fastProbed);
  const deepBadge = formatProbedBadge(deepCaps, deepProbed);

  // Determine which effort options are natively supported by the active model (union of fast & deep caps)
  const combinedSupportedEfforts = new Set([
    ...(fastCaps.supportedEfforts || []),
    ...(deepCaps.supportedEfforts || []),
  ]);
  const hasAdjustableThinking = combinedSupportedEfforts.size > 0;
  const tierLabelsZh = {
    none: '关闭思考（最快 · 零思考 Token）',
    low: '低 · 极速模式（牌桌秒回）',
    medium: '中 · 均衡模式（常规暗表推演）',
    high: '高 · 深度推演 ✦（复杂多区反推）',
    max: '极致 · Max ✦✦（DeepSeek V4.1 满血思考）',
  };
  const showMaxTier = combinedSupportedEfforts.has('max') || curEffort === 'max';
  const effortOptions = REASONING_TIERS.filter((ef) => ef.id !== 'max' || showMaxTier).map((ef) => {
    const supported = hasAdjustableThinking ? combinedSupportedEfforts.has(ef.id) : ef.id === 'low' || ef.id === 'high';
    const baseLbl = isZh() ? tierLabelsZh[ef.id] || ef.label : ef.label;
    const suffix =
      hasAdjustableThinking && !supported
        ? L(' (auto-clamped)', '（自动映射）')
        : !hasAdjustableThinking && (ef.id === 'low' || ef.id === 'high')
          ? ef.id === 'low'
            ? L(' → uses Fast Model', ' → 使用快速模型')
            : L(' → uses Deep Model', ' → 使用深度模型')
          : '';
    return { id: ef.id, label: `${baseLbl}${suffix}`, supported };
  });

  const savedProvidersList = PROVIDER_PRESETS.filter((p) => {
    const prof = settings.profiles?.[p.id];
    return p.requiresApiKey ? Boolean(prof?.apiKey?.trim()) : p.id === cfg.provider;
  });

  const pickerOpen = Boolean(uiState.modelPickerOpen);
  const filterKw = String(uiState.modelFilter || '').trim().toLowerCase();

  const renderPickerListHtml = (kwStr) => {
    const kw = String(kwStr || '').trim().toLowerCase();
    const list = allModelDescs.filter((m) => !kw || m.id.toLowerCase().includes(kw));
    if (!list.length) {
      return `<div class="muted" style="padding:12px; text-align:center">${L('No models match filter.', '没有匹配的模型。')}</div>`;
    }
    return list
      .slice(0, 80)
      .map((m) => {
        const pInfo = cfg.probedCaps?.[m.id] || null;
        const mCaps = detectModelCapabilities(cfg.provider, m.id, pInfo);
        const isFast = cfg.fastModel === m.id;
        const isDeep = cfg.deepModel === m.id;
        const tBadge = pInfo?.ok
          ? formatProbedBadge(mCaps, pInfo)
          : m.thinkingHint || mCaps.thinkingProtocol !== 'none'
            ? { cls: 'tag-cyan', text: L('🧠 Thinking', '🧠 思考') }
            : null;
        return `
          <div class="model-picker-row">
            <div class="model-picker-meta">
              <div class="model-picker-id">${escapeHtml(m.id)}</div>
              <div class="tag-row" style="margin-top:3px">
                ${m.fromApi ? `<span class="tag tag-green">${L('Live API', '实测可用')}</span>` : `<span class="tag">${L('Preset', '预设')}</span>`}
                ${tBadge ? `<span class="tag ${tBadge.cls}">${escapeHtml(tBadge.text)}</span>` : ''}
                ${m.visionHint || mCaps.supportsVision ? `<span class="tag">${L('👁 Vision', '👁 识图')}</span>` : ''}
              </div>
            </div>
            <div class="model-picker-actions">
              <button type="button" class="btn btn-xs ${isFast ? 'btn-primary' : ''}" data-pick-fast="${escapeHtml(m.id)}">${L('Fast', '快速')}</button>
              <button type="button" class="btn btn-xs ${isDeep ? 'btn-tinted' : ''}" data-pick-deep="${escapeHtml(m.id)}">${L('Deep', '深度')}</button>
              <button type="button" class="btn btn-xs btn-ghost" data-probe-one="${escapeHtml(m.id)}" title="${L('Live-probe thinking support on this model', '单测此模型的思考协议与延迟')}">${L('Probe', '测思考')}</button>
            </div>
          </div>
        `;
      })
      .join('');
  };

  container.innerHTML = `
    <div class="card card-tight">
      <div class="card-title">
        <span>${L('Language / 界面语言', '界面语言 / Language')}</span>
        <span class="pill pill-cyan">${curLocale === 'zh' ? '简体中文' : 'English'}</span>
      </div>
      <div class="muted" style="margin-bottom:10px">
        ${L(
          'Switch UI, N5.3 rules/ITS18 missions, and AI reply language anytime. Default is English for global players.',
          '随时切换全站界面、N5.3 规则/ITS18 任务库及 AI 回复语言；默认英文面向全球玩家，中文规则库按需加载。'
        )}
      </div>
      <div class="seg-bar" style="margin-bottom:0">
        <button type="button" class="seg-btn ${curLocale === 'en' ? 'active' : ''}" data-set-locale="en">English (Default)</button>
        <button type="button" class="seg-btn ${curLocale === 'zh' ? 'active' : ''}" data-set-locale="zh">简体中文</button>
      </div>
    </div>

    <div class="desktop-grid-2">
      <div class="card">
        <div class="card-title">
          <span>${L('Multi-API BYOK Provider (Browser-Direct)', '多 API 自配模型（浏览器直连）')}</span>
          <span class="pill ${connected ? 'pill-green' : 'pill-muted'}">${connected ? `${escapeHtml(preset.shortName)} ${L('Ready', '已就绪')}` : L('Offline Core', '离线引擎')}</span>
        </div>
        <div class="muted" style="margin-bottom:10px">
          ${L(
            `Your API key stays strictly inside your browser (${cfg.storageMode === 'session' ? 'sessionStorage' : 'localStorage'}) and calls your chosen provider directly — zero backend relay.`,
            `你的 API Key 仅保存在本机浏览器（${cfg.storageMode === 'session' ? '仅当前标签页 sessionStorage' : '本地 localStorage'}），由浏览器直连所选厂商，绝不经过第三方中转服务器。`
          )}
        </div>

        <div class="section-label" style="margin-top:2px">${L('Active Provider', '当前 AI 厂商')}</div>
        <select id="sel-provider" class="select">
          ${PROVIDER_PRESETS.map(
            (p) =>
              `<option value="${p.id}" ${cfg.provider === p.id ? 'selected' : ''}>${escapeHtml(p.name)}${p.badge ? ` · ${p.badge}` : ''}</option>`
          ).join('')}
        </select>
        <div class="muted" style="margin-top:6px; margin-bottom:10px">${escapeHtml(preset.docsNote)}</div>

        ${
          preset.keyPortalUrl
            ? `<div class="row-wrap" style="margin-bottom:10px; gap:6px">
                <button id="btn-open-portal" type="button" class="btn-link-cta" style="flex:1 1 190px; min-width:0">
                  ${L(`${escapeHtml(preset.shortName)} API Console ↗`, `前往 ${escapeHtml(preset.shortName)} 获取 Key ↗`)}
                </button>
                <button id="btn-copy-portal" type="button" class="btn btn-sm" style="flex-shrink:0">${L('Copy URL', '复制网址')}</button>
              </div>`
            : ''
        }

        <div class="section-label" style="margin-top:4px">${
          preset.requiresApiKey
            ? `${escapeHtml(preset.shortName)} API Key`
            : L('API Key (Optional for Local)', 'API Key（本地模型可留空）')
        }</div>
        <div class="row">
          <input id="inp-api-key" type="${uiState.showKey ? 'text' : 'password'}" class="input" placeholder="${escapeHtml(preset.keyPlaceholder)}" value="${escapeHtml(cfg.apiKey)}" autocomplete="off" />
          <button id="btn-toggle-key" type="button" class="btn btn-sm">${uiState.showKey ? L('Hide', '隐藏') : L('Show', '显示')}</button>
        </div>

        <div class="row-wrap" style="margin-top:10px; gap:6px">
          <button id="btn-probe-all" type="button" class="btn btn-tinted" style="flex:1 1 200px; min-width:0">
            ${L('🔍 Probe Models & Thinking', '🔍 一键探测模型与思考强度')}
          </button>
          <button id="btn-toggle-picker" type="button" class="btn btn-sm" style="flex-shrink:0">
            ${pickerOpen ? L('Hide List', '收起列表') : L(`Models (${allModelDescs.length})`, `选模型 (${allModelDescs.length})`)}
          </button>
        </div>
        ${
          uiState.probeStatus
            ? `<div class="muted" style="margin-top:6px; font-size:12px">⏳ ${escapeHtml(uiState.probeStatus)}</div>`
            : ''
        }

        ${
          pickerOpen
            ? `<div class="model-picker-box">
                <div class="model-picker-head">
                  <input id="inp-model-filter" class="input" style="padding:6px 9px; font-size:12.5px" placeholder="${L(`Filter ${allModelDescs.length} models (${apiModelCount} live from API)...`, `筛选 ${allModelDescs.length} 个模型（${apiModelCount} 个接口实时返回）...`)}" value="${escapeHtml(uiState.modelFilter || '')}" />
                </div>
                <div id="model-picker-list" class="model-picker-list">
                  ${renderPickerListHtml(filterKw)}
                </div>
              </div>`
            : ''
        }

        <div class="grid-2" style="margin-top:8px">
          <div>
            <div class="section-label">${L('Fast Model (Quick / Align)', '快速模型（日常/对齐）')}</div>
            <input id="inp-fast-model" class="input" placeholder="e.g. gemini-2.5-flash" value="${escapeHtml(cfg.fastModel)}" />
          </div>
          <div>
            <div class="section-label">${L('Deep Model (✦ Complex)', '深度模型（✦ 复杂推演）')}</div>
            <input id="inp-deep-model" class="input" placeholder="e.g. gemini-2.5-pro" value="${escapeHtml(cfg.deepModel)}" />
          </div>
        </div>

        <div class="probe-cap-strip">
          <div class="probe-cap-line">
            <strong style="color:var(--text-strong)">${L('Fast:', '快速：')}</strong>
            <code>${escapeHtml(cfg.fastModel || '-')}</code>
            <span class="tag ${fastBadge.cls}">${escapeHtml(fastBadge.text)}</span>
          </div>
          ${
            cfg.deepModel && cfg.deepModel !== cfg.fastModel
              ? `<div class="probe-cap-line">
                  <strong style="color:var(--text-strong)">${L('Deep:', '深度：')}</strong>
                  <code>${escapeHtml(cfg.deepModel)}</code>
                  <span class="tag ${deepBadge.cls}">${escapeHtml(deepBadge.text)}</span>
                </div>`
              : ''
          }
          ${
            !fastProbed && !deepProbed
              ? `<div class="muted" style="font-size:11px">${L('Tip: Click "Probe Available Models & Thinking" above to live-verify real models & thinking parameters on your endpoint.', '提示：点击上方「一键探测可用模型与思考强度」可实时验证接口可用模型及真实支持的思考档位，防止参数 400 报错。')}</div>`
              : ''
          }
        </div>

        <div class="section-label">${L('Thinking Intensity / Reasoning Mode (tap top-right pill to toggle)', '思考强度 / 推演档位（点击右上角胶囊可随时切换）')}</div>
        <select id="sel-effort" class="select">
          ${effortOptions
            .map(
              (ef) => `<option value="${ef.id}" ${curEffort === ef.id ? 'selected' : ''}>${escapeHtml(ef.label)}</option>`
            )
            .join('')}
        </select>
        ${
          activeCaps.probed && activeCaps.thinkingProtocol === 'none'
            ? `<div class="muted" style="margin-top:4px; font-size:11.5px">${L('Probed: active model is a standard chat model — thinking parameters will be omitted automatically.', '实测结果：当前模型为普通对话模型，发请求时将自动省略 thinking / reasoning_effort 参数。')}</div>`
            : activeCaps.probed && activeCaps.thinkingProtocol === 'fixed_reasoning'
              ? `<div class="muted" style="margin-top:4px; font-size:11.5px">${L('Probed: active model has fixed built-in reasoning — always thinks automatically without an effort parameter.', '实测结果：当前模型为固定内置思考模型（如 DeepSeek Reasoner），无需额外强度参数。')}</div>`
              : ''
        }

        <details style="margin-top:10px" ${cfg.provider === 'custom' || cfg.provider === 'ollama' ? 'open' : ''}>
          <summary>${L('Advanced Endpoint & Security Options', '高级接口地址与安全选项')}</summary>
          <div style="margin-top:8px">
            <div class="section-label" style="margin-top:0">${L('Base URL', '接口 Base URL')}</div>
            <input id="inp-base-url" class="input" placeholder="https://api.openai.com/v1" value="${escapeHtml(cfg.baseUrl)}" />
            <label class="row" style="margin-top:10px; font-size:13px; color:var(--text-secondary); cursor:pointer">
              <input id="chk-vision" type="checkbox" ${cfg.supportsVision ? 'checked' : ''} />
              <span>${L('Model supports Vision (enable screenshot & scanned-PDF import)', '模型支持视觉识图（启用截图与扫描版 PDF 导入）')}</span>
            </label>
            <label class="row" style="margin-top:8px; font-size:13px; color:var(--text-secondary); cursor:pointer">
              <input id="chk-session-only" type="checkbox" ${cfg.storageMode === 'session' ? 'checked' : ''} />
              <span>${L('Session-only key storage (auto-wipe API keys when browser tab closes)', '仅当前会话保存 Key（关闭标签页自动清除，适合公用电脑）')}</span>
            </label>
          </div>
        </details>

        <label class="row" style="margin-top:12px; font-size:13px; color:var(--text-secondary); cursor:pointer; align-items:flex-start">
          <input id="chk-red-team" type="checkbox" style="margin-top:3px" ${cfg.redTeamAudit !== false ? 'checked' : ''} />
          <span>${L(
            'Built-in Red-Team Adversarial Auditor (recommended — verifies every AI reply against exact per-option N5.3 database ground truth)',
            '内置双层红队对抗审计（推荐开启 — 按 N5.3 官库逐配置事实表核查 AI 回复，拦截规则错与装备幻觉）'
          )}</span>
        </label>

        <div class="row" style="margin-top:12px">
          <button id="btn-save-settings" type="button" class="btn btn-primary" style="flex:1">${L('Save Configuration', '保存配置')}</button>
          <button id="btn-test-api" type="button" class="btn">${L('Test Connection', '测试连通')}</button>
        </div>

        ${
          savedProvidersList.length > 1
            ? `<div class="tag-row" style="margin-top:10px">
                <span class="muted" style="font-size:11.5px">${L('Saved profiles:', '已保存配置：')}</span>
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
            <span>${L('Display Theme & Readability', '显示主题与牌桌可读性')}</span>
            <span class="pill pill-cyan">${curTheme === 'light' ? L('Daylight', '日光模式') : L('Dark Tactical', '深色战术')}</span>
          </div>
          <div class="muted" style="margin-bottom:10px">
            ${L(
              'Playing in a brightly lit hobby store or tournament hall? Switch to Daylight High-Contrast to cut screen glare.',
              '在强光桌游店或线下赛场使用？可切换至日光高对比模式减少屏幕反光。'
            )}
          </div>
          <div class="seg-bar" style="margin-bottom:0">
            <button type="button" class="seg-btn ${curTheme === 'dark' ? 'active' : ''}" data-set-theme="dark">${L('Dark Tactical', '深色战术')}</button>
            <button type="button" class="seg-btn ${curTheme === 'light' ? 'active' : ''}" data-set-theme="light">${L('Daylight High-Contrast', '日光高对比')}</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title">
            <span>${L('Offline N5.3 Tactical Database', '离线 N5.3 战术数据库')}</span>
            <span class="pill pill-green">${L('Offline Ready', '离线就绪')}</span>
          </div>
          <div class="text-body">
            • ${L('Edition', '规则版本')}: <strong style="color:var(--text-strong)">${escapeHtml(meta?.edition || 'Infinity N5.3 + ITS Season 18')}</strong><br>
            • ${L('Synced Date', '同步日期')}: <strong style="color:var(--text-strong)">${escapeHtml(meta?.dataDate || '2026-12-08')}</strong> (${L('all 20 ITS18 missions included', '含 ITS18 全 20 任务')})<br>
            • ${L('Factions / Sectorials', '覆盖阵营 / 分队')}: <strong style="color:var(--text-strong)">${meta?.factions?.length || 46}</strong> (${L('lazy-loaded & PWA-cached for zero-signal tournament halls', '按需加载并支持 PWA 离线缓存')})<br>
            • ${L('Install PWA', '安装到桌面')}: ${L('iOS Safari → Share → Add to Home Screen · Chrome/Edge → Install App', 'iOS Safari → 分享 → 添加到主屏幕 · Chrome/Edge → 安装应用')}
          </div>
        </div>

        <div class="card">
          <div class="card-title"><span>${L('Guides & Match Data', '使用指南与对局数据')}</span></div>
          <div class="row" style="margin-bottom:8px">
            <button id="btn-open-api-guide" type="button" class="btn" style="flex:1">${L('AI Connect Guide', '接入 AI 指南')}</button>
            <button id="btn-open-usage-guide" type="button" class="btn" style="flex:1">${L('1-Min Guide & FAQ', '1 分钟上手指南')}</button>
          </div>
          <div class="row" style="margin-bottom:8px">
            <button id="btn-export-match" type="button" class="btn btn-sm" style="flex:1">${L('Export Match JSON', '导出对局快照 JSON')}</button>
            <button id="btn-reset-match" type="button" class="btn btn-sm btn-danger" style="flex:1">${L('Reset Current Match', '清空当前对局')}</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title">
            <span>${L('About & Legal Disclaimer', '关于与版权声明')}</span>
            <span class="pill pill-muted">v${escapeHtml(APP_VERSION)}</span>
          </div>
          <div class="text-body">
            • ${L('App', '应用')}: <strong style="color:var(--text-strong)">${escapeHtml(APP_NAME)} · ${L('Infinity N5.3 Courtesy List & Marker Solver', 'Infinity N5.3 暗表反推与排雷助手')}</strong><br>
            • ${L('License', '开源协议')}: <strong style="color:var(--text-strong)">MIT Open Source</strong><br>
            • ${L('Author', '作者')}: <strong style="color:var(--text-strong)">${escapeHtml(APP_AUTHOR)}</strong><br>
            • ${L('Contact', '联系邮箱')}: <strong id="btn-copy-email" style="color:var(--cyan); cursor:pointer; text-decoration:underline dotted" title="${L('Click to copy email', '点击复制邮箱')}">${escapeHtml(APP_CONTACT_EMAIL)}</strong> <span class="muted">(${L('click to copy', '点击复制')})</span>
          </div>
          <div class="row" style="margin-top:10px">
            <button id="btn-report-issue" type="button" class="btn btn-sm" style="flex:1">${L('Report Rules / Profile Bug ↗', '反馈规则/数据问题 ↗')}</button>
            <button id="btn-open-github" type="button" class="btn btn-sm">GitHub ↗</button>
          </div>
          <div class="muted" style="margin-top:10px; font-size:11.5px; line-height:1.55">
            ${L(
              'Unofficial non-commercial community tool. Infinity, Infinity N5, ITS, and all faction/unit profiles are trademarks and copyrights of <strong>Corvus Belli S.L.</strong> Not affiliated with or endorsed by Corvus Belli.',
              '非官方非商业社区工具。Infinity、Infinity N5、ITS 及全部阵营/兵种资料版权归 <strong>Corvus Belli S.L.</strong> 所有，本工具与 Corvus Belli 无官方隶属关系。'
            )}
          </div>
        </div>
      </div>
    </div>
  `;

  const saveFromInputs = () => {
    const pid = cfg.provider;
    const s = app.settings;
    const prof = { ...(s.profiles?.[pid] || {}) };
    prof.apiKey = (container.querySelector('#inp-api-key')?.value ?? '').trim();
    prof.fastModel = (container.querySelector('#inp-fast-model')?.value ?? '').trim() || preset.fastModel;
    prof.deepModel = (container.querySelector('#inp-deep-model')?.value ?? '').trim() || prof.fastModel;
    prof.baseUrl = (container.querySelector('#inp-base-url')?.value ?? '').trim() || preset.baseUrl;
    prof.supportsVision = Boolean(container.querySelector('#chk-vision')?.checked);
    s.profiles = { ...(s.profiles || {}), [pid]: prof };
    s.apiKey = prof.apiKey;
    s.baseUrl = prof.baseUrl;
    s.fastModel = prof.fastModel;
    s.deepModel = prof.deepModel;
    s.supportsVision = prof.supportsVision;
    const effVal = container.querySelector('#sel-effort')?.value;
    s.reasoningEffort = ['none', 'low', 'medium', 'high', 'max'].includes(effVal) ? effVal : 'low';
    s.redTeamAudit = container.querySelector('#chk-red-team')?.checked !== false;
    s.storageMode = container.querySelector('#chk-session-only')?.checked ? 'session' : 'local';
    app.saveSettings();
    app.updateTopbar();
  };

  const bindPickerRowActions = (root) => {
    root.querySelectorAll('[data-pick-fast]').forEach((b) => {
      b.addEventListener('click', () => {
        saveFromInputs();
        const mid = b.dataset.pickFast;
        const pid = cfg.provider;
        app.settings.profiles[pid].fastModel = mid;
        app.settings.fastModel = mid;
        app.saveSettings();
        app.updateTopbar();
        app.toast(L(`Fast Model set to ${mid}`, `已将快速模型设为 ${mid}`));
        app.render();
      });
    });

    root.querySelectorAll('[data-pick-deep]').forEach((b) => {
      b.addEventListener('click', () => {
        saveFromInputs();
        const mid = b.dataset.pickDeep;
        const pid = cfg.provider;
        app.settings.profiles[pid].deepModel = mid;
        app.settings.deepModel = mid;
        app.saveSettings();
        app.updateTopbar();
        app.toast(L(`Deep Model set to ${mid}`, `已将深度模型设为 ${mid}`));
        app.render();
      });
    });

    root.querySelectorAll('[data-probe-one]').forEach((b) => {
      b.addEventListener('click', async () => {
        saveFromInputs();
        const mid = b.dataset.probeOne;
        b.disabled = true;
        b.textContent = '...';
        try {
          const res = await probeModelThinking(app.settings, mid);
          const pid = cfg.provider;
          app.settings.profiles[pid].probedCaps = {
            ...(app.settings.profiles[pid].probedCaps || {}),
            [mid]: res,
          };
          app.saveSettings();
          app.toast(L(`Probed ${mid}: ${res.note}`, `已测出 ${mid}：${res.note}`));
          app.render();
        } catch (err) {
          app.toast(err.message);
          b.disabled = false;
          b.textContent = L('Probe', '测思考');
        }
      });
    });
  };

  const pickerListEl = container.querySelector('#model-picker-list');
  if (pickerListEl) bindPickerRowActions(pickerListEl);

  container.querySelector('#inp-model-filter')?.addEventListener('input', (e) => {
    uiState.modelFilter = e.target.value;
    if (pickerListEl) {
      pickerListEl.innerHTML = renderPickerListHtml(e.target.value);
      bindPickerRowActions(pickerListEl);
    }
  });

  container.querySelector('#btn-toggle-picker')?.addEventListener('click', () => {
    saveFromInputs();
    uiState.modelPickerOpen = !uiState.modelPickerOpen;
    app.render();
  });

  container.querySelector('#btn-probe-all')?.addEventListener('click', async (ev) => {
    saveFromInputs();
    const btn = ev.currentTarget;
    btn.disabled = true;
    uiState.probeStatus = L('Fetching available models & probing thinking...', '正在拉取可用模型并实测思考强度...');
    app.render();
    try {
      const res = await probeProviderModelsAndThinking(app.settings, {
        onProgress: (msg) => {
          uiState.probeStatus = msg;
        },
      });
      const pid = cfg.provider;
      app.settings.profiles[pid].cachedModels = res.models;
      app.settings.profiles[pid].probedCaps = res.probedCaps;
      if (!app.settings.profiles[pid].fastModel && res.recommendedFast) {
        app.settings.profiles[pid].fastModel = res.recommendedFast;
        app.settings.fastModel = res.recommendedFast;
      }
      if (!app.settings.profiles[pid].deepModel && res.recommendedDeep) {
        app.settings.profiles[pid].deepModel = res.recommendedDeep;
        app.settings.deepModel = res.recommendedDeep;
      }
      app.saveSettings();
      uiState.probeStatus = '';
      uiState.modelPickerOpen = true;
      const probedCnt = Object.keys(res.probedCaps || {}).length;
      app.toast(
        L(
          `Found ${res.models.length} models (${res.modelsFromApi ? 'live API' : 'preset'}) & verified thinking on ${probedCnt} model(s)!`,
          `探测完成：发现 ${res.models.length} 个模型（${res.modelsFromApi ? '接口实时返回' : '预设兜底'}），并实测了 ${probedCnt} 个模型的思考强度！`
        )
      );
      app.render();
    } catch (err) {
      uiState.probeStatus = '';
      app.toast(err.message);
      app.render();
    }
  });

  container.querySelectorAll('[data-set-locale]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = btn.dataset.setLocale;
      if (next === getLocale()) return;
      saveFromInputs();
      await app.setLanguage(next);
      app.toast(next === 'zh' ? '已切换为简体中文（规则库与 AI 回复已同步）' : 'Switched to English (UI, rules & AI replies synced)');
    });
  });

  container.querySelector('#sel-provider')?.addEventListener('change', (e) => {
    saveFromInputs();
    app.settings = switchProviderProfile(app.settings, e.target.value);
    uiState.modelFilter = '';
    uiState.modelPickerOpen = false;
    uiState.probeStatus = '';
    app.saveSettings();
    app.updateTopbar();
    app.render();
  });

  container.querySelectorAll('[data-quick-provider]').forEach((b) => {
    b.addEventListener('click', () => {
      saveFromInputs();
      app.settings = switchProviderProfile(app.settings, b.dataset.quickProvider);
      uiState.modelFilter = '';
      uiState.modelPickerOpen = false;
      uiState.probeStatus = '';
      app.saveSettings();
      app.updateTopbar();
      app.render();
    });
  });

  container.querySelector('#btn-open-portal')?.addEventListener('click', () => {
    app.openExternalUrl(preset.keyPortalUrl);
  });
  container.querySelector('#btn-copy-portal')?.addEventListener('click', () => {
    copyTextWithFeedback(preset.keyPortalUrl, app, L(`Copied ${preset.shortName} URL`, `已复制 ${preset.shortName} 网址`));
  });

  container.querySelector('#btn-toggle-key')?.addEventListener('click', () => {
    saveFromInputs();
    uiState.showKey = !uiState.showKey;
    app.render();
  });

  container.querySelector('#btn-save-settings')?.addEventListener('click', () => {
    saveFromInputs();
    app.toast(L(`${preset.shortName} settings saved locally.`, `${preset.shortName} 配置已保存在本地。`));
    app.render();
  });

  container.querySelector('#btn-test-api')?.addEventListener('click', async (ev) => {
    saveFromInputs();
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = L('Testing...', '测试中...');
    try {
      const res = await testProviderConnection(app.settings);
      app.toast(L(`Connected to ${res.provider} (${res.modelTested}) — reply: ${res.reply}`, `已连通 ${res.provider}（${res.modelTested}）— 回复：${res.reply}`));
    } catch (err) {
      app.toast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = L('Test Connection', '测试连通');
    }
  });

  container.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.setTheme;
      app.applyTheme(next);
      app.toast(next === 'light' ? L('Switched to Daylight High-Contrast', '已切换为日光高对比') : L('Switched to Dark Tactical', '已切换为深色战术'));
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
    app.toast(L('Exported current match snapshot JSON.', '已导出当前对局快照 JSON。'));
  });

  container.querySelector('#btn-reset-match')?.addEventListener('click', () => {
    app.resetMatch();
    app.toast(L('Match lists, reveals, and chat history cleared (AI settings preserved).', '已清空当前对局军表与记录（AI 配置已保留）。'));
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
    copyTextWithFeedback(APP_CONTACT_EMAIL, app, L(`Copied email: ${APP_CONTACT_EMAIL}`, `已复制邮箱：${APP_CONTACT_EMAIL}`));
  });
}
