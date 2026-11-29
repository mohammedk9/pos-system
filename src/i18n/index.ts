import { ar } from './ar';
import { en } from './en';
import type { Lang } from '../store';

export type { Lang };

const dicts: Record<Lang, Record<string, string>> = { ar, en };

let current: Lang = 'ar';

export function setLang(lang: Lang): void {
  current = lang === 'en' ? 'en' : 'ar';
}

export function getLang(): Lang {
  return current;
}

export const isRTL = () => current === 'ar';

/** ترجمة مفتاح مع تعويض المتغيرات: t('acct.count') */
export function t(key: string, vars?: Record<string, string | number>): string {
  const table = dicts[current] ?? ar;
  let s = table[key] ?? ar[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export const dictKeys = () => ({ ar: Object.keys(ar), en: Object.keys(en) });