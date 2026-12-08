/**
 * Lightweight zero-dependency bilingual i18n helper (defaults to native English 'en').
 * Supports instant runtime switching between 'en' (English) and 'zh' (Simplified Chinese).
 */
import { EN_MESSAGES } from './en.js';
import { ZH_MESSAGES } from './zh.js';

export const LOCALE_STORAGE_KEY = 'infi_tac_global_locale_v2';
export const SUPPORTED_LOCALES = ['en', 'zh'];
const BUNDLES = { en: EN_MESSAGES, zh: ZH_MESSAGES };

function readStoredLocale() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved && BUNDLES[saved]) return saved;
    }
  } catch {
    // ignore storage restriction
  }
  return 'en';
}

let activeLocale = readStoredLocale();

export function getLocale() {
  return activeLocale;
}

export function isZh() {
  return activeLocale === 'zh';
}

/**
 * Concise bilingual helper: returns English by default, Simplified Chinese when locale === 'zh'.
 */
export function L(enText, zhText) {
  return activeLocale === 'zh' ? zhText : enText;
}

export function setLocale(locale) {
  const next = BUNDLES[locale] ? locale : 'en';
  activeLocale = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    }
  } catch {
    // ignore
  }
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
    }
  } catch {
    // ignore
  }
  return activeLocale;
}

export function t(key, vars = null) {
  const bundle = BUNDLES[activeLocale] || EN_MESSAGES;
  const parts = String(key || '').split('.');
  let cur = bundle;
  for (const p of parts) {
    if (cur && typeof cur === 'object' && p in cur) {
      cur = cur[p];
    } else {
      cur = key;
      break;
    }
  }
  let out = typeof cur === 'string' ? cur : String(key);
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v ?? ''));
    }
  }
  return out;
}
