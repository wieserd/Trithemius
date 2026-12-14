/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { FolderOpen, Globe, Settings2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { UI_LANGUAGES, useI18n } from '../i18n';
import { AppSettings, AppTheme, DictationLanguage } from '../types';

export function AppSettingsPage() {
  const { settings, setLanguage, updateSettings, t } = useI18n();
  const hasNative = Boolean(window.trithemiusNative?.revealFolder);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Settings2 size={18} style={{ color: 'var(--accent)' }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{t('settings.title')}</div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{t('settings.subtitle')}</div>
          </div>
        </div>
        <Link to="/" className="btn btn-sm">
          {t('nav.projects')}
        </Link>
      </header>

      <main style={{ maxWidth: 720, margin: '0 auto', padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Language Switcher */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Globe size={16} style={{ color: 'var(--accent)' }} />
            <h2 style={{ margin: 0, fontSize: 16 }}>{t('settings.languageTitle')}</h2>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)' }}>{t('settings.languageDesc')}</p>

          <div className="lang-btn-group" role="group" aria-label="Interface Language">
            {UI_LANGUAGES.map((lang) => {
              const active = settings.language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  className={`lang-btn ${active ? 'active' : ''}`}
                  onClick={() => void setLanguage(lang.code)}
                  title={lang.nativeName}
                >
                  <span className="lang-btn-code">{lang.button}</span>
                  <span className="lang-btn-name">{lang.nativeName}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* UI & Editor Preferences */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{t('settings.uiPrefsTitle')}</h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <div>
              <label className="entity-popover-label">{t('settings.uiDensity')}</label>
              <select
                className="select"
                value={settings.uiDensity}
                onChange={(e) =>
                  void updateSettings({ uiDensity: e.target.value as AppSettings['uiDensity'] })
                }
              >
                <option value="comfortable">{t('settings.densityComfortable')}</option>
                <option value="compact">{t('settings.densityCompact')}</option>
              </select>
            </div>

            <div>
              <label className="entity-popover-label">{t('settings.editorTextSize')}</label>
              <select
                className="select"
                value={settings.editorFontSize}
                onChange={(e) =>
                  void updateSettings({ editorFontSize: e.target.value as AppSettings['editorFontSize'] })
                }
              >
                <option value="small">{t('settings.sizeSmall')}</option>
                <option value="normal">{t('settings.sizeNormal')}</option>
                <option value="large">{t('settings.sizeLarge')}</option>
              </select>
            </div>

            <div>
              <label className="entity-popover-label">{t('settings.defaultFont')}</label>
              <select
                className="select"
                value={settings.defaultEditorFont}
                onChange={(e) =>
                  void updateSettings({ defaultEditorFont: e.target.value as AppSettings['defaultEditorFont'] })
                }
              >
                <option value="serif">Serif (Georgia / Baskerville)</option>
                <option value="sans">Sans-Serif (System Sans)</option>
                <option value="mono">Monospace</option>
              </select>
            </div>

            <div>
              <label className="entity-popover-label">{t('settings.defaultWriteMode')}</label>
              <select
                className="select"
                value={settings.defaultWriteView}
                onChange={(e) =>
                  void updateSettings({ defaultWriteView: e.target.value as AppSettings['defaultWriteView'] })
                }
              >
                <option value="continuous">{t('write.all')}</option>
                <option value="single">{t('write.focus')}</option>
                <option value="print">{t('write.print')}</option>
              </select>
            </div>

            <div>
              <label className="entity-popover-label">Color Theme</label>
              <select
                className="select"
                value={settings.theme ?? 'light'}
                onChange={(e) =>
                  void updateSettings({ theme: e.target.value as AppTheme })
                }
              >
                <option value="light">Light (Warm Paper)</option>
                <option value="sepia">Sepia (Reading Cream)</option>
                <option value="dark">Dark (Night Drafting)</option>
              </select>
            </div>

            <div>
              <label className="entity-popover-label">Dictation Language</label>
              <select
                className="select"
                value={settings.dictationLanguage ?? 'auto'}
                onChange={(e) =>
                  void updateSettings({ dictationLanguage: e.target.value as DictationLanguage })
                }
              >
                <option value="auto">Auto (follows UI / book language)</option>
                <option value="de-DE">Deutsch (de-DE)</option>
                <option value="en-US">English — US (en-US)</option>
                <option value="en-GB">English — UK (en-GB)</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', paddingTop: 4 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={Boolean(settings.typewriterScroll)}
                onChange={(e) => void updateSettings({ typewriterScroll: e.target.checked })}
              />
              Typewriter Scroll (keep active typing line vertically centered)
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={settings.smartTypography !== false}
                onChange={(e) => void updateSettings({ smartTypography: e.target.checked })}
              />
              Smart Typography (curly quotes, dashes &amp; ellipsis)
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={settings.dictationEnabled !== false}
                onChange={(e) => void updateSettings({ dictationEnabled: e.target.checked })}
              />
              Speech-to-Text Dictation (⌘⇧D — German &amp; English)
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={settings.editingStudioEnabled !== false}
                onChange={(e) => void updateSettings({ editingStudioEnabled: e.target.checked })}
              />
              Editing Studio (DE/EN Style Analyzer, Track Changes &amp; Checklists)
            </label>
          </div>
        </section>

        {hasNative && (
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>{t('settings.foldersTitle')}</h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.trithemiusNative?.revealFolder?.('projects')}
              >
                <FolderOpen size={13} /> Projects ({t('settings.reveal')})
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.trithemiusNative?.revealFolder?.('templates')}
              >
                <FolderOpen size={13} /> Templates ({t('settings.reveal')})
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.trithemiusNative?.revealFolder?.('addons')}
              >
                <FolderOpen size={13} /> Addons ({t('settings.reveal')})
              </button>
            </div>
          </section>
        )}

        <footer style={{ textAlign: 'center', fontSize: 12, color: 'var(--ink-muted)', paddingTop: 6 }}>
          Trithemius · {t('settings.aboutCredit')}
        </footer>
      </main>
    </div>
  );
}
