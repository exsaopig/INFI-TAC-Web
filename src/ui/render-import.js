/**
 * Tab 1: Web-First Infinity Army Roster Importer
 * (Official English Courtesy PDF [0ms local], Army Code, Plain Text, Drag-and-Drop,
 * Ctrl+V Screenshot Paste, & Multi-API Vision Import for scanned sheets).
 */

import { escapeHtml, splitBilingualUnitName } from './markdown.js';
import { L } from '../i18n/index.js';
import { extractTextFromPdfFile, imageBlobToDataUrl } from '../parsers/pdf-extract.js';
import { parseArmyListInput } from '../parsers/list-parser.js';
import { semanticAlignParsedList } from '../parsers/semantic-aligner.js';
import { importImagesWithAi, importPdfWithAi } from '../parsers/vision-importer.js';
import { callAiChat, isAiConfigured, getActiveProviderConfig } from '../ai/provider-client.js';

export const DEMO_COURTESY_O12 = `ITS18 Tournament · Opponent Courtesy List Demo
O-12
300 PTS

GROUP 1

EPSILON UNIT / MI
MOV CC BS PH WIP ARM BTS VITA S
4-4 16 13 11 13 3 3 1 2
BS Weapons: MULTI Sniper Rifle, Nanopulser, Pistol (PS=7), CC Weapon
Special Skills: Mimetism (-3) · Immunity (Shock) · Climbing Plus
Equipment: Multispectral Visor L2

IOANN BANN, VARANGIAN DOG-WARRIOR / WB
MOV CC BS PH WIP ARM BTS VITA S
6-4 22 11 14 13 2 3 3 2
BS Weapons: Chain Rifle (PS=6), Viral Tactical Bow (+1SD), Smoke Grenades, AP Heavy Pistol (+1B), AP + T2 CC Weapon (PS=4)
Special Skills: Martial Arts L3 · Berserk · Dodge (+5) · Immunity (ARM) · No Cover · Super-Jump · Transmutation (1) · Religious Troop · Impetuous

NIMRODS Wetworks Detachment / MI
MOV CC BS PH WIP ARM BTS VITA S
6-2 16 13 11 13 2 6 1 2
NIMROD FTO
BS Weapons: AP Marksman Rifle, E/M Carbine, Pistol, CC Weapon
Special Skills: Immunity (Shock) · Mimetism (-3) · Stealth · Super-Jump · Terrain (Total) · BS Attack (Shock)
Equipment: Multispectral Visor L2

TEAM SIRIUS / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 14 12 10 13 2 0 1 2
BS Weapons: Boarding Shotgun, Flash Pulse, D-Charges, Pistol, CC Weapon
Special Skills: Forward Deployment (+8") · Mimetism (-3) · Forward Observer

SIRIUSBOT / REM
MOV CC BS PH WIP ARM BTS STR S
6-4 8 8 10 13 0 3 1 3
Special Skills: Peripheral (Synchronized) · Courage · Forward Deployment (+8") · Mimetism (-3)
Equipment: Repeater

ROADBOTS Highway Patrol / REM
MOV CC BS PH WIP ARM BTS STR S
8-4 10 11 11 12 2 3 1 3
BS Weapons: Red Fury, Pistol, PARA CC Weapon (-3)
Special Skills: Remote Presence · Courage · Mimetism (-3) · No Wound Incapacitation · Terrain (Total) · Climbing Plus

Ment Agents, PSID / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 17 12 10 13 1 3 1 2
BS Weapons: Heavy Riotstopper (+2B), Assault Pistol, PARA CC Weapon (-3)
Special Skills: Stealth · Number 2
Equipment: Biometric Visor

RAVENEYE Officers / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 15 11 10 13 1 3 1 2
BS Weapons: Submachine Gun, E/Marat, Flash Pulse, E/M Mine, Pistol, CC Weapon
Special Skills: Immunity (Shock) · Minelayer · Forward Observer
Equipment: Deactivator

VARANGIAN GUARD / WB
MOV CC BS PH WIP ARM BTS VITA S
4-4 23 10 14 13 2 0 1 2
BS Weapons: Submachine Gun, Chain Rifle, Smoke Grenades, Heavy Pistol, AP CC Weapon (PS=6)
Special Skills: Berserk (+3) · Impetuous · No Cover · Dogged · Religious Troop

GROUP 2

GANGBUSTERS, Special Crime Squad / SK
MOV CC BS PH WIP ARM BTS VITA S
4-4 15 12 10 13 1 3 1 2
BS Weapons: Submachine Gun, Madtraps, Pistol, CC Weapon
Special Skills: Mimetism (-3) · Infiltration · Minelayer · Hacker
Equipment: Killer Hacking Device · Multispectral Visor L1

CYBERGHOSTS, Quantronic Intervention Unit / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 14 11 10 14 1 6 1 2
BS Weapons: Combi Rifle, Pitcher, Breaker Pistol, PARA CC Weapon (-3)
Special Skills: Stealth · Hacker
Equipment: Hacking Device Plus

FUZZBOTS / REM
MOV CC BS PH WIP ARM BTS STR S
4-4 13 11 10 13 2 3 1 4
BS Weapons: PARA CC Weapon (-3)
Special Skills: Remote Presence · Courage · Hacker
Equipment: EVO Hacking Device · Baggage

WARCORS, WAR CORRESPONDENTS / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 11 9 11 13 0 0 1 2
BS Weapons: Flash Pulse, Stun Pistol, PARA CC Weapon (-3)
Special Skills: Journalist
Equipment: 360º Visor`;

