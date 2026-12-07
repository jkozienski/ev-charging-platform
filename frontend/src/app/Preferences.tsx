import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { browserTimeZone, createFormatters } from '../lib/time';
import { translate } from '../locales/messages';
import type { Language, Translate } from '../locales/messages';

type Theme = 'light' | 'dark';

interface Preferences {
  language: Language;
  theme: Theme;
  setLanguage: (language: Language) => void;
  setTheme: (theme: Theme) => void;
  t: Translate;
  format: ReturnType<typeof createFormatters>;
  browserFormat: ReturnType<typeof createFormatters>;
}

const PreferencesContext = createContext<Preferences | null>(null);

function stored(key: string) {
  try {
    return window.localStorage.getItem(`ev-charging.${key}`);
  } catch {
    return null;
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() =>
    stored('language') === 'pl' ? 'pl' : 'en',
  );
  const [theme, setTheme] = useState<Theme>(() => (stored('theme') === 'dark' ? 'dark' : 'light'));

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('ev-charging.language', language);
      window.localStorage.setItem('ev-charging.theme', theme);
    } catch {
      // Preferences still work for the current session when storage is disabled.
    }
  }, [language, theme]);

  return (
    <PreferencesContext.Provider
      value={{
        language,
        theme,
        setLanguage,
        setTheme,
        format: formatters[language],
        browserFormat: browserFormatters[language],
        t: (message, values) => translate(language, message, values),
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

const formatters = { en: createFormatters('en'), pl: createFormatters('pl') };
const browserFormatters = {
  en: createFormatters('en', browserTimeZone),
  pl: createFormatters('pl', browserTimeZone),
};

export function usePreferences() {
  const preferences = useContext(PreferencesContext);
  if (!preferences) throw new Error('Preferences provider is missing.');
  return preferences;
}
