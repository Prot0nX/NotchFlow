import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Language } from '../types';
import { en, type TranslationDict } from './en';
import { fa } from './fa';

interface I18nValue {
  language: Language;
  dir: 'ltr' | 'rtl';
  t: TranslationDict;
}

const I18nContext = createContext<I18nValue>({
  language: 'en',
  dir: 'ltr',
  t: en,
});

export function I18nProvider({
  language,
  applyDocumentDir = false,
  children,
}: {
  language: Language;
  applyDocumentDir?: boolean;
  children: ReactNode;
}) {
  const value = useMemo<I18nValue>(() => {
    const dir = language === 'fa' ? 'rtl' : 'ltr';
    if (applyDocumentDir && typeof document !== 'undefined') {
      document.documentElement.dir = dir;
      document.documentElement.lang = language;
    }
    return {
      language,
      dir,
      t: language === 'fa' ? fa : en,
    };
  }, [language, applyDocumentDir]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
