import path from 'path';
import { AppSettings, UiLanguage } from '../types.js';
import { atomicWriteJson, getAppRoot, readJsonSafe } from './fsUtils.js';

const VALID_UI_LANGUAGES = new Set<UiLanguage>(['en', 'de', 'es', 'it', 'ru']);

export function getDefaultAppSettings(): AppSettings {
  return {
    language: 'en',
    uiDensity: 'comfortable',
    editorFontSize: 'normal',
    defaultEditorFont: 'serif',
    defaultWriteView: 'continuous',
  };
}

export function normalizeAppSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const def = getDefaultAppSettings();
  return {
    language: raw?.language && VALID_UI_LANGUAGES.has(raw.language) ? raw.language : def.language,
    uiDensity: raw?.uiDensity === 'compact' ? 'compact' : def.uiDensity,
    editorFontSize:
      raw?.editorFontSize === 'small' || raw?.editorFontSize === 'large'
        ? raw.editorFontSize
        : def.editorFontSize,
    defaultEditorFont:
      raw?.defaultEditorFont === 'sans' || raw?.defaultEditorFont === 'mono'
        ? raw.defaultEditorFont
        : def.defaultEditorFont,
    defaultWriteView:
      raw?.defaultWriteView === 'single' || raw?.defaultWriteView === 'print'
        ? raw.defaultWriteView
        : def.defaultWriteView,
  };
}

export async function loadAppSettings(): Promise<AppSettings> {
  const saved = await readJsonSafe<Partial<AppSettings>>(path.join(getAppRoot(), 'app-settings.json'));
  return normalizeAppSettings(saved);
}

export async function saveAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await loadAppSettings();
  const next = normalizeAppSettings({ ...current, ...patch });
  await atomicWriteJson(path.join(getAppRoot(), 'app-settings.json'), next);
  return next;
}
