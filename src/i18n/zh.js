/**
 * Simplified Chinese (zh) locale dictionary for INFI-TAC Global Web.
 * Loaded on demand alongside English (en); default locale remains 'en'.
 */
export const ZH_MESSAGES = {
  app: {
    title: 'INFI-TAC · Infinity N5.3 暗表反推与排雷助手',
    loading: '正在加载 Infinity N5.3 战术数据库...',
    noEnemyList: '尚未导入对手暗表',
    enemyPrefix: '敌方',
    myPrefix: '己方',
    ordersShort: '令',
    ltShort: '尉官令',
    taShort: 'TA',
    impShort: '鲁莽',
    themeDark: '深色战术模式',
    themeLight: '日光高对比模式',
    themeToLightToast: '已切换为日光高对比（亮光牌桌模式）',
    themeToDarkToast: '已切换为深色战术模式',
    updateReady: 'INFI-TAC 有新版本可用。',
    updateReload: '立即刷新',
    dropTitle: '松手即可导入 Infinity 军表 PDF / 截图',
    dropSub: '官方文字 PDF 100% 本地毫秒解析，扫描图由已连接的视觉 AI 对齐',
    renderError: '渲染失败：{msg}',
    initError: '初始化失败：{msg}',
  },
  nav: {
    import: '导入',
    intel: '情报',
    query: '排雷',
    rules: '规则',
    settings: '设置',
  },
  ai: {
    offline: '离线引擎',
    alephName: 'ALEPH · MAYA',
    nomadName: '游牧 · Arachne',
    eiName: 'EI · Aspect',
    fastMode: '极速模式',
    deepMode: '深度推演 ✦',
    connectPrompt: '离线确定性引擎已就绪 · 点击可选接入 BYOK AI',
    switchedToast: '{icon} {name}：已切换为 {mode}',
  },
  zones: {
    dz: '0–12" 敌方部署区',
    fd4: '12–16" 前布 +4"',
    fd8: '16–20" 前布 +8"',
    mid_own: '20–24" 敌方半场渗透',
    outside_dz: '12–24" 部署区外全域',
    enemy_half: '>24" 过中线渗透',
    any: '全图不限区域',
    airborne: '空降 / 边线伞降',
  },
  rules: {
    allCategory: '全部',
    searchPlaceholder: '按 / 搜索：Discover、布雷、HoloMask、Double Bind、N5.3 改动...',
  },
};
