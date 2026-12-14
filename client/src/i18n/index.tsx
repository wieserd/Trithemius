/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api';
import { AppSettings, UiLanguage } from '../types';
import { de } from './locales/de';
import { en } from './locales/en';
import { es } from './locales/es';
import { it } from './locales/it';
import { ru } from './locales/ru';

export const UI_LANGUAGES: Array<{
  code: UiLanguage;
  button: string;
  nativeName: string;
}> = [
  { code: 'en', button: 'EN', nativeName: 'English' },
  { code: 'de', button: 'GER', nativeName: 'Deutsch' },
  { code: 'es', button: 'ESP', nativeName: 'Español' },
  { code: 'it', button: 'IT', nativeName: 'Italiano' },
  { code: 'ru', button: 'RUS', nativeName: 'Русский' },
];

const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  uiDensity: 'comfortable',
  editorFontSize: 'normal',
  defaultEditorFont: 'serif',
  defaultWriteView: 'continuous',
  theme: 'light',
  typewriterScroll: false,
  smartTypography: true,
  dictationEnabled: true,
  dictationLanguage: 'auto',
};

const STORAGE_KEY = 'trithemius-app-settings';

const TRANSLATIONS: Record<UiLanguage, Record<string, string>> = {
  en,
  de,
  es,
  it,
  ru,
};

function readLocalSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<AppSettings>;
      return {
        language:
          p.language === 'de' || p.language === 'es' || p.language === 'it' || p.language === 'ru'
            ? p.language
            : 'en',
        uiDensity: p.uiDensity === 'compact' ? 'compact' : 'comfortable',
        editorFontSize:
          p.editorFontSize === 'small' || p.editorFontSize === 'large' ? p.editorFontSize : 'normal',
        defaultEditorFont:
          p.defaultEditorFont === 'sans' || p.defaultEditorFont === 'mono' ? p.defaultEditorFont : 'serif',
        defaultWriteView:
          p.defaultWriteView === 'single' || p.defaultWriteView === 'print' ? p.defaultWriteView : 'continuous',
        theme: p.theme === 'sepia' || p.theme === 'dark' ? p.theme : 'light',
        typewriterScroll: Boolean(p.typewriterScroll),
        smartTypography: p.smartTypography !== false,
        dictationEnabled: p.dictationEnabled !== false,
        dictationLanguage:
          p.dictationLanguage === 'de-DE' ||
          p.dictationLanguage === 'en-US' ||
          p.dictationLanguage === 'en-GB'
            ? p.dictationLanguage
            : 'auto',
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

function applyRootAttributes(settings: AppSettings) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = settings.language;
  document.documentElement.dataset.uiDensity = settings.uiDensity;
  document.documentElement.dataset.editorSize = settings.editorFontSize;
  document.documentElement.dataset.theme = settings.theme ?? 'light';
}

interface AppSettingsContextValue {
  settings: AppSettings;
  loaded: boolean;
  language: UiLanguage;
  setLanguage: (lang: UiLanguage) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  t: (key: string) => string;
}

const AppSettingsContext = createContext<AppSettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  language: 'en',
  setLanguage: async () => {},
  updateSettings: async () => {},
  t: (key) => TRANSLATIONS.en[key] ?? key,
});

export function AppSettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const init = readLocalSettings();
    applyRootAttributes(init);
    return init;
  });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    applyRootAttributes(settings);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    let active = true;
    api
      .getAppSettings()
      .then((res) => {
        if (active && res.settings) {
          setSettings(res.settings);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });

    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(STORAGE_KEY) : null;
    if (channel) {
      channel.onmessage = (ev) => {
        if (ev.data && typeof ev.data === 'object') {
          setSettings(ev.data as AppSettings);
        }
      };
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setSettings(readLocalSettings());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const optimistic: AppSettings = { ...settings, ...patch };
      setSettings(optimistic);
      try {
        const res = await api.updateAppSettings(patch);
        setSettings(res.settings);
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel(STORAGE_KEY);
          ch.postMessage(res.settings);
          ch.close();
        }
      } catch {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel(STORAGE_KEY);
          ch.postMessage(optimistic);
          ch.close();
        }
      }
    },
    [settings]
  );

  const setLanguage = useCallback(
    async (lang: UiLanguage) => {
      await updateSettings({ language: lang });
    },
    [updateSettings]
  );

  const t = useCallback(
    (key: string): string => TRANSLATIONS[settings.language]?.[key] ?? TRANSLATIONS.en[key] ?? key,
    [settings.language]
  );

  return (
    <AppSettingsContext.Provider
      value={{
        settings,
        loaded,
        language: settings.language,
        setLanguage,
        updateSettings,
        t,
      }}
    >
      {children}
    </AppSettingsContext.Provider>
  );
}

export function useI18n() {
  return useContext(AppSettingsContext);
}
