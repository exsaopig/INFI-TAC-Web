/**
 * English (en) locale dictionary for INFI-TAC Global Web.
 * Designed with clean keys so additional locales (es, fr, de, zh) can drop in cleanly.
 */
export const EN_MESSAGES = {
  app: {
    title: 'INFI-TAC · Infinity N5.3 Courtesy List & Marker Solver',
    loading: 'Loading Infinity N5.3 tactical database...',
    noEnemyList: 'No opponent Courtesy List loaded',
    enemyPrefix: 'Enemy',
    myPrefix: 'Mine',
    ordersShort: 'Ord',
    ltShort: 'Lt',
    taShort: 'TA',
    impShort: 'Imp',
    themeDark: 'Dark Tactical',
    themeLight: 'Daylight High-Contrast',
    themeToLightToast: 'Switched to Daylight High-Contrast (bright game store mode)',
    themeToDarkToast: 'Switched to Dark Tactical mode',
    updateReady: 'New INFI-TAC update is ready.',
    updateReload: 'Reload',
    dropTitle: 'Drop Infinity Army PDF or Screenshot',
    dropSub: 'Official English PDFs parse 100% locally in <100ms · Scanned images use your connected Vision AI',
    renderError: 'Render error: {msg}',
    initError: 'Initialization failed: {msg}',
  },
  nav: {
    import: 'Import',
    intel: 'Intel',
    query: 'Solver',
    rules: 'Rules',
    settings: 'Settings',
  },
  ai: {
    offline: 'Offline Core',
    alephName: 'ALEPH · MAYA',
    nomadName: 'Nomad · Arachne',
    eiName: 'EI · Aspect',
    fastMode: 'Fast Mode',
    deepMode: 'Deep Analysis ✦',
    connectPrompt: 'No AI provider connected · Click to configure BYOK',
    switchedToast: '{icon} {name}: switched to {mode}',
  },
  zones: {
    dz: '0–12" Enemy DZ',
    fd4: '12–16" FD +4"',
    fd8: '16–20" FD +8"',
    mid_own: '20–24" Midfield Infil',
    outside_dz: '12–24" Outside DZ',
    enemy_half: '>24" Past Midline',
    any: 'Whole Table',
    airborne: 'Airborne / Flank',
  },
  rules: {
    allCategory: 'All',
    searchPlaceholder: 'Search N5.3 rules, Discover ranges, Minelayer, ITS18 missions...',
  },
};