export const DEMO_COURTESY_HASSASSIN = `ITS18 Tournament · Hidden Threats Demo
Hassassin Bahram
300 PTS

GROUP 1

ASAWIRA Regiment / HI
MOV CC BS PH WIP ARM BTS VITA S
6-2 23 14 14 14 4 9 2 2
BS Weapons: AP Spitfire, Nanopulser, Pistol, DA CC Weapon (PS=5)
Special Skills: Martial Arts L2 · Frenzy · Berserk (+3) · Dodge (+5) · Regeneration · Stealth · Religious Troop

HASSASSIN MUYIBS / MI
MOV CC BS PH WIP ARM BTS VITA S
4-4 18 13 11 14 3 3 1 2
BS Weapons: Heavy Rocket Launcher, D-Charges, Kobra Pistol, CC Weapon
Special Skills: Immunity (BTS) · Number 2 · Religious Troop · Dogged · Tactical Awareness
Equipment: X Visor

HASSASSIN BARID / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 14 12 10 14 1 3 1 2
BS Weapons: Rifle, Pitcher, Breaker Pistol, CC Weapon
Special Skills: Terrain (Desert) · Religious Troop · Hacker
Equipment: Hacking Device

YARA HADDAD, Intel Ops Mutafawiq Officer / MI
MOV CC BS PH WIP ARM BTS VITA S
4-4 16 13 11 14 2 3 1 2
BS Weapons: AP Marksman Rifle, Nanopulser, Heavy Pistol (+1B), CC Weapon
Special Skills: BS Attack (Continous Damage) · Immunity (ARM) · Religious Troop
Equipment: Multispectral Visor L2

GHULAM Infantry / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 14 11 10 14 1 0 1 2
BS Weapons: Rifle, Light Shotgun, Pistol, CC Weapon
Special Skills: Terrain (Desert)

GHULAM Infantry / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 14 11 10 14 1 0 1 2
BS Weapons: Rifle, Light Shotgun, Pistol, CC Weapon
Special Skills: Terrain (Desert) · Doctor (+3)
Equipment: MediKit

GHULAM Infantry / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 14 11 10 14 1 0 1 2
BS Weapons: Rifle, Light Shotgun, Pistol, CC Weapon
Special Skills: Terrain (Desert)

GROUP 2

RAFIQ REMOTES / REM
MOV CC BS PH WIP ARM BTS STR S
6-4 13 11 10 13 0 3 1 3
RAFIQ REMOTE FTO
BS Weapons: Red Fury, Flash Pulse, PARA CC Weapon (-3)
Special Skills: Courage · Forward Observer · Remote Presence · Sensor
Equipment: Deactivator · Repeater

FANOUS REMOTES / REM
MOV CC BS PH WIP ARM BTS STR S
6-6 13 8 11 13 0 3 1 3
BS Weapons: Flash Pulse, PARA CC Weapon (-3)
Special Skills: Courage · Mimetism (-3) · Remote Presence
Equipment: Repeater

GHAZI MUTTAWI'AH / LI
MOV CC BS PH WIP ARM BTS VITA S
4-4 14 11 12 15 0 0 1 2
BS Weapons: Chain Rifle, Jammer, Pistol, CC Weapon
Special Skills: Courage · Dogged · Impetuous · No Cover`;

function matchBadge(entry) {
  if (entry.matchMethod === 'army_code') return '<span class="tag tag-green">Army Code</span>';
  if (entry.matchMethod === 'stat_plus_ai') return '<span class="tag tag-green">AI Verified</span>';
  if (entry.matchMethod === 'deepseek_vision' || entry.matchMethod === 'ai_vision') return '<span class="tag tag-cyan">Vision AI</span>';
  if (entry.matchMethod === 'deepseek_semantic') return '<span class="tag tag-cyan">AI Aligned</span>';
  if (entry.matchMethod === 'stat_fingerprint' || entry.matchMethod === 'stat_near') {
    return '<span class="tag tag-green">Stat Match</span>';
  }
  if (entry.matchMethod === 'peripheral_fingerprint') {
    return '<span class="tag">Companion</span>';
  }
  if (entry.matched) return '<span class="tag tag-cyan">Name Match</span>';
  return '<span class="tag tag-amber">Unmatched</span>';
}

