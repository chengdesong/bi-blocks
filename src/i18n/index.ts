import type { AppLocale } from '../types/blueprint';
import { useStudioStore } from '../store/useStudioStore';
import { en } from './en';
import { zh } from './zh';

export type I18nKey = keyof typeof en;

const LOCALE_STORAGE_KEY = 'biblocks_locale';

const DICTIONARIES: Record<AppLocale, Record<I18nKey, string>> = { en, zh };

export function detectInitialLocale(): AppLocale {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('lang')?.toLowerCase();
      if (q === 'zh' || q === 'zh-cn') return 'zh';
      if (q === 'en' || q === 'en-us') return 'en';
    } catch {
      // ignore invalid URL search
    }
    try {
      const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY)?.toLowerCase();
      if (stored === 'zh' || stored === 'en') return stored;
    } catch {
      // ignore storage errors
    }
  }
  return 'en';
}

export function persistLocale(locale: AppLocale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore storage errors
  }
  try {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  } catch {
    // ignore DOM errors
  }
}

export function t(
  locale: AppLocale,
  key: I18nKey,
  vars?: Record<string, string | number>,
): string {
  const dict = DICTIONARIES[locale] ?? en;
  let template = dict[key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      template = template.replaceAll(`{${k}}`, String(v));
    }
  }
  return template;
}

export function useI18n() {
  const locale = useStudioStore((s) => s.locale);
  const setLocale = useStudioStore((s) => s.setLocale);
  return {
    locale,
    setLocale,
    tr: (key: I18nKey, vars?: Record<string, string | number>) => t(locale, key, vars),
  };
}
