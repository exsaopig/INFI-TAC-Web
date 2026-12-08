/**
 * Infinity N5.3 + ITS Season 18 local data loader (Global Web Edition).
 * Works identically in browser PWA (fetch + SW offline cache) and Node.js tests.
 */

import { getLocale } from '../i18n/index.js';

const cache = {
  meta: null,
  rules: {},
  its18: {},
  glossary: null,
  fpIndex: null,
  factions: new Map(),
};

async function loadJson(relPath) {
  if (typeof window === 'undefined' && typeof process !== 'undefined') {
    const { readFile } = await import('node:fs/promises');
    const url = new URL(`../../${relPath}`, import.meta.url);
    const txt = await readFile(url, 'utf-8');
    return JSON.parse(txt);
  }
  const resp = await fetch(`./${relPath}`);
  if (!resp.ok) {
    throw new Error(`Failed to load ${relPath}: HTTP ${resp.status}`);
  }
  return resp.json();
}

export async function getMeta() {
  if (!cache.meta) {
    cache.meta = await loadJson('data/meta.json');
  }
  return cache.meta;
}

export async function getRules(locale = getLocale()) {
  const lang = locale === 'zh' ? 'zh' : 'en';
  if (!cache.rules[lang]) {
    cache.rules[lang] = await loadJson(lang === 'zh' ? 'data/rules_n5.zh.json' : 'data/rules_n5.en.json');
  }
  return cache.rules[lang];
}

export async function getIts18(locale = getLocale()) {
  const lang = locale === 'zh' ? 'zh' : 'en';
  if (!cache.its18[lang]) {
    cache.its18[lang] = await loadJson(lang === 'zh' ? 'data/its18_missions.zh.json' : 'data/its18_missions.en.json');
  }
  return cache.its18[lang];
}

export async function getGlossary() {
  if (!cache.glossary) {
    try {
      cache.glossary = await loadJson('data/glossary_zh.json');
    } catch {
      cache.glossary = { weapons: {}, skills: {}, equip: {}, factions: {} };
    }
  }
  return cache.glossary;
}

export async function getFpIndex() {
  if (!cache.fpIndex) {
    cache.fpIndex = await loadJson('data/fp_index.json');
  }
  return cache.fpIndex;
}

export async function getFactionData(factionId) {
  const id = Number(factionId);
  if (!Number.isFinite(id)) {
    throw new Error(`Invalid factionId: ${factionId}`);
  }
  if (!cache.factions.has(id)) {
    const data = await loadJson(`data/factions/${id}.json`);
    cache.factions.set(id, data);
  }
  return cache.factions.get(id);
}

const GENERIC_NON_FACTION_WORDS = new Set([
  'army', 'force', 'forces', 'unit', 'units', 'list', 'group', 'combat', 'infinity',
  'command', 'division', 'company', 'service', 'order', 'orders', 'troops', 'corps',
  'brigade', 'security', 'contact', 'reaction', 'expeditionary', 'subsection',
  'operations', 'banner', 'white', 'steel', 'black', 'star', 'free', 'mode',
  'weapon', 'weapons', 'chart', 'table', 'about', 'blank', 'regular', 'irregular',
  'impetuous', 'lieutenant', 'mov', 'cc', 'bs', 'ph', 'wip', 'arm', 'bts', 'vita',
  'str', 'pts', 'swc', 'imperial', 'military', 'shock', 'combined', 'next', 'wave',
  'line', 'elite', 'veteran', 'support', 'character', 'mercenary', 'mercenaries',
  'garrison', 'headquarters', 'mechanized', 'warband', 'skirmisher', 'remote',
  'mobile', 'rapid', 'naval', 'police', 'department', 'bureau', 'highlander',
  'ranger', 'colonial', 'winter', 'immediate', 'capitaline', 'aggression',
  'jurisdictional', 'taskforce', 'armored', 'tactical', 'assault', 'special',
]);

