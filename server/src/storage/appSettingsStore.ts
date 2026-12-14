/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import path from 'path';
import { AppSettings, AppTheme, DictationLanguage, UiLanguage } from '../types.js';
import { atomicWriteJson, getAppRoot, readJsonSafe } from './fsUtils.js';

const VALID_UI_LANGUAGES = new Set<UiLanguage>(['en', 'de', 'es', 'it', 'ru']);
const VALID_THEMES = new Set<AppTheme>(['light', 'sepia', 'dark']);
const VALID_DICTATION_LANGUAGES = new Set<DictationLanguage>(['auto', 'de-DE', 'en-US', 'en-GB']);

export function getDefaultAppSettings(): AppSettings {
  return {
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
    editingStudioEnabled: true,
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
    theme: raw?.theme && VALID_THEMES.has(raw.theme) ? raw.theme : def.theme,
    typewriterScroll: typeof raw?.typewriterScroll === 'boolean' ? raw.typewriterScroll : def.typewriterScroll,
    smartTypography: typeof raw?.smartTypography === 'boolean' ? raw.smartTypography : def.smartTypography,
    dictationEnabled: typeof raw?.dictationEnabled === 'boolean' ? raw.dictationEnabled : def.dictationEnabled,
    dictationLanguage:
      raw?.dictationLanguage && VALID_DICTATION_LANGUAGES.has(raw.dictationLanguage)
        ? raw.dictationLanguage
        : def.dictationLanguage,
    editingStudioEnabled:
      typeof raw?.editingStudioEnabled === 'boolean'
        ? raw.editingStudioEnabled
        : def.editingStudioEnabled,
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
