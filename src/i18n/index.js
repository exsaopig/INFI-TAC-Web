/**
 * Lightweight zero-dependency i18n helper (defaults to native English 'en').
 */
import { EN_MESSAGES } from './en.js';

export const SUPPORTED_LOCALES = ['en'];
const BUNDLES = { en: EN_MESSAGES };

let activeLocale = 'en';

export function getLocale() {
  return activeLocale;
}

export function setLocale(locale) {
  if (BUNDLES[locale]) {
    activeLocale = locale;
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
