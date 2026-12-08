/**
 * INFI-TAC Global Web & PWA main entry point.
 */

import { getMeta, getRules, getIts18 } from './data/db.js';
import { getLocale, setLocale, L, t } from './i18n/index.js';
import { createInitialMatchState } from './engine/match-state.js';
import {
  normalizeAiSettings,
  isAiConfigured,
  getActiveProviderConfig,
} from './ai/provider-client.js';
import { renderImportTab } from './ui/render-import.js';
import { renderIntelTab } from './ui/render-intel.js';
import { renderQueryTab } from './ui/render-query.js';
import { renderRulesTab } from './ui/render-rules.js';
import { renderSettingsTab } from './ui/render-settings.js';
import { openOnboardingModal, openExternalLink } from './ui/onboarding.js';

const STORAGE_SETTINGS_KEY = 'infi_tac_global_settings_v2';
const STORAGE_SESSION_KEYS = 'infi_tac_global_session_keys_v2';
const STORAGE_MATCH_KEY = 'infi_tac_global_match_v2';
const STORAGE_THEME_KEY = 'infi_tac_global_theme_v2';

function loadThemePref() {
  try {
    return localStorage.getItem(STORAGE_THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function loadJsonStorage(store, key, fallback) {
  try {
    const raw = store.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function loadSettingsWithSessionOverlay() {
  const base = loadJsonStorage(localStorage, STORAGE_SETTINGS_KEY, {});
  const norm = normalizeAiSettings(base);
  if (norm.storageMode === 'session') {
    const sessKeys = loadJsonStorage(sessionStorage, STORAGE_SESSION_KEYS, {});
    for (const [pid, keyVal] of Object.entries(sessKeys)) {
      if (norm.profiles[pid]) {
        norm.profiles[pid].apiKey = String(keyVal || '');
      }
    }
    norm.apiKey = norm.profiles[norm.provider]?.apiKey || '';
  }
  return norm;
}

const app = {
  meta: null,
  rules: null,
  its18: null,
  activeTab: 'import',
  locale: getLocale(),
  theme: loadThemePref(),
  pendingFilesHandler: null,
  settings: loadSettingsWithSessionOverlay(),
  state: loadJsonStorage(localStorage, STORAGE_MATCH_KEY, createInitialMatchState()),
  uiState: {
    importSide: 'enemy',
    enemyDraft: '',
    myDraft: '',
    overrideFactionId: '',
    maxPointsOverride: 300,
    intelMode: 'enemy',
    intelSubTab: 'overview',
    ordersDrawerOpen: false,
    revealSearch: '',
    filterAdvancedOpen: false,
    quickQuery: {
      zone: 'fd8',
      markerType: 'camo',
      silhouette: 2,
      mimetism: null,
      clusterCount: 1,
      proximityMode: 'unknown',
      respectBudget: true,
    },
    querySubTab: 'chat',
    factionSearchKw: '',
    ocrStatus: '',
    chatMessages: [],
    chatDraft: '',
    isSending: false,
    sendingStatus: '',
    rulesSection: 'rules',
    rulesCategory: '',
    rulesSearch: '',
    showKey: false,
    fetchedModels: [],
  },

  applyLocaleChrome() {
    document.documentElement.lang = this.locale === 'zh' ? 'zh-CN' : 'en';
    document.title = t('app.title');
    document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
      const lbl = btn.querySelector('.nav-lbl');
      const tab = btn.dataset.tab;
      if (lbl && tab) lbl.textContent = t(`nav.${tab}`);
    });
    const footTitle = document.querySelector('.sidebar-foot-title');
    if (footTitle) footTitle.textContent = L('46 N5.3 Factions', '46 阵营全收录');
    const footSubs = document.querySelectorAll('.sidebar-foot-sub');
    if (footSubs[0]) footSubs[0].textContent = L('Offline Core · BYOK AI', '离线引擎 · 多 API 自配');
    const dropCard = document.querySelector('#global-drop-overlay .global-drop-card');
    if (dropCard) {
      dropCard.innerHTML = `<div style="font-size:20px; font-weight:800; color:var(--cyan)">${t('app.dropTitle')}</div><div class="muted" style="margin-top:6px">${t('app.dropSub')}</div>`;
    }
    const updSpan = document.querySelector('#pwa-update-banner span');
    const updBtn = document.getElementById('btn-pwa-reload');
    if (updSpan) updSpan.textContent = t('app.updateReady');
    if (updBtn) updBtn.textContent = t('app.updateReload');
  },

  async setLanguage(nextLocale) {
    const next = setLocale(nextLocale);
    this.locale = next;
    this.applyLocaleChrome();
    const [rules, its18] = await Promise.all([getRules(next), getIts18(next)]);
    this.rules = rules;
    this.its18 = its18;
    this.uiState.rulesCategory = '';
    this.applyTheme(this.theme);
    this.updateTopbar();
    await this.render();
  },

  applyTheme(theme) {
    const next = theme === 'light' ? 'light' : 'dark';
    this.theme = next;
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_THEME_KEY, next);
    } catch {
      // ignore
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', next === 'light' ? '#ffffff' : '#090e1a');
    const btn = document.getElementById('theme-toggle-btn');
    if (btn) {
      btn.title =
        next === 'light'
          ? L('Daylight High-Contrast active · Click for Dark Tactical', '当前日光高对比 · 点击切换深色战术')
          : L('Dark Tactical active · Click for Daylight High-Contrast', '当前深色战术 · 点击切换日光高对比');
      btn.innerHTML =
        next === 'light'
          ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>'
          : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>';
    }
  },

  saveSettings() {
    this.settings = normalizeAiSettings(this.settings);
    try {
      if (this.settings.storageMode === 'session') {
        const strippedProfiles = {};
        const sessionKeyMap = {};
        for (const [pid, prof] of Object.entries(this.settings.profiles || {})) {
          strippedProfiles[pid] = { ...prof, apiKey: '' };
          if (prof.apiKey) sessionKeyMap[pid] = prof.apiKey;
        }
        localStorage.setItem(
          STORAGE_SETTINGS_KEY,
          JSON.stringify({ ...this.settings, apiKey: '', profiles: strippedProfiles })
        );
        sessionStorage.setItem(STORAGE_SESSION_KEYS, JSON.stringify(sessionKeyMap));
      } else {
        localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(this.settings));
        sessionStorage.removeItem(STORAGE_SESSION_KEYS);
      }
    } catch {
      // ignore quota error
    }
  },

  saveState() {
    try {
      localStorage.setItem(STORAGE_MATCH_KEY, JSON.stringify(this.state));
    } catch {
      // ignore quota error
    }
  },

  resetMatch() {
    this.state = createInitialMatchState();
    this.uiState.chatMessages = [];
    this.uiState.chatDraft = '';
    this.uiState.pendingAutoPrompt = '';
    this.uiState.revealSearch = '';
    this.uiState.factionSearchKw = '';
    this.uiState.enemyDraft = '';
    this.uiState.myDraft = '';
    this.uiState.overrideFactionId = '';
    this.uiState.intelMode = 'enemy';
    this.uiState.intelSubTab = 'overview';
    this.uiState.ordersDrawerOpen = false;
    this.saveState();
    this.updateTopbar();
  },

  startNewEnemyMatch(parsedEnemyList = null, rawDraft = '') {
    if (this.uiState.activeAbortCtrl) {
      try {
        this.uiState.activeAbortCtrl.abort();
      } catch {
        // ignore
      }
      this.uiState.activeAbortCtrl = null;
    }
    this.state.enemyList = parsedEnemyList;
    this.state.enemyRevealed = [];
    this.state.enemyObservedOrders = {
      total: null,
      g1: null,
      g2: null,
      irregular: null,
      ltOrders: null,
      tacAware: null,
      impetuous: null,
      note: '',
    };
    this.state.tableMarkers = [];
    this.uiState.enemyDraft = rawDraft;
    this.uiState.overrideFactionId = '';
    this.uiState.chatMessages = [];
    this.uiState.chatDraft = '';
    this.uiState.pendingAutoPrompt = '';
    this.uiState.revealSearch = '';
    this.uiState.factionSearchKw = '';
    this.uiState.intelMode = 'enemy';
    this.uiState.intelSubTab = 'overview';
    this.uiState.ordersDrawerOpen = false;
    this.uiState.quickQuery = {
      zone: 'fd8',
      markerType: 'camo',
      silhouette: 2,
      mimetism: null,
      clusterCount: 1,
      proximityMode: 'unknown',
      respectBudget: true,
    };
    this.saveState();
    this.updateTopbar();
  },

  openGuide(initialTab = 'api') {
    openOnboardingModal(this, { initialTab });
  },

  openExternalUrl(url) {
    openExternalLink(url, this);
  },

  toastTimer: null,
  toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.add('hidden'), 3400);
  },

  /**
   * Lore-authentic Infinity AI persona mapped to active faction matchup & connected BYOK provider.
   */
  getAiPersona() {
    const deployed = isAiConfigured(this.settings);
    const cfg = getActiveProviderConfig(this.settings);
    const effort = cfg.reasoningEffort || 'low';
    const isHighEffort = effort === 'high' || effort === 'max';

    if (!deployed) {
      return {
        id: 'offline',
        deployed: false,
        effort: 'low',
        isHighEffort: false,
        isReasoner: false,
        providerName: L('Local', '本地'),
        name: t('ai.offline'),
        shortLabel: t('ai.offline'),
        pillClass: 'pill-muted',
        icon: '⚡',
        color: '#94a3b8',
        connectVerb: L('running deterministic N5.3 core', '运行本地确定性 N5.3 引擎'),
      };
    }

    const parentOf = (fid) => {
      if (!fid) return null;
      const hit = this.meta?.factions?.find((f) => f.id === Number(fid));
      return hit?.parent ?? Number(fid);
    };
    const myP = parentOf(this.state.myList?.factionId);
    const enP = parentOf(this.state.enemyList?.factionId);
    const provTag = cfg.preset.shortName;

    if (myP === 601) {
      return {
        id: 'ei',
        deployed: true,
        effort,
        isHighEffort,
        isReasoner: isHighEffort,
        providerName: provTag,
        name: L('EI · Aspect', 'EI 进化智脑'),
        shortLabel: isHighEffort ? L('EI · Aspect ✦', 'EI · 智脑 ✦') : L('EI · Aspect', 'EI · 智脑'),
        pillClass: 'pill-ei',
        icon: '🟣',
        color: '#d8b4fe',
        connectVerb: L(`connecting to EI Aspect (${provTag})`, `接入 EI 进化智脑（${provTag}）`),
      };
    }
    if (myP === 501 || myP === 801 || (myP !== 701 && enP === 701)) {
      return {
        id: 'nomad',
        deployed: true,
        effort,
        isHighEffort,
        isReasoner: isHighEffort,
        providerName: provTag,
        name: L('Nomad · Arachne', 'Nomad 蛛网脚本'),
        shortLabel: isHighEffort ? L('Nomad · Arachne ✦', 'Nomad · 蛛网 ✦') : L('Nomad · Arachne', 'Nomad · 蛛网'),
        pillClass: 'pill-nomad',
        icon: '🔻',
        color: '#fca5a5',
        connectVerb: L(`routing Arachne script (${provTag})`, `挂载 Nomad 蛛网脚本（${provTag}）`),
      };
    }
    return {
      id: 'aleph',
      deployed: true,
      effort,
      isHighEffort,
      isReasoner: isHighEffort,
      providerName: provTag,
      name: L('ALEPH · MAYA', 'ALEPH 玛雅网络'),
      shortLabel: isHighEffort ? L('ALEPH · MAYA ✦', 'ALEPH · 玛雅 ✦') : L('ALEPH · MAYA', 'ALEPH · 玛雅'),
      pillClass: 'pill-aleph',
      icon: '🔷',
      color: '#38bdf8',
      connectVerb: L(`linking MAYA uplink (${provTag})`, `接入 ALEPH 玛雅网络（${provTag}）`),
    };
  },

  updateTopbar() {
    const sub = document.getElementById('topbar-sub');
    const pill = document.getElementById('api-status-pill');
    if (sub) {
      const parts = [];
      if (this.state.enemyList) {
        parts.push(`${t('app.enemyPrefix')}: ${this.state.enemyList.factionName}`);
        const oo = this.state.enemyObservedOrders;
        if (oo?.total != null) parts.push(`${oo.total} ${t('app.ordersShort')}`);
        if (oo?.ltOrders != null) parts.push(`${oo.ltOrders} ${t('app.ltShort')}`);
        if (oo?.tacAware != null) parts.push(`${t('app.taShort')} ${oo.tacAware}`);
        if (oo?.impetuous != null) parts.push(`${t('app.impShort')} ${oo.impetuous}`);
      } else {
        parts.push(t('app.noEnemyList'));
      }
      if (this.state.myList) parts.push(`${t('app.myPrefix')}: ${this.state.myList.factionName}`);
      if (this.state.missionName) parts.push(this.state.missionName);
      sub.textContent = parts.join(' · ');
    }
    if (pill) {
      const p = this.getAiPersona();
      pill.textContent = p.shortLabel;
      pill.className = `pill pill-btn ${p.pillClass}`;
      pill.title = p.deployed
        ? L(
            `${p.name} (${p.isHighEffort ? '✦ Deep Analysis' : 'Fast Mode'}) · Click to toggle speed`,
            `${p.name}（${p.isHighEffort ? '✦ 深度推演' : '极速模式'}）· 点击切换速度`
          )
        : t('ai.connectPrompt');
    }
  },

  switchTab(tab) {
    this.activeTab = tab;
    document.querySelectorAll('.nav-btn').forEach((b) => {
      const isAct = b.dataset.tab === tab;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    const mv = document.getElementById('main-view');
    if (mv) mv.scrollTop = 0;
    this.render();
  },

  async render() {
    const container = document.getElementById('main-view');
    if (!container) return;
    this.pendingFilesHandler = null;
    try {
      if (this.activeTab === 'import') {
        renderImportTab(container, this);
      } else if (this.activeTab === 'intel') {
        await renderIntelTab(container, this);
      } else if (this.activeTab === 'query') {
        await renderQueryTab(container, this);
      } else if (this.activeTab === 'rules') {
        renderRulesTab(container, this);
      } else if (this.activeTab === 'settings') {
        renderSettingsTab(container, this);
      }
    } catch (err) {
      container.innerHTML = `<div class="card alert alert-high">Render error: ${err.message}</div>`;
      console.error(err);
    }
  },

  setupPwaServiceWorker() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        const showUpdateBanner = (worker) => {
          const banner = document.getElementById('pwa-update-banner');
          const btn = document.getElementById('btn-pwa-reload');
          if (!banner || !btn || !worker) return;
          banner.classList.remove('hidden');
          btn.onclick = () => {
            worker.postMessage({ type: 'SKIP_WAITING' });
          };
        };
        if (reg.waiting) showUpdateBanner(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdateBanner(nw);
            }
          });
        });
      })
      .catch(() => {});

    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!reloaded) {
        reloaded = true;
        window.location.reload();
      }
    });
  },

  setupGlobalWebShortcuts() {
    // Global drag-and-drop for PDFs / screenshots anywhere on the viewport
    const overlay = document.getElementById('global-drop-overlay');
    let dragDepth = 0;

    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      dragDepth += 1;
      overlay?.classList.remove('hidden');
    });
    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) overlay?.classList.add('hidden');
    });
    window.addEventListener('drop', (e) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      dragDepth = 0;
      overlay?.classList.add('hidden');
      const files = Array.from(e.dataTransfer.files);
      if (this.activeTab !== 'import') {
        this.switchTab('import');
      }
      setTimeout(() => {
        if (typeof this.pendingFilesHandler === 'function') {
          this.pendingFilesHandler(files);
        }
      }, 30);
    });

    // Global Ctrl+V / Cmd+V screenshot image paste
    window.addEventListener('paste', (e) => {
      const items = Array.from(e.clipboardData?.items || []);
      const imgFiles = items
        .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
        .map((it) => it.getAsFile())
        .filter(Boolean);
      if (!imgFiles.length) return;
      e.preventDefault();
      if (this.activeTab !== 'import') {
        this.switchTab('import');
      }
      setTimeout(() => {
        if (typeof this.pendingFilesHandler === 'function') {
          this.pendingFilesHandler(imgFiles);
        }
      }, 30);
    });

    // Keyboard shortcut: "/" focuses active search input
    window.addEventListener('keydown', (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const searchEl =
        document.getElementById('rules-search') ||
        document.getElementById('faction-search-input') ||
        document.getElementById('reveal-search') ||
        document.getElementById('chat-input');
      if (searchEl) {
        e.preventDefault();
        searchEl.focus();
      }
    });
  },

  async init() {
    this.setupPwaServiceWorker();
    this.setupGlobalWebShortcuts();
    this.applyLocaleChrome();
    this.applyTheme(this.theme);

    document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
      const next = this.theme === 'light' ? 'dark' : 'light';
      this.applyTheme(next);
      this.toast(next === 'light' ? t('app.themeToLightToast') : t('app.themeToDarkToast'));
      if (this.activeTab === 'settings') this.render();
    });

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });

    document.getElementById('api-status-pill')?.addEventListener('click', () => {
      if (!isAiConfigured(this.settings)) {
        this.openGuide('api');
        return;
      }
      this.settings.reasoningEffort = this.settings.reasoningEffort === 'high' ? 'low' : 'high';
      this.saveSettings();
      this.updateTopbar();
      const p = this.getAiPersona();
      this.toast(t('ai.switchedToast', { icon: p.icon, name: p.name, mode: p.isHighEffort ? t('ai.deepMode') : t('ai.fastMode') }));
      if (this.activeTab === 'settings' || this.activeTab === 'query') this.render();
    });

    const [meta, rules, its18] = await Promise.all([getMeta(), getRules(this.locale), getIts18(this.locale)]);
    this.meta = meta;
    this.rules = rules;
    this.its18 = its18;
    this.uiState.overrideFactionId = '';

    this.updateTopbar();
    await this.render();
  },
};

app.init().catch((err) => {
  const mv = document.getElementById('main-view');
  if (mv) {
    mv.innerHTML = `<div class="card alert alert-high">Initialization failed: ${err.message}</div>`;
  }
});