export function renderImportTab(container, app) {
  const { meta, its18, state, uiState, settings } = app;
  const side = uiState.importSide || 'enemy';
  const currentList = side === 'enemy' ? state.enemyList : state.myList;
  const draftText = side === 'enemy' ? uiState.enemyDraft : uiState.myDraft;
  const aiReady = isAiConfigured(settings);
  const aiCfg = getActiveProviderConfig(settings);

  const factionOpts = (meta?.factions || [])
    .map((f) => {
      const selected = Number(uiState.overrideFactionId) === f.id ? 'selected' : '';
      return `<option value="${f.id}" ${selected}>${escapeHtml(f.name)}${f.isLegacy ? ' [Legacy]' : ''}</option>`;
    })
    .join('');

  const missionOpts = (its18?.missions || [])
    .map((m) => {
      const selected = state.missionName === m.name ? 'selected' : '';
      return `<option value="${escapeHtml(m.name)}" ${selected}>${escapeHtml(m.name)}${m.isNew ? ' (NEW)' : ''}</option>`;
    })
    .join('');

  const visibleEntries = (currentList?.entries || []).filter((e) => !e.isPeripheralCompanion);
  const matchedCount = visibleEntries.filter((e) => e.matched).length;
  const needAiRefineCount = visibleEntries.filter((e) => !e.matched || e.optionAmbiguous).length;

  const renderUnitRow = (e, idx) => {
    const flags = [];
    if (e.isRevealedLt) flags.push('<span class="tag tag-red">Explicit Lt</span>');
    if (e.flags?.camo) flags.push('<span class="tag tag-amber">Camo</span>');
    if (e.flags?.fdInches) flags.push(`<span class="tag tag-cyan">FD+${e.flags.fdInches}"</span>`);
    if (e.flags?.infiltration) flags.push('<span class="tag tag-cyan">Infil</span>');
    if (e.flags?.minelayer) flags.push('<span class="tag tag-amber">Minelayer</span>');
    if (e.flags?.hiddenDeploy) flags.push('<span class="tag tag-red">HD</span>');
    if (e.flags?.combatJump || e.flags?.parachutist) flags.push('<span class="tag tag-amber">AD</span>');
    if (e.flags?.msv) flags.push(`<span class="tag tag-green">MSV${e.flags.msv}</span>`);
    if (e.flags?.nco) flags.push('<span class="tag tag-cyan">NCO</span>');

    const { primary } = splitBilingualUnitName(e.unitName, e.zhLabel);

    return `
      <div class="unit-item">
        <div class="row-between" style="align-items:flex-start">
          <div style="min-width:0; flex:1">
            <div class="unit-name">${escapeHtml(primary)}</div>
          </div>
          <div class="row" style="gap:5px; flex-shrink:0">
            ${matchBadge(e)}
            <button class="btn btn-xs btn-ghost" data-del-entry="${idx}" title="Remove entry" aria-label="Remove entry">✕</button>
          </div>
        </div>
        <div class="unit-meta">
          ${
            e.isPeripheralCompanion
              ? '<span style="color:var(--text-dim)">Peripheral (Synchronized) · 0 PT</span>'
              : `<strong style="color:var(--text-strong)">${e.pts} PT · ${e.swc} SWC</strong>`
          }${e.stats?.s != null ? ` · S${e.stats.s}` : ''}
        </div>
        ${
          e.weapons?.length
            ? `<div class="unit-weapons">${escapeHtml(e.weapons.slice(0, 4).join(' · '))}</div>`
            : ''
        }
        ${flags.length ? `<div class="tag-row">${flags.join('')}</div>` : ''}
      </div>
    `;
  };

  let entriesHtml = '';
  if (currentList?.entries?.length) {
    const groupsMap = new Map();
    currentList.entries.forEach((e, idx) => {
      const gno = e.groupNo || 1;
      if (!groupsMap.has(gno)) groupsMap.set(gno, []);
      groupsMap.get(gno).push({ entry: e, idx });
    });
    const cgByNo = new Map((currentList.combatGroups || []).map((g) => [g.groupNo, g]));
    const sortedGroupNos = [...groupsMap.keys()].sort((a, b) => a - b);

    entriesHtml = sortedGroupNos
      .map((gno) => {
        const items = groupsMap.get(gno);
        const cg = cgByNo.get(gno);
        const visCnt = cg?.visibleCount ?? items.filter((x) => !x.entry.isPeripheralCompanion).length;
        const ordTot = cg?.declaredOrderTotal;
        const gap = ordTot != null ? Math.max(0, ordTot - visCnt) : 0;
        const groupStat =
          ordTot != null
            ? `${visCnt} visible / ${ordTot} ord${gap > 0 ? ` · ${gap} hidden` : ''}`
            : `${visCnt} visible`;
        return `
          <div class="group-divider">
            <span>Combat Group ${gno}</span>
            <span class="${gap > 0 ? 'pill pill-amber' : 'pill pill-muted'}">${escapeHtml(groupStat)}</span>
          </div>
          <div>${items.map((x) => renderUnitRow(x.entry, x.idx)).join('')}</div>
        `;
      })
      .join('');
  }

  container.innerHTML = `
    ${
      !state.enemyList
        ? `<div class="guide-banner">
            <div class="guide-banner-body">
              <div style="font-weight:800; color:var(--text-strong)">${L('100% Free Deterministic N5.3 Core — Try in 1 Click', '100% 免费离线 N5.3 确定性引擎 — 一键体验')}</div>
              <div class="guide-banner-sub">${L('Load a sample ITS18 Courtesy List immediately — zero login, zero API key required.', '无需登录、无需 API Key，立即载入 ITS18 暗表样例体验全套暗表反推与排雷。')}</div>
            </div>
            <div class="guide-banner-actions">
              <button id="btn-demo-o12" type="button" class="btn btn-sm btn-primary">${L('Demo: O-12', '样例：O-12')}</button>
              <button id="btn-demo-hb" type="button" class="btn btn-sm btn-tinted">${L('Demo: Hassassin', '样例：刺客团')}</button>
              <button id="btn-banner-usage" type="button" class="btn btn-sm">${L('Guide', '指南')}</button>
            </div>
          </div>`
        : !aiReady
          ? `<div class="guide-banner">
              <div class="guide-banner-body">
                <div style="font-weight:800; color:var(--text-strong)">${L('Offline Core Active · Optional BYOK AI Available', '离线引擎已就绪 · 可选接入多厂商 BYOK AI')}</div>
                <div class="guide-banner-sub">${L('Connect Gemini (Free Tier), OpenRouter, OpenAI, Claude, or DeepSeek for natural-language Q&A & photo import.', '可选接入 Gemini（免费额度）、OpenRouter、OpenAI、Claude 或 DeepSeek 解锁自然语言推演与识图导入。')}</div>
              </div>
              <div class="guide-banner-actions">
                <button id="btn-banner-api" type="button" class="btn btn-sm btn-tinted">${L('Connect AI', '接入 AI')}</button>
                <button id="btn-banner-usage" type="button" class="btn btn-sm">${L('Guide', '指南')}</button>
              </div>
            </div>`
          : ''
    }

    <div class="seg-bar">
      <button class="seg-btn ${side === 'enemy' ? 'active' : ''}" data-side="enemy">
        ${L('Opponent Courtesy List', '敌方暗表 / 对手军表')}${state.enemyList ? ` · ${escapeHtml(state.enemyList.factionName)}` : ''}
      </button>
      <button class="seg-btn ${side === 'my' ? 'active' : ''}" data-side="my">
        ${L('My Army List', '己方军表')}${state.myList ? ` · ${escapeHtml(state.myList.factionName)}` : ''}
      </button>
    </div>

    <div class="desktop-grid-2">
      <div class="card card-tight">
        <div class="card-title" style="margin-bottom:8px">
          <span>${
            currentList
              ? side === 'enemy'
                ? L('Replace Opponent Roster', '换表 / 重新导入敌方')
                : L('Replace My Roster', '换表 / 重新导入己方')
              : side === 'enemy'
                ? L('Import Opponent Courtesy / Full List', '导入敌方暗表 / 明表')
                : L('Import My Army List', '导入己方军表')
          }</span>
          <div class="row" style="gap:6px">
            ${side === 'enemy' && state.enemyList ? `<button id="btn-next-round" class="btn btn-sm" title="${L('Clear opponent list & chat, keep my roster', '清空敌方暗表与对话，保留己方军表')}">${L('Next Round', '下一轮')}</button>` : ''}
          </div>
        </div>

        <label id="pdf-dropzone" class="pdf-drop ${currentList ? 'pdf-drop-compact' : ''}" for="pdf-file-input">
          <div class="pdf-drop-title">
            ${L('Drop or Pick Infinity Army PDF / Screenshot (or Ctrl+V Image)', '点此或拖入 Infinity Army PDF / 截图（支持 Ctrl+V 粘贴）')}
          </div>
          <div class="pdf-drop-sub" id="pdf-drop-status">
            ${
              uiState.ocrStatus
                ? `⏳ ${escapeHtml(uiState.ocrStatus)}`
                : aiReady && aiCfg.supportsVision
                  ? L(
                      `Official PDFs parse locally in <100ms · Scanned sheets & photos use ${escapeHtml(aiCfg.preset.shortName)} Vision`,
                      `官方文字 PDF 本地毫秒解析 · 扫描版与截图使用 ${escapeHtml(aiCfg.preset.shortName)} 视觉模型对齐`
                    )
                  : L(
                      'Official English Army PDFs parse 100% locally offline · Connect a Vision AI key for photos/screenshots',
                      '官方文字 PDF 100% 本地离线解析 · 接入支持识图的 AI 后可识别拍照/微信截图'
                    )
            }
          </div>
          <input id="pdf-file-input" type="file" accept=".pdf,application/pdf,image/*,.txt" multiple class="hidden" />
        </label>

        <details id="import-manual-drawer" ${!currentList ? 'open' : ''}>
          <summary>${
            currentList
              ? L('Paste Army Code / Text / Change Faction & Mission', '展开：粘贴 Army Code / 文本 / 改阵营与任务')
              : L('Paste Army Code, Courtesy Text, or Select Faction & ITS18 Mission', '粘贴 Army Code、暗表/明表文本，或直接选阵营与 ITS18 任务')
          }</summary>
          <div style="margin-top:10px">
            <div class="grid-2" style="margin-bottom:8px">
              <div>
                <div class="section-label" style="margin-top:0">${L('Faction / Sectorial (Auto)', '阵营 / 分队（自动识别）')}</div>
                <select id="faction-override" class="select">
                  <option value="">${L('Auto-detect (All 45 Armies)', '自动识别（全 45 阵营）')}</option>
                  ${factionOpts}
                </select>
              </div>
              <div>
                <div class="section-label" style="margin-top:0">${L('Points Cap', '对局上限')}</div>
                <select id="pts-override" class="select">
                  <option value="300" ${Number(uiState.maxPointsOverride || 300) === 300 ? 'selected' : ''}>300 PTS / 6 SWC</option>
                  <option value="200" ${Number(uiState.maxPointsOverride) === 200 ? 'selected' : ''}>200 PTS / 4 SWC</option>
                  <option value="150" ${Number(uiState.maxPointsOverride) === 150 ? 'selected' : ''}>150 PTS / 3 SWC</option>
                  <option value="400" ${Number(uiState.maxPointsOverride) === 400 ? 'selected' : ''}>400 PTS / 8 SWC</option>
                </select>
              </div>
            </div>

            <div class="section-label" style="margin-top:0">${L('ITS Season 18 Mission (Optional)', 'ITS Season 18 任务（可选）')}</div>
            <select id="mission-select" class="select" style="margin-bottom:8px">
              <option value="">${L('-- Any Mission (General Deduction) --', '-- 不限任务（通用推演）--')}</option>
              ${missionOpts}
            </select>

            <textarea id="list-textarea" class="textarea" placeholder="${L(
              'Paste directly here:\n• Official Corvus Belli Army Code\n• Copied Courtesy List or Full List text from Infinity Army\n• Rough shorthand: Hassassin Bahram 300pts, Asawira Spitfire, Barid Hacker, 3x Ghulam, Rafiq Red Fury',
              '直接粘贴到这里：\n• 官方 Infinity Army Code\n• 官方复制的英文暗表 / 明表文本\n• 手打简写：Hassassin Bahram 300pts, Asawira Spitfire, Barid Hacker, 3x Ghulam'
            )}">${escapeHtml(draftText || '')}</textarea>

            <div class="row" style="margin-top:8px">
              <button id="btn-parse-list" class="btn btn-primary" style="flex:1">${L('Parse & Load', '解析并载入')}</button>
              <button id="btn-ai-clean" class="btn" title="${L('Use connected AI to normalize messy shorthand before parsing', '用已连接的 AI 规整凌乱手打文本后再解析')}">${L('AI Clean', 'AI 规整')}</button>
              <button id="btn-clear-draft" class="btn btn-ghost">${L('Clear', '清空')}</button>
            </div>
          </div>
        </details>
      </div>

      ${
        currentList
          ? `<div class="card">
              <div class="card-title">
                <span>${escapeHtml(currentList.factionName)} · ${currentList.listType === 'courtesy' ? L('Courtesy List', '暗表') : L('Full Roster', '明表')}</span>
                <span class="pill ${matchedCount === visibleEntries.length ? 'pill-green' : 'pill-amber'}">${L('Matched', '已匹配')} ${matchedCount}/${visibleEntries.length}</span>
              </div>

              <div class="grid-2" style="margin-bottom:10px">
                <div class="metric-box">
                  <div class="metric-val" style="font-size:17px">${currentList.estimatedVisiblePoints ?? currentList.declaredPoints} <span style="font-size:12px; font-weight:600; color:var(--text-dim)">/ ${currentList.maxPoints}</span></div>
                  <div class="metric-lbl">${L('Est. Visible PTS', '明面估算分值')}</div>
                </div>
                <div class="metric-box">
                  <div class="metric-val" style="font-size:17px">${currentList.estimatedVisibleSwc ?? currentList.declaredSwc} <span style="font-size:12px; font-weight:600; color:var(--text-dim)">/ ${currentList.maxSwc}</span></div>
                  <div class="metric-lbl">${L('Est. Visible SWC', '明面估算 SWC')}</div>
                </div>
              </div>

              <div class="row" style="margin-bottom:10px">
                <button id="btn-goto-intel" class="btn btn-primary" style="flex:1">${L('Open Intel & Lt Audit', '查看情报与尉官排查')}</button>
                <button id="btn-goto-query" class="btn btn-tinted" style="flex:1">${L('Open Marker Solver', '去排雷 / 查标')}</button>
              </div>
              ${
                needAiRefineCount > 0 && aiReady
                  ? `<button id="btn-semantic-refine" class="btn btn-sm btn-block" style="margin-bottom:10px">${L(`AI-Align ${needAiRefineCount} Ambiguous Loadout(s)`, `AI 语义精校 ${needAiRefineCount} 个存疑配置`)}</button>`
                  : ''
              }
              ${
                currentList.warnings?.length
                  ? `<div class="alert alert-warn" style="margin-bottom:10px">${currentList.warnings.map((w) => escapeHtml(w)).join('<br>')}</div>`
                  : ''
              }
              <div>${entriesHtml}</div>
            </div>`
          : `<div class="card card-tight">
              <div class="card-title"><span>${L('Quick Tips', '快捷提示')}</span><span class="pill pill-cyan">${L('Zero-Friction', '零门槛')}</span></div>
              <div class="text-body">
                • <strong>${L('No roster handy?', '手头暂时没军表？')}</strong> ${L('Pick any opponent faction above and click <strong>Parse & Load</strong> to jump straight into the 1-Tap Camo/Mine Marker Solver.', '在上方直接选定任意对手阵营点「解析并载入」，即可直接进入一键排雷器。')}<br><br>
                • <strong>${L('Desktop / TTS Players:', '桌面 / TTS 玩家：')}</strong> ${L('Drag and drop an Infinity Army PDF anywhere onto this window, or press <code>Ctrl+V</code> / <code>Cmd+V</code> to paste a screenshot directly.', '直接把官方 PDF 拖到窗口任意处，或按 <code>Ctrl+V</code> / <code>Cmd+V</code> 直接粘贴截图导入。')}<br><br>
                • <strong>${L('100% Private:', '100% 本地隐私：')}</strong> ${L('All roster math runs locally inside your browser. Zero tracking, zero server uploads.', '所有军表解析与分数推演全在本地浏览器运行，零上传、零追踪。')}
              </div>
            </div>`
      }
    </div>
  `;

  container.querySelector('#btn-banner-api')?.addEventListener('click', () => app.openGuide('api'));
  container.querySelector('#btn-banner-usage')?.addEventListener('click', () => app.openGuide('usage'));

  container.querySelectorAll('[data-side]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.importSide = btn.dataset.side;
      uiState.overrideFactionId = '';
      app.render();
    });
  });

  const missionSel = container.querySelector('#mission-select');
  missionSel?.addEventListener('change', () => {
    state.missionName = missionSel.value;
    app.saveState();
    app.updateTopbar();
  });

  const factionSel = container.querySelector('#faction-override');
  factionSel?.addEventListener('change', () => {
    uiState.overrideFactionId = factionSel.value;
  });

  const ptsSel = container.querySelector('#pts-override');
  ptsSel?.addEventListener('change', () => {
    uiState.maxPointsOverride = Number(ptsSel.value);
  });

  const textarea = container.querySelector('#list-textarea');
  textarea?.addEventListener('input', () => {
    if (side === 'enemy') uiState.enemyDraft = textarea.value;
    else uiState.myDraft = textarea.value;
  });

  const commitParsedList = (parsed, rawDraftText, modeTag = '') => {
    if (side === 'enemy') {
      app.startNewEnemyMatch(parsed, rawDraftText);
    } else {
      state.myList = parsed;
      uiState.myDraft = rawDraftText;
      uiState.overrideFactionId = '';
      app.saveState();
      app.updateTopbar();
    }
    const vis = parsed.entries.filter((e) => !e.isPeripheralCompanion);
    const okCnt = vis.filter((e) => e.matched).length;
    const prefix = modeTag ? `${modeTag} · ` : '';
    app.toast(
      side === 'enemy'
        ? `${prefix}Loaded enemy Courtesy List: ${parsed.factionName} (${okCnt}/${vis.length} matched)`
        : `${prefix}Loaded your list: ${parsed.factionName} (${okCnt}/${vis.length} matched)`
    );
    app.render();
  };

  const updateImportStatus = (msg) => {
    uiState.ocrStatus = msg || '';
    const subEl = document.getElementById('pdf-drop-status');
    if (subEl) {
      subEl.textContent = uiState.ocrStatus
        ? `⏳ ${uiState.ocrStatus}`
        : aiReady && aiCfg.supportsVision
          ? `Official PDFs parse locally in <100ms · Scanned sheets & photos use ${aiCfg.preset.shortName} Vision`
          : 'Official English Army PDFs parse 100% locally offline · Connect a Vision AI key for photos/screenshots';
    }
  };

  const runParse = async (text, sourceType = 'text', { allowAutoSemantic = true } = {}) => {
    try {
      let parsed = await parseArmyListInput(text, {
        factionId: uiState.overrideFactionId || null,
        maxPointsOverride: Number(uiState.maxPointsOverride || 300),
        sourceType,
      });

      const visPre = parsed.entries.filter((e) => !e.isPeripheralCompanion);
      const matchRatio = visPre.length ? visPre.filter((e) => e.matched).length / visPre.length : 0;
      if (allowAutoSemantic && aiReady && (!parsed.factionId || (matchRatio < 0.5 && sourceType === 'text'))) {
        updateImportStatus(`${aiCfg.preset.shortName} is normalizing rough shorthand...`);
        try {
          const aiNorm = await callAiChat({
            settings,
            tier: 'none',
            temperature: 0,
            maxTokens: 1200,
            messages: [
              {
                role: 'system',
                content:
                  'You are an Infinity N5.3 roster normalizer. Reformat rough/shorthand army text cleanly: Line 1 = official English faction/sectorial name, Line 2 = cap like "300 PTS", then "GROUP 1" / "GROUP 2" sections with one official English unit name + weapon/option per line (use "2x Unit Name" for duplicates). Ignore weapon charts. Output ONLY the cleaned list text.',
              },
              { role: 'user', content: text },
            ],
          });
          const cleaned = (aiNorm.message.content || '').trim();
          if (cleaned) {
            parsed = await parseArmyListInput(cleaned, {
              factionId: uiState.overrideFactionId || null,
              maxPointsOverride: Number(uiState.maxPointsOverride || 300),
              sourceType: 'ai_semantic_import',
            });
          }
        } catch (e) {
          console.warn('Auto AI text normalize skipped:', e.message);
        } finally {
          updateImportStatus('');
        }
      }

      const needRefine = parsed.entries.some(
        (e) => !e.isPeripheralCompanion && (!e.matched || (e.optionAmbiguous && !e.ptsVisibleInSource))
      );
      if (allowAutoSemantic && aiReady && parsed.factionId && needRefine) {
        updateImportStatus(`${aiCfg.preset.shortName} is aligning ambiguous loadouts...`);
        try {
          await semanticAlignParsedList(parsed, settings);
        } catch (aiErr) {
          console.warn('Semantic align skipped:', aiErr.message);
        } finally {
          updateImportStatus('');
        }
      }

      commitParsedList(parsed, text);
    } catch (err) {
      updateImportStatus('');
      app.toast(`Parse failed: ${err.message}`);
    }
  };

  const handleBrowserFiles = async (fileList) => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;

    const pdfFile = files.find((f) => (f.name || '').toLowerCase().endsWith('.pdf') || (f.type || '').includes('pdf'));
    const txtFile = files.find((f) => (f.name || '').toLowerCase().endsWith('.txt') || (f.type || '').startsWith('text/'));
    const imgFiles = files.filter((f) => (f.type || '').startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(f.name || ''));

    try {
      if (txtFile && !pdfFile && !imgFiles.length) {
        updateImportStatus(`Reading ${txtFile.name}...`);
        const txt = await txtFile.text();
        updateImportStatus('');
        await runParse(txt, 'txt_file');
        return;
      }

      // Web-First PDF strategy: Try 0-cost local pdf.js text extraction FIRST (100% instant for official English Army PDFs!),
      // and automatically escalate to connected Vision AI ONLY if scanned / image-only / low text yield!
      if (pdfFile) {
        updateImportStatus(`Extracting ${pdfFile.name} locally...`);
        let localRes = null;
        try {
          localRes = await extractTextFromPdfFile(pdfFile);
        } catch (err) {
          console.warn('Local pdf.js extraction failed:', err.message);
        }

        if (localRes && !localRes.isScanned && (localRes.text || '').trim().length >= 30) {
          updateImportStatus('');
          await runParse(localRes.text, 'pdf', { allowAutoSemantic: aiReady });
          return;
        }

        // Scanned / image-only PDF -> escalate to connected Vision AI
        if (aiReady && aiCfg.supportsVision) {
          const res = await importPdfWithAi({
            pdfBlob: pdfFile,
            fileName: pdfFile.name,
            settings,
            overrideFactionId: uiState.overrideFactionId || null,
            maxPointsOverride: Number(uiState.maxPointsOverride || 300),
            onProgress: updateImportStatus,
          });
          updateImportStatus('');
          const tag = res.usedMode === 'army_code' ? 'Army Code' : `${aiCfg.preset.shortName} Vision`;
          commitParsedList(res.parsed, res.canonicalText, tag);
          return;
        }

        updateImportStatus('');
        app.toast('This PDF appears to be scanned/image-only. Connect a Vision AI provider (e.g. Gemini Free Tier) in Settings to parse scanned PDFs.');
        app.render();
        return;
      }

      if (imgFiles.length) {
        if (!aiReady || !aiCfg.supportsVision) {
          updateImportStatus('');
          app.toast('Connect a Vision-capable AI provider (e.g. Gemini Free Tier, OpenRouter, OpenAI, or Claude) in Settings to import screenshots.');
          app.openGuide('api');
          return;
        }
        updateImportStatus(`Preparing ${imgFiles.length} image(s)...`);
        const dataUrls = [];
        for (let i = 0; i < Math.min(imgFiles.length, 8); i++) {
          const durl = await imageBlobToDataUrl(imgFiles[i], { maxDim: 2048, quality: 0.88 });
          if (durl) dataUrls.push(durl);
        }
        const res = await importImagesWithAi({
          imageDataUrls: dataUrls,
          fileName: imgFiles.map((f) => f.name || 'image.jpg').join(', '),
          settings,
          overrideFactionId: uiState.overrideFactionId || null,
          maxPointsOverride: Number(uiState.maxPointsOverride || 300),
          onProgress: updateImportStatus,
        });
        updateImportStatus('');
        const tag = res.usedMode === 'army_code' ? 'Army Code' : `${aiCfg.preset.shortName} Vision`;
        commitParsedList(res.parsed, res.canonicalText, tag);
      }
    } catch (err) {
      updateImportStatus('');
      app.toast(`Import failed: ${err.message}`);
      app.render();
    }
  };

  // Expose file handler for global Drag-and-Drop and Ctrl+V paste
  app.pendingFilesHandler = handleBrowserFiles;

  const fileInput = container.querySelector('#pdf-file-input');
  const dropzone = container.querySelector('#pdf-dropzone');
  fileInput?.addEventListener('change', () => {
    const files = fileInput.files ? Array.from(fileInput.files) : [];
    fileInput.value = '';
    handleBrowserFiles(files);
  });
  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    handleBrowserFiles(e.dataTransfer?.files);
  });

  container.querySelector('#btn-demo-o12')?.addEventListener('click', () => {
    uiState.importSide = 'enemy';
    uiState.enemyDraft = DEMO_COURTESY_O12;
    uiState.overrideFactionId = '';
    runParse(DEMO_COURTESY_O12, 'pdf_demo', { allowAutoSemantic: false });
  });

  container.querySelector('#btn-demo-hb')?.addEventListener('click', () => {
    uiState.importSide = 'enemy';
    uiState.enemyDraft = DEMO_COURTESY_HASSASSIN;
    uiState.overrideFactionId = '';
    runParse(DEMO_COURTESY_HASSASSIN, 'pdf_demo', { allowAutoSemantic: false });
  });

  container.querySelector('#btn-clear-draft')?.addEventListener('click', () => {
    if (side === 'enemy') uiState.enemyDraft = '';
    else uiState.myDraft = '';
    if (textarea) {
      textarea.value = '';
      textarea.focus();
    }
  });

  container.querySelector('#btn-parse-list')?.addEventListener('click', () => {
    const val = (textarea?.value || '').trim();
    if (!val && uiState.overrideFactionId) {
      const fm = meta.factions.find((f) => f.id === Number(uiState.overrideFactionId));
      if (fm) {
        runParse(`${fm.name}\n${uiState.maxPointsOverride || 300} PTS`, 'faction_only', { allowAutoSemantic: false });
        return;
      }
    }
    runParse(val, 'text');
  });

  container.querySelector('#btn-next-round')?.addEventListener('click', () => {
    app.startNewEnemyMatch(null, '');
    app.toast('Cleared opponent Courtesy List & chat; your own army list is preserved.');
    app.render();
  });

  container.querySelector('#btn-semantic-refine')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Aligning loadouts...';
    try {
      const { updatedCount } = await semanticAlignParsedList(currentList, settings, { forceAll: false });
      app.saveState();
      app.toast(`Aligned ${updatedCount} profile(s) against N5.3 database.`);
      app.render();
    } catch (err) {
      app.toast(`Alignment failed: ${err.message}`);
      btn.disabled = false;
      btn.textContent = 'Retry AI Loadout Alignment';
    }
  });

  container.querySelector('#btn-ai-clean')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const raw = (textarea?.value || '').trim();
    if (!raw) {
      app.toast('Paste rough roster text first.');
      return;
    }
    if (!aiReady) {
      app.toast('Connect an AI provider in Settings to use AI Clean.');
      app.openGuide('api');
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Cleaning...';
    try {
      const res = await callAiChat({
        settings,
        tier: 'none',
        temperature: 0,
        maxTokens: 1200,
        messages: [
          {
            role: 'system',
            content:
              'You are an Infinity N5.3 roster normalizer. Reformat rough roster text cleanly: Line 1 = official English faction/sectorial name, Line 2 = cap like "300 PTS", then "GROUP 1" / "GROUP 2" sections with one official English unit name + weapon/option per line (use "2x Unit Name" for duplicates). Ignore weapon charts. Output ONLY the cleaned text.',
          },
          { role: 'user', content: raw },
        ],
      });
      const cleaned = (res.message.content || '').trim();
      if (cleaned) await runParse(cleaned, 'ai_cleaned');
    } catch (err) {
      app.toast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'AI Clean';
    }
  });

  container.querySelectorAll('[data-del-entry]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.delEntry);
      if (currentList && currentList.entries[idx]) {
        currentList.entries.splice(idx, 1);
        app.saveState();
        app.render();
      }
    });
  });

  container.querySelector('#btn-goto-intel')?.addEventListener('click', () => {
    uiState.intelMode = side === 'my' ? 'self_audit' : 'enemy';
    app.switchTab('intel');
  });
  container.querySelector('#btn-goto-query')?.addEventListener('click', () => {
    uiState.querySubTab = 'filter';
    app.switchTab('query');
  });
}