function stripDiacriticsLower(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Find faction metadata by official English name, abbreviation, slug, or numeric ID.
 */
export async function resolveFaction(query, { exactOnly = false } = {}) {
  const meta = await getMeta();
  if (query == null || String(query).trim() === '') return null;
  const raw = String(query).trim();

  if (/^\d+$/.test(raw)) {
    const byId = meta.factions.find((f) => f.id === Number(raw));
    return byId || null;
  }

  const cleanKey = (s) =>
    stripDiacriticsLower(s).replace(/[^a-z0-9\u4e00-\u9fff]+/g, '');

  const norm = cleanKey(raw);
  if (!norm) return null;

  for (const f of meta.factions) {
    const candidates = [f.name, f.slug, ...(f.zhAliases || [])];
    for (const c of candidates) {
      const cn = cleanKey(c);
      if (cn && cn === norm) return f;
    }
  }
  if (exactOnly) return null;

  const rawLower = stripDiacriticsLower(raw);
  const hasCjk = /[\u4e00-\u9fff]/.test(norm);
  if (!hasCjk && (norm.length < 3 || GENERIC_NON_FACTION_WORDS.has(norm))) {
    return null;
  }

  let best = null;
  let bestScore = 0;
  for (const f of meta.factions) {
    const candidates = [f.name, f.slug, ...(f.zhAliases || [])];
    for (const c of candidates) {
      const cn = cleanKey(c);
      if (!cn || cn.length < 2) continue;
      const candHasCjk = /[\u4e00-\u9fff]/.test(cn);
      let score = 0;

      if (norm.includes(cn)) {
        if (candHasCjk) {
          score = cn.length / norm.length + (cn.length >= 3 ? 0.35 : 0.2);
        } else {
          const cLower = stripDiacriticsLower(c).trim();
          const boundaryRe = new RegExp(`(?:^|[^a-z0-9])${escapeRe(cLower)}(?:$|[^a-z0-9])`, 'i');
          if (boundaryRe.test(rawLower)) {
            score = cn.length / norm.length + (cn.length >= 4 ? 0.35 : 0.2);
          }
        }
      } else if (cn.startsWith(norm)) {
        if (hasCjk && norm.length >= 2) {
          score = norm.length / cn.length + 0.15;
        } else if (!hasCjk && norm.length >= 4) {
          score = norm.length / cn.length + 0.15;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    }
  }
  return bestScore >= 0.45 ? best : null;
}

export function flattenFactionOptions(factionData, { includeMercs = false, includeSpecOps = false, includeTeamOps = true } = {}) {
  const rows = [];
  for (const u of factionData.units || []) {
    if (u.isMercs && !includeMercs) continue;
    if (u.isSpecOps && !includeSpecOps) continue;
    if (u.isTeamOps && !includeTeamOps) continue;
    for (const g of u.groups || []) {
      for (const o of g.options || []) {
        rows.push({
          unitId: u.id,
          idArmy: u.idArmy,
          unitName: u.name,
          isc: u.isc,
          slug: u.slug,
          category: u.category,
          isTeamOps: Boolean(u.isTeamOps),
          groupId: g.id,
          groupName: g.name,
          type: g.type,
          ava: g.ava,
          stats: g.stats,
          statFingerprint: g.statFingerprint,
          baseSkills: g.baseSkills || [],
          baseEquip: g.baseEquip || [],
          baseChars: g.baseChars || [],
          extraProfiles: g.extraProfiles || [],
          optionId: o.id,
          optionName: o.name,
          pts: o.pts,
          swc: o.swc,
          swcRaw: o.swcRaw,
          orders: o.orders || [],
          weapons: o.weapons || [],
          skills: [...(g.baseSkills || []), ...(o.skills || [])],
          optionSkills: o.skills || [],
          equip: [...(g.baseEquip || []), ...(o.equip || [])],
          flags: o.flags,
        });
      }
    }
  }
  return rows;
}
