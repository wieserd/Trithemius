import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ChevronRight,
  FileCode2,
  Upload,
  Download,
  Trash2,
  BookCopy,
  Sparkles,
  Check,
  Plus,
  ChevronDown,
  BookOpen,
} from 'lucide-react';
import { api, compileWithProjectSettings } from '../api';
import {
  ContinuationSeparator,
  ExportFormat,
  ImportReport,
  PageNumberPlacement,
  PagePreset,
  PublishingTemplate,
  ResolvedSectionRole,
  TemplateDetail,
  TemplateManifest,
} from '../types';
import { RESOLVED_ROLE_OPTIONS } from '../utils/sectionRoles';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { PrintPreviewPane } from '../components/PrintPreviewPane';

const TRIM_OPTIONS: Array<{ id: PagePreset; label: string; width: number; height: number; unit: 'mm' | 'in' }> = [
  { id: '6x9in', label: '6 × 9 in (KDP Paperback)', width: 152.4, height: 228.6, unit: 'mm' },
  { id: '5x8in', label: '5 × 8 in (Pocket Paperback)', width: 127, height: 203.2, unit: 'mm' },
  { id: '5.5x8.5in', label: '5.5 × 8.5 in (Digest)', width: 139.7, height: 215.9, unit: 'mm' },
  { id: 'a5', label: 'A5 (148 × 210 mm)', width: 148, height: 210, unit: 'mm' },
  { id: 'a4', label: 'A4 (210 × 297 mm)', width: 210, height: 297, unit: 'mm' },
  { id: 'letter', label: 'US Letter (8.5 × 11 in)', width: 8.5, height: 11, unit: 'in' },
  { id: 'custom', label: 'Custom Dimensions', width: 152.4, height: 228.6, unit: 'mm' },
];

export function ExportPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { project, loading, error, refreshAll } = useProjectSync(projectId);

  // Persisted Export Settings (saved to project.json)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('pdf');
  const [selectedTplId, setSelectedTplId] = useState('kdp-paperback-6x9');
  const [includeToc, setIncludeToc] = useState(true);
  const [authorDraft, setAuthorDraft] = useState('');
  const [exportDate, setExportDate] = useState('');

  // Structured Template JSON editor state
  const [templates, setTemplates] = useState<TemplateManifest[]>([]);
  const [tplDetail, setTplDetail] = useState<TemplateDetail | null>(null);
  const [tplDraft, setTplDraft] = useState<PublishingTemplate | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(true);
  const [previewNonce, setPreviewNonce] = useState(0);

  const [texPreview, setTexPreview] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Direct Scrivener folder export
  const [scrivOutDir, setScrivOutDir] = useState('');

  // Import into current project
  const [importPathsText, setImportPathsText] = useState('');
  const [importFilesList, setImportFilesList] = useState<File[]>([]);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);

  const loadTemplates = async () => {
    if (!projectId) return;
    const res = await api.listTemplates(projectId);
    setTemplates(res.templates);
  };

  useEffect(() => {
    loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    if (!project) return;
    setExportFormat(project.settings.exportFormat ?? 'pdf');
    setSelectedTplId(project.settings.defaultTemplateId || 'kdp-paperback-6x9');
    setIncludeToc(project.settings.includeToc ?? true);
    setAuthorDraft(project.author ?? '');
    setExportDate(project.settings.exportDate ?? '');
  }, [project]);

  useEffect(() => {
    if (!selectedTplId || !projectId) return;
    api.getTemplate(selectedTplId, projectId).then((res) => {
      setTplDetail(res.template);
      const { mainTex: _, assets: __, engine: ___, topLevelHeading: ____, ...structured } = res.template;
      setTplDraft(structured);
      setPreviewNonce((n) => n + 1);
    }).catch(() => {});
  }, [selectedTplId, projectId]);

  useEffect(() => {
    if (!tplDraft) return;
    setPreviewNonce((n) => n + 1);
  }, [tplDraft, includeToc, exportDate]);

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading export settings…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  const persistExportSettings = async () => {
    const updated = await api.updateProject(project.id, {
      author: authorDraft,
      settings: {
        ...project.settings,
        defaultTemplateId: selectedTplId,
        exportFormat,
        includeToc,
        exportDate,
      },
    });
    broadcastLocalSync(project.id, 'project');
    await refreshAll();
    return updated.project;
  };

  const handleSaveSettings = async () => {
    setErrMsg(null);
    await persistExportSettings();
    setMsg('Export settings saved. Clicking Publish ▸ Compile anywhere will use these settings.');
  };

  const handleCompileNow = async () => {
    setErrMsg(null);
    setMsg(null);
    setBusy('compile');
    try {
      const saved = await persistExportSettings();
      const res = await compileWithProjectSettings(saved);
      setMsg(`Compiled ${res.label} cleanly.`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const handlePreviewTex = async () => {
    setErrMsg(null);
    setBusy('tex');
    try {
      const res = await api.exportTex(project.id, {
        templateId: selectedTplId,
        includeToc,
        date: exportDate.trim() || undefined,
      });
      setTexPreview(res.tex);
      setMsg('Generated LaTeX preview.');
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const handleSaveTemplate = async (asNew = false) => {
    if (!tplDraft) return;
    setErrMsg(null);
    const res = await api.saveTemplate({
      ...tplDraft,
      ...(asNew ? { id: undefined, name: `${tplDraft.name} Copy` } : { id: tplDraft.id }),
    });
    await loadTemplates();
    setSelectedTplId(res.template.id);
    setTplDetail(res.template);
    setMsg(`Saved template "${res.template.name}".`);
  };

  const handleImportTemplateJson = async (file: File | undefined) => {
    if (!file) return;
    setErrMsg(null);
    try {
      const res = await api.importTemplateJson(file);
      await loadTemplates();
      setSelectedTplId(res.template.id);
      setMsg(`Imported JSON template "${res.template.name}".`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleImportTemplateZip = async (file: File | undefined) => {
    if (!file) return;
    setErrMsg(null);
    try {
      const res = await api.importTemplateZip(file);
      await loadTemplates();
      setSelectedTplId(res.template.id);
      setMsg(`Imported ZIP template "${res.template.name}".`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleImportIntoCurrent = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setImportReport(null);
    try {
      if (importFilesList.length > 0) {
        const res = await api.importFiles(importFilesList, { targetProjectId: project.id });
        setImportReport(res.report);
      } else if (importPathsText.trim()) {
        const paths = importPathsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        const res = await api.importPaths({ paths, targetProjectId: project.id });
        setImportReport(res.report);
      }
      broadcastLocalSync(project.id, 'project');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const updatePage = (patch: Partial<PublishingTemplate['page']>) =>
    setTplDraft((prev) => (prev ? { ...prev, page: { ...prev.page, ...patch } } : prev));
  const updateMargins = (patch: Partial<PublishingTemplate['page']['margins']>) =>
    setTplDraft((prev) =>
      prev ? { ...prev, page: { ...prev.page, margins: { ...prev.page.margins, ...patch } } } : prev
    );
  const updateTypography = (patch: Partial<PublishingTemplate['typography']>) =>
    setTplDraft((prev) => (prev ? { ...prev, typography: { ...prev.typography, ...patch } } : prev));
  const updateChapters = (patch: Partial<PublishingTemplate['chapters']>) =>
    setTplDraft((prev) => (prev ? { ...prev, chapters: { ...prev.chapters, ...patch } } : prev));
  const updateFurniture = (patch: Partial<PublishingTemplate['runningFurniture']>) =>
    setTplDraft((prev) =>
      prev ? { ...prev, runningFurniture: { ...prev.runningFurniture, ...patch } } : prev
    );

  return (
    <div className="app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="export"
        breadcrumb={
          <>
            <span>{project.title}</span>
            <ChevronRight size={13} />
            <strong>Export Settings & Publishing Templates</strong>
          </>
        }
        rightExtra={
          <button
            type="button"
            className={`btn btn-sm ${showLivePreview ? 'btn-accent' : ''}`}
            onClick={() => setShowLivePreview((v) => !v)}
          >
            <BookOpen size={13} /> {showLivePreview ? 'Hide Print Preview' : 'Show Print Preview'}
          </button>
        }
      />

      <div className={showLivePreview ? 'export-workspace-grid' : 'export-single-col'}>
      <main style={{ padding: 20, maxWidth: showLivePreview ? '100%' : 1120, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {msg && <div className="card" style={{ borderColor: '#b7dfc1', background: '#f2faf4', color: 'var(--ok)' }}>{msg}</div>}
        {errMsg && <div className="card" style={{ borderColor: '#ebc9c9', background: 'var(--danger-soft)', color: 'var(--danger)', whiteSpace: 'pre-wrap' }}>{errMsg}</div>}

        {/* Section 1: Persisted Compile / Export Settings */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 17 }}>1. Export & Compile Settings</h3>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                Choose what <strong>Publish ▸ Compile</strong> creates for this project.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={handleSaveSettings}>
                <Check size={14} /> Save Settings
              </button>
              <button type="button" className="btn btn-primary" onClick={handleCompileNow} disabled={busy !== null}>
                <Sparkles size={14} /> {busy === 'compile' ? 'Compiling…' : 'Compile Now'}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-muted)', marginBottom: 4 }}>Output Format</label>
              <select className="select" value={exportFormat} onChange={(e) => setExportFormat(e.target.value as ExportFormat)}>
                <option value="pdf">PDF (Paperback / Print)</option>
                <option value="epub">EPUB (E-Book .epub)</option>
                <option value="tex">LaTeX Source (.tex)</option>
                <option value="scriv">Scrivener 3 Package (.scriv.zip)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-muted)', marginBottom: 4 }}>Active Template</label>
              <select className="select" value={selectedTplId} onChange={(e) => setSelectedTplId(e.target.value)}>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-muted)', marginBottom: 4 }}>Author Name</label>
              <input className="input" value={authorDraft} onChange={(e) => setAuthorDraft(e.target.value)} placeholder="Author" />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, color: 'var(--ink-muted)', marginBottom: 4 }}>Date Override (optional)</label>
              <input className="input" value={exportDate} onChange={(e) => setExportDate(e.target.value)} placeholder="Defaults to today" />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
              <input type="checkbox" checked={includeToc} onChange={(e) => setIncludeToc(e.target.checked)} />
              Include Table of Contents
            </label>

            <button type="button" className="btn btn-sm" onClick={handlePreviewTex} disabled={busy !== null}>
              <FileCode2 size={14} /> Preview Generated .tex
            </button>
          </div>

          {texPreview && (
            <textarea
              className="textarea"
              rows={12}
              readOnly
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
              value={texPreview}
            />
          )}
        </section>

        {/* Section 2: Paperback & EPUB JSON Template Designer */}
        {tplDraft && (
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17 }}>2. Paperback & EPUB Template Designer (JSON)</h3>
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  Configure trim size, mirrored paperback gutter margins, typography & headers, and import/export as portable <code>.json</code>.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <a
                  className="btn btn-sm"
                  href={`/api/templates/${encodeURIComponent(selectedTplId)}/export-json?projectId=${encodeURIComponent(project.id)}`}
                >
                  <Download size={13} /> Export JSON
                </a>
                <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                  <Upload size={13} /> Import JSON
                  <input
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={(e) => handleImportTemplateJson(e.target.files?.[0])}
                  />
                </label>
                <label className="btn btn-sm" style={{ cursor: 'pointer' }} title="Import a .zip template with extra assets">
                  <Upload size={13} /> Import ZIP
                  <input
                    type="file"
                    accept=".zip"
                    style={{ display: 'none' }}
                    onChange={(e) => handleImportTemplateZip(e.target.files?.[0])}
                  />
                </label>
                <button type="button" className="btn btn-accent btn-sm" onClick={() => handleSaveTemplate(false)}>
                  <Check size={13} /> Save Template
                </button>
                <button type="button" className="btn btn-sm" onClick={() => handleSaveTemplate(true)}>
                  <Plus size={13} /> Save as New
                </button>
              </div>
            </div>

            {/* Identity */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Template Name</label>
                <input
                  className="input"
                  value={tplDraft.name}
                  onChange={(e) => setTplDraft({ ...tplDraft, name: e.target.value })}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Description</label>
                <input
                  className="input"
                  value={tplDraft.description}
                  onChange={(e) => setTplDraft({ ...tplDraft, description: e.target.value })}
                />
              </div>
            </div>

            {/* Page & Margins */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)', marginBottom: 8 }}>
                Paperback Page Trim & Margins
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Trim Preset</label>
                  <select
                    className="select"
                    value={tplDraft.page.preset}
                    onChange={(e) => {
                      const preset = e.target.value as PagePreset;
                      const match = TRIM_OPTIONS.find((o) => o.id === preset);
                      if (match && preset !== 'custom') {
                        updatePage({ preset, width: match.width, height: match.height, unit: match.unit });
                      } else {
                        updatePage({ preset });
                      }
                    }}
                  >
                    {TRIM_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Width ({tplDraft.page.unit})</label>
                  <input
                    type="number"
                    step="0.1"
                    className="input"
                    value={tplDraft.page.width}
                    onChange={(e) => updatePage({ preset: 'custom', width: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Height ({tplDraft.page.unit})</label>
                  <input
                    type="number"
                    step="0.1"
                    className="input"
                    value={tplDraft.page.height}
                    onChange={(e) => updatePage({ preset: 'custom', height: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Unit</label>
                  <select
                    className="select"
                    value={tplDraft.page.unit}
                    onChange={(e) => updatePage({ unit: e.target.value as 'mm' | 'in' })}
                  >
                    <option value="mm">mm</option>
                    <option value="in">inches (in)</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Inner / Gutter ({tplDraft.page.unit})</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={tplDraft.page.margins.inner}
                    onChange={(e) => updateMargins({ inner: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Outer ({tplDraft.page.unit})</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={tplDraft.page.margins.outer}
                    onChange={(e) => updateMargins({ outer: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Top ({tplDraft.page.unit})</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={tplDraft.page.margins.top}
                    onChange={(e) => updateMargins({ top: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Bottom ({tplDraft.page.unit})</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={tplDraft.page.margins.bottom}
                    onChange={(e) => updateMargins({ bottom: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Bleed ({tplDraft.page.unit})</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    className="input"
                    value={tplDraft.page.bleed}
                    onChange={(e) => updatePage({ bleed: Number(e.target.value) })}
                  />
                </div>
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, marginTop: 10 }}>
                <input
                  type="checkbox"
                  checked={tplDraft.page.twoSided}
                  onChange={(e) => updatePage({ twoSided: e.target.checked })}
                />
                Two-sided book layout (mirrors Inner/Outer margins for left & right pages)
              </label>
            </div>

            {/* Typography */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)', marginBottom: 8 }}>
                Typography & Paragraphs (PDF & EPUB)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Body Font</label>
                  <input
                    className="input"
                    list="trithemius-fonts"
                    value={tplDraft.typography.bodyFont}
                    onChange={(e) => updateTypography({ bodyFont: e.target.value, headingFont: e.target.value })}
                  />
                  <datalist id="trithemius-fonts">
                    <option value="Baskerville" />
                    <option value="Palatino" />
                    <option value="Georgia" />
                    <option value="Times New Roman" />
                    <option value="Hoefler Text" />
                    <option value="Helvetica Neue" />
                  </datalist>
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Font Size (pt)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={tplDraft.typography.fontSizePt}
                    onChange={(e) => updateTypography({ fontSizePt: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Line Spacing</label>
                  <input
                    type="number"
                    step="0.05"
                    className="input"
                    value={tplDraft.typography.lineSpacing}
                    onChange={(e) => updateTypography({ lineSpacing: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Alignment</label>
                  <select
                    className="select"
                    value={tplDraft.typography.textAlign}
                    onChange={(e) => updateTypography({ textAlign: e.target.value as 'justify' | 'left' })}
                  >
                    <option value="justify">Justified (Book)</option>
                    <option value="left">Left / Ragged Right</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>First-Line Indent (em)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="input"
                    value={tplDraft.typography.firstLineIndentEm}
                    onChange={(e) => updateTypography({ firstLineIndentEm: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Paragraph Gap (em)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="input"
                    value={tplDraft.typography.paragraphSpacingEm}
                    onChange={(e) => updateTypography({ paragraphSpacingEm: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Language</label>
                  <select
                    className="select"
                    value={tplDraft.typography.language}
                    onChange={(e) => updateTypography({ language: e.target.value as 'en' | 'de' | 'fr' | 'es' })}
                  >
                    <option value="en">English</option>
                    <option value="de">Deutsch</option>
                    <option value="fr">Français</option>
                    <option value="es">Español</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Chapters & Running Headers */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)', marginBottom: 8 }}>
                Chapters & Running Headers
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Top Heading</label>
                  <select
                    className="select"
                    value={tplDraft.chapters.topLevelHeading}
                    onChange={(e) => updateChapters({ topLevelHeading: e.target.value as 'chapter' | 'section' })}
                  >
                    <option value="chapter">Book (\chapter)</option>
                    <option value="section">Article (\section)</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Chapters Start On</label>
                  <select
                    className="select"
                    value={tplDraft.chapters.openOn}
                    onChange={(e) => updateChapters({ openOn: e.target.value as 'right' | 'any' })}
                  >
                    <option value="right">Right-hand page (recto)</option>
                    <option value="any">Any page</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Chapter Top Drop (mm)</label>
                  <input
                    type="number"
                    className="input"
                    value={tplDraft.chapters.dropSpaceMm}
                    onChange={(e) => updateChapters({ dropSpaceMm: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Left / Even Header</label>
                  <input
                    className="input"
                    value={tplDraft.runningFurniture.headerLeft}
                    onChange={(e) => updateFurniture({ headerLeft: e.target.value })}
                    placeholder="{{author}}"
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Right / Odd Header</label>
                  <input
                    className="input"
                    value={tplDraft.runningFurniture.headerRight}
                    onChange={(e) => updateFurniture({ headerRight: e.target.value })}
                    placeholder="{{title}} or {{chapter}}"
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Page Numbers</label>
                  <select
                    className="select"
                    value={tplDraft.runningFurniture.pageNumbers}
                    onChange={(e) => updateFurniture({ pageNumbers: e.target.value as PageNumberPlacement })}
                  >
                    <option value="bottom-outer">Bottom Outer</option>
                    <option value="bottom-center">Bottom Center</option>
                    <option value="top-outer">Top Outer</option>
                    <option value="none">None</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 10 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={tplDraft.chapters.showNumbers}
                    onChange={(e) => updateChapters({ showNumbers: e.target.checked })}
                  />
                  Show Chapter Numbers
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={tplDraft.runningFurniture.suppressOnChapterPages}
                    onChange={(e) => updateFurniture({ suppressOnChapterPages: e.target.checked })}
                  />
                  Hide running headers on chapter opening pages
                </label>
              </div>
            </div>

            {/* Document Roles, Continuations & TOC */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-muted)', marginBottom: 8 }}>
                Document Roles, Text-Only Parts & TOC
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Default Folder Role</label>
                  <select
                    className="select"
                    value={tplDraft.chapters.defaultFolderRole ?? 'chapter'}
                    onChange={(e) => updateChapters({ defaultFolderRole: e.target.value as ResolvedSectionRole })}
                  >
                    {RESOLVED_ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Default Top-Level Document</label>
                  <select
                    className="select"
                    value={tplDraft.chapters.defaultTopLevelDocRole ?? 'chapter'}
                    onChange={(e) => updateChapters({ defaultTopLevelDocRole: e.target.value as ResolvedSectionRole })}
                  >
                    {RESOLVED_ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Default Nested Document</label>
                  <select
                    className="select"
                    value={tplDraft.chapters.defaultNestedDocRole ?? 'section'}
                    onChange={(e) => updateChapters({ defaultNestedDocRole: e.target.value as ResolvedSectionRole })}
                  >
                    {RESOLVED_ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Text-Only Separator</label>
                  <select
                    className="select"
                    value={tplDraft.chapters.continuationSeparator ?? 'none'}
                    onChange={(e) => updateChapters({ continuationSeparator: e.target.value as ContinuationSeparator })}
                  >
                    <option value="none">Seamless (paragraph break)</option>
                    <option value="blank-line">Blank space</option>
                    <option value="ornament">Scene ornament (* * *)</option>
                  </select>
                </div>

                {(tplDraft.chapters.continuationSeparator ?? 'none') === 'ornament' && (
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Ornament Symbol</label>
                    <input
                      className="input"
                      value={tplDraft.chapters.continuationOrnament ?? '* * *'}
                      onChange={(e) => updateChapters({ continuationOrnament: e.target.value })}
                      placeholder="* * *"
                    />
                  </div>
                )}

                <div>
                  <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Table of Contents Depth</label>
                  <select
                    className="select"
                    value={tplDraft.chapters.tocDepth ?? 2}
                    onChange={(e) => updateChapters({ tocDepth: Number(e.target.value) as 1 | 2 | 3 })}
                  >
                    <option value={1}>Chapters only</option>
                    <option value={2}>Chapters & Sub-chapters</option>
                    <option value={3}>Up to Sub-sections</option>
                  </select>
                </div>
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, marginTop: 10 }}>
                <input
                  type="checkbox"
                  checked={tplDraft.chapters.stripContinuationHeadings ?? true}
                  onChange={(e) => updateChapters({ stripContinuationHeadings: e.target.checked })}
                />
                Strip headings inside Text-Only (Part) documents during export
              </label>
            </div>

            {/* Collapsible Advanced: EPUB Split, Custom CSS, Custom LaTeX & Raw JSON */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAdvanced((v) => !v)}>
                <ChevronDown size={13} /> {showAdvanced ? 'Hide Advanced EPUB / LaTeX / JSON' : 'Show Advanced EPUB / LaTeX / JSON'}
              </button>

              {showAdvanced && (
                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>LaTeX Engine</label>
                      <select
                        className="select"
                        value={tplDraft.advanced.engine}
                        onChange={(e) =>
                          setTplDraft({
                            ...tplDraft,
                            advanced: { ...tplDraft.advanced, engine: e.target.value as 'xelatex' | 'lualatex' | 'pdflatex' },
                          })
                        }
                      >
                        <option value="xelatex">xelatex</option>
                        <option value="lualatex">lualatex</option>
                        <option value="pdflatex">pdflatex</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>EPUB Chapter Split Level</label>
                      <select
                        className="select"
                        value={tplDraft.epub.chapterSplitLevel}
                        onChange={(e) =>
                          setTplDraft({
                            ...tplDraft,
                            epub: { ...tplDraft.epub, chapterSplitLevel: Number(e.target.value) as 1 | 2 },
                          })
                        }
                      >
                        <option value={1}>Split at Level 1 (Chapters)</option>
                        <option value={2}>Split at Level 2 (Sections)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Custom LaTeX Preamble</label>
                    <textarea
                      className="textarea"
                      rows={4}
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
                      value={tplDraft.advanced.customLatexPreamble}
                      onChange={(e) =>
                        setTplDraft({
                          ...tplDraft,
                          advanced: { ...tplDraft.advanced, customLatexPreamble: e.target.value },
                        })
                      }
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Custom EPUB CSS</label>
                    <textarea
                      className="textarea"
                      rows={4}
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
                      value={tplDraft.epub.customCss}
                      onChange={(e) =>
                        setTplDraft({
                          ...tplDraft,
                          epub: { ...tplDraft.epub, customCss: e.target.value },
                        })
                      }
                    />
                  </div>

                  {tplDetail && (
                    <div>
                      <label style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Generated LaTeX Preamble Preview (after saving template)</label>
                      <textarea
                        className="textarea"
                        rows={8}
                        readOnly
                        style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
                        value={tplDetail.mainTex}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Section 3: Write .scriv Directly to a Local Folder */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookCopy size={17} /> 3. Write Scrivener 3 (.scriv) Folder to Disk
          </h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <input
              className="input"
              style={{ width: 380 }}
              placeholder="Target macOS folder (e.g. /Users/you/Desktop)"
              value={scrivOutDir}
              onChange={(e) => setScrivOutDir(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              onClick={async () => {
                if (!scrivOutDir.trim()) return;
                const r = await api.exportScrivToDir(project.id, scrivOutDir.trim());
                setMsg(`Saved Scrivener package (${r.fileCount} RTF files) to ${r.scrivDir}`);
              }}
            >
              Write .scriv Folder
            </button>
          </div>
        </section>

        {/* Section 4: Import Additional Files into This Project */}
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 17 }}>4. Import Files Into This Project (.scriv, .docx, .tex, .rtf, .md, .txt)</h3>
          <form onSubmit={handleImportIntoCurrent} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {window.trithemiusNative?.isNativeMacApp && (
              <div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const picked = await window.trithemiusNative?.pickPaths({ allowDirectories: true, multiple: true });
                    if (picked && picked.length > 0) {
                      setImportPathsText((prev) => [prev.trim(), ...picked].filter(Boolean).join('\n'));
                    }
                  }}
                >
                  Browse Mac (.scriv / Files)…
                </button>
              </div>
            )}
            <textarea
              className="textarea"
              rows={2}
              placeholder="Local file path(s) to import and optionally move to Trash…"
              value={importPathsText}
              onChange={(e) => setImportPathsText(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <input type="file" multiple onChange={(e) => setImportFilesList(Array.from(e.target.files ?? []))} />
              <button type="submit" className="btn btn-accent btn-sm">
                Import Into Project
              </button>
            </div>
          </form>

          {importReport && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 13 }}>
              <span style={{ color: 'var(--ok)', fontWeight: 600 }}>
                Imported {importReport.importedDocs} doc(s), {importReport.wordCount} words.
              </span>
              {importReport.importToken && importReport.sourcePaths.length > 0 && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    if (
                      !confirm(
                        `Are you sure you want to move ${importReport.sourcePaths.length} original file(s) on disk to Trash?`
                      )
                    ) {
                      return;
                    }
                    const res = await api.trashImportedOriginals(importReport.importToken!, importReport.sourcePaths);
                    setMsg(`Moved ${res.trashed.length} original file(s) safely to Trash.`);
                    setImportReport({ ...importReport, sourcePaths: [], importToken: undefined });
                  }}
                >
                  <Trash2 size={13} /> Move Originals to Trash
                </button>
              )}
            </div>
          )}
        </section>
      </main>

      {showLivePreview && (
        <PrintPreviewPane
          projectId={project.id}
          templateId={selectedTplId}
          templateOverride={tplDraft ?? undefined}
          includeToc={includeToc}
          exportDate={exportDate}
          refreshTrigger={previewNonce}
          defaultScope="full"
          title="Live Paperback Proof"
          onClose={() => setShowLivePreview(false)}
        />
      )}
      </div>
    </div>
  );
}
