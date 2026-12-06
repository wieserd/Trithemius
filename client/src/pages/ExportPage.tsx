import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  BookCopy,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Download,
  FileCode2,
  Layout,
  Palette,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, compileWithProjectSettings, openDedicatedWindow } from '../api';
import {
  BookMetadata,
  BookPaginationSettings,
  ContinuationSeparator,
  ExportFormat,
  GlobalStartRule,
  ImportReport,
  PageNumberingMode,
  PageNumberPlacement,
  PagePreset,
  PublishingTemplate,
  ResolvedSectionRole,
  TemplateDetail,
  TemplateManifest,
} from '../types';
import { RESOLVED_ROLE_OPTIONS } from '../utils/sectionRoles';
import {
  NUMBERING_MODE_OPTIONS,
  hasExplicitFrontMatter,
  resolveClientPagination,
} from '../utils/bookStructure';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { useI18n } from '../i18n';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { PrintPreviewPane } from '../components/PrintPreviewPane';

type PublishTab = 'overview' | 'layout' | 'backup';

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
  const [searchParams] = useSearchParams();
  const { project, loading, error, refreshAll } = useProjectSync(projectId);
  const { t } = useI18n();

  const initialTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<PublishTab>(
    initialTabParam === 'layout' || initialTabParam === 'backup' ? initialTabParam : 'overview'
  );

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'overview' || paramTab === 'layout' || paramTab === 'backup') {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  // Persisted Export Settings (saved to project.json)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('pdf');
  const [selectedTplId, setSelectedTplId] = useState('kdp-paperback-6x9');
  const [includeToc, setIncludeToc] = useState(true);
  const [includeCastList, setIncludeCastList] = useState(false);
  const [includeGlossary, setIncludeGlossary] = useState(false);
  const [includeIndex, setIncludeIndex] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [authorDraft, setAuthorDraft] = useState('');
  const [exportDate, setExportDate] = useState('');
  const [bookMetaDraft, setBookMetaDraft] = useState<BookMetadata>({});
  const [paginationDraft, setPaginationDraft] = useState<BookPaginationSettings>({
    numberingMode: 'continuous-hidden',
    bodyStartOn: 'odd',
    chapterStartOn: 'odd',
    partStartOn: 'odd',
  });

  // Structured Template JSON / Design editor state
  const [templates, setTemplates] = useState<TemplateManifest[]>([]);
  const [tplDetail, setTplDetail] = useState<TemplateDetail | null>(null);
  const [tplDraft, setTplDraft] = useState<PublishingTemplate | null>(null);
  const [saveScope, setSaveScope] = useState<'global' | 'project'>('global');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(true);
  const [previewNonce, setPreviewNonce] = useState(0);

  const [codePreview, setCodePreview] = useState<{ kind: 'tex' | 'html'; content: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Direct .scriv package folder export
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
    void loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    if (!project) return;
    setExportFormat(project.settings.exportFormat ?? 'pdf');
    setSelectedTplId(project.settings.defaultTemplateId || 'kdp-paperback-6x9');
    setIncludeToc(project.settings.includeToc ?? true);
    setIncludeCastList(Boolean(project.settings.includeCastList));
    setIncludeGlossary(Boolean(project.settings.includeGlossary));
    setIncludeIndex(Boolean(project.settings.includeIndex));
    setTitleDraft(project.title ?? '');
    setAuthorDraft(project.author ?? '');
    setExportDate(project.settings.exportDate ?? '');
    setBookMetaDraft(project.settings.bookMeta ?? {});
    setPaginationDraft(resolveClientPagination(project));
  }, [project]);

  useEffect(() => {
    if (!selectedTplId || !projectId) return;
    api
      .getTemplate(selectedTplId, projectId)
      .then((res) => {
        setTplDetail(res.template);
        setSaveScope(res.template.scope === 'project' ? 'project' : 'global');
        const { mainTex: _, assets: __, engine: ___, topLevelHeading: ____, ...structured } = res.template;
        setTplDraft(structured);
        setPreviewNonce((n) => n + 1);
      })
      .catch(() => {});
  }, [selectedTplId, projectId]);

  useEffect(() => {
    if (!tplDraft) return;
    setPreviewNonce((n) => n + 1);
  }, [tplDraft, includeToc, includeCastList, includeGlossary, includeIndex, exportDate]);

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading Publish Studio…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  const persistExportSettings = async () => {
    const cleanMeta: BookMetadata = {
      ...(bookMetaDraft.bookTitle?.trim() ? { bookTitle: bookMetaDraft.bookTitle.trim() } : {}),
      ...(bookMetaDraft.subtitle?.trim() ? { subtitle: bookMetaDraft.subtitle.trim() } : {}),
      ...(bookMetaDraft.publisher?.trim() ? { publisher: bookMetaDraft.publisher.trim() } : {}),
      ...(bookMetaDraft.edition?.trim() ? { edition: bookMetaDraft.edition.trim() } : {}),
      ...(bookMetaDraft.isbn?.trim() ? { isbn: bookMetaDraft.isbn.trim() } : {}),
      ...(project.settings.bookMeta?.titleImageFile ? { titleImageFile: project.settings.bookMeta.titleImageFile } : {}),
      includeCopyrightPage: Boolean(bookMetaDraft.includeCopyrightPage),
      ...(bookMetaDraft.copyrightText?.trim() ? { copyrightText: bookMetaDraft.copyrightText.trim() } : {}),
    };
    const updated = await api.updateProject(project.id, {
      title: titleDraft.trim() || project.title,
      author: authorDraft,
      settings: {
        ...project.settings,
        defaultTemplateId: selectedTplId,
        exportFormat,
        includeToc,
        includeCastList,
        includeGlossary,
        includeIndex,
        exportDate,
        bookMeta: cleanMeta,
        pagination: paginationDraft,
      },
    });
    broadcastLocalSync(project.id, 'project');
    await refreshAll();
    setPreviewNonce((n) => n + 1);
    return updated.project;
  };

  const handleSaveSettings = async () => {
    setErrMsg(null);
    await persistExportSettings();
    setMsg('Saved book metadata & export settings.');
  };

  const handleSaveTemplate = async (asNew = false) => {
    if (!tplDraft) return;
    setErrMsg(null);
    const res = await api.saveTemplate({
      ...tplDraft,
      ...(asNew ? { id: undefined, name: `${tplDraft.name} Copy` } : { id: tplDraft.id }),
      ...(saveScope === 'project' ? { projectId: project.id } : {}),
    });
    await loadTemplates();
    setSelectedTplId(res.template.id);
    setTplDetail(res.template);
    const { mainTex: _, assets: __, engine: ___, topLevelHeading: ____, ...structured } = res.template;
    setTplDraft(structured);
    setMsg(
      `Saved template "${res.template.name}" (${saveScope === 'project' ? 'this project only' : 'global library'}).`
    );
  };

  const handleCompileNow = async () => {
    setErrMsg(null);
    setMsg(null);
    setBusy('compile');
    try {
      if (tplDraft) {
        await api.saveTemplate({
          ...tplDraft,
          id: tplDraft.id,
          ...(saveScope === 'project' ? { projectId: project.id } : {}),
        });
      }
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
        includeCastList,
        includeGlossary,
        includeIndex,
        date: exportDate.trim() || undefined,
      });
      setCodePreview({ kind: 'tex', content: res.tex });
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const handlePreviewHtml = async (openWindow = false) => {
    setErrMsg(null);
    setBusy('html');
    try {
      if (tplDraft) {
        await api.saveTemplate({
          ...tplDraft,
          id: tplDraft.id,
          ...(saveScope === 'project' ? { projectId: project.id } : {}),
        });
      }
      const res = await api.exportHtml(project.id, {
        templateId: selectedTplId,
        includeToc,
        includeCastList,
        includeGlossary,
        date: exportDate.trim() || undefined,
      });
      if (openWindow) {
        const blob = new Blob([res.html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      } else {
        setCodePreview({ kind: 'html', content: res.html });
      }
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const handleImportTemplateJson = async (file: File | undefined) => {
    if (!file) return;
    setErrMsg(null);
    try {
      const res = await api.importTemplateJson(file, saveScope === 'project' ? project.id : undefined);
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
      const res = await api.importTemplateZip(file, saveScope === 'project' ? project.id : undefined);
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
        const paths = importPathsText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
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
  const updateChapters = (patch: Partial<PublishingTemplate['chapters']>) =>
    setTplDraft((prev) => (prev ? { ...prev, chapters: { ...prev.chapters, ...patch } } : prev));
  const updateFurniture = (patch: Partial<PublishingTemplate['runningFurniture']>) =>
    setTplDraft((prev) =>
      prev ? { ...prev, runningFurniture: { ...prev.runningFurniture, ...patch } } : prev
    );

  const titleImageUrl = project.settings.bookMeta?.titleImageFile
    ? `/api/projects/${encodeURIComponent(project.id)}/assets/book/${encodeURIComponent(
        project.settings.bookMeta.titleImageFile
      )}`
    : null;

  return (
    <div className="app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="export"
        breadcrumb={
          <>
            <span>{project.title}</span>
            <ChevronRight size={13} />
            <strong>Export &amp; Page Setup</strong>
          </>
        }
        rightExtra={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => openDedicatedWindow(`/project/${project.id}/design`, `trithemius-design-${project.id}`)}
              title="Open interactive Book Design Studio"
            >
              <Palette size={13} /> Design Studio
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleCompileNow}
              disabled={busy !== null}
            >
              <Sparkles size={13} /> {busy === 'compile' ? 'Compiling…' : 'Compile Book'}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${showLivePreview ? 'btn-accent' : ''}`}
              onClick={() => setShowLivePreview((v) => !v)}
            >
              <BookOpen size={13} /> {showLivePreview ? 'Hide Preview' : 'Show Preview'}
            </button>
          </div>
        }
      />

      <div className={showLivePreview ? 'export-workspace-grid' : 'export-single-col'}>
        <main
          style={{
            padding: 20,
            maxWidth: showLivePreview ? '100%' : 1120,
            width: '100%',
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          {/* Persistent Active Theme & Scope Bar */}
          <section className="card" style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: 1 }}>
                <div style={{ minWidth: 230, flex: 1 }}>
                  <label className="entity-popover-label">Active Book Design Theme</label>
                  <select
                    className="select"
                    value={selectedTplId}
                    onChange={(e) => setSelectedTplId(e.target.value)}
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} {t.renderMode === 'html' ? '[HTML/CSS]' : '[XeLaTeX]'}{' '}
                        {t.scope === 'project' ? '(Project)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {tplDraft && (
                  <div>
                    <label className="entity-popover-label">Save Theme To</label>
                    <select
                      className="select"
                      style={{ width: 'auto' }}
                      value={saveScope}
                      onChange={(e) => setSaveScope(e.target.value as 'global' | 'project')}
                    >
                      <option value="global">Global Library (All Books)</option>
                      <option value="project">This Project Only</option>
                    </select>
                  </div>
                )}
              </div>

              {tplDraft && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => openDedicatedWindow(`/project/${project.id}/design`, `trithemius-design-${project.id}`)}
                  >
                    <Palette size={13} /> Edit Book Design
                  </button>
                  <button type="button" className="btn btn-accent btn-sm" onClick={() => void handleSaveTemplate(false)}>
                    <Check size={13} /> Save Page Setup
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => void handleSaveTemplate(true)}>
                    <Plus size={13} /> Save as New
                  </button>
                </div>
              )}
            </div>

            {/* 3 Clean Export & Page Setup Tabs */}
            <div className="publish-tabs">
              <button
                type="button"
                className={`publish-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
                onClick={() => setActiveTab('overview')}
              >
                <Sparkles size={13} /> 1. Export &amp; Book Metadata
              </button>
              <button
                type="button"
                className={`publish-tab-btn ${activeTab === 'layout' ? 'active' : ''}`}
                onClick={() => setActiveTab('layout')}
              >
                <Layout size={13} /> 2. Page Dimensions &amp; Headers
              </button>
              <button
                type="button"
                className={`publish-tab-btn ${activeTab === 'backup' ? 'active' : ''}`}
                onClick={() => setActiveTab('backup')}
              >
                <SlidersHorizontal size={13} /> 3. Import &amp; Backup
              </button>
            </div>
          </section>

          {msg && (
            <div className="card" style={{ borderColor: '#b7dfc1', background: '#f2faf4', color: 'var(--ok)' }}>
              {msg}
            </div>
          )}
          {errMsg && (
            <div
              className="card"
              style={{ borderColor: '#ebc9c9', background: 'var(--danger-soft)', color: 'var(--danger)', whiteSpace: 'pre-wrap' }}
            >
              {errMsg}
            </div>
          )}

          {/* TAB 1: OVERVIEW & EXPORT */}
          {activeTab === 'overview' && (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 17 }}>Book Metadata, Title Page &amp; Compile Settings</h3>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                    Configure your title page details, copyright page, and what <strong>Publish ▸ Compile</strong> outputs.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-sm" onClick={() => void handleSaveSettings()}>
                    <Check size={14} /> Save Metadata
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleCompileNow()}
                    disabled={busy !== null}
                  >
                    <Sparkles size={14} /> {busy === 'compile' ? 'Compiling…' : 'Compile Now'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 10 }}>
                <div>
                  <label className="entity-popover-label">Output Format</label>
                  <select
                    className="select"
                    value={exportFormat}
                    onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
                  >
                    <option value="pdf">PDF (Paperback / Print)</option>
                    <option value="epub">EPUB (E-Book .epub)</option>
                    <option value="tex">LaTeX Source (.tex)</option>
                    <option value="scriv">Manuscript Package (.scriv.zip)</option>
                  </select>
                </div>

                {tplDraft && (
                  <div>
                    <label className="entity-popover-label">PDF Render Engine</label>
                    <select
                      className="select"
                      value={tplDraft.renderMode ?? 'latex'}
                      onChange={(e) =>
                        setTplDraft({ ...tplDraft, renderMode: e.target.value as 'latex' | 'html' })
                      }
                    >
                      <option value="latex">XeLaTeX (Classic Book Engine)</option>
                      <option value="html">HTML / CSS Print (Custom Design)</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="entity-popover-label">{t('card.printedTitle')}</label>
                  <input
                    className="input"
                    value={bookMetaDraft.bookTitle ?? ''}
                    onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, bookTitle: e.target.value })}
                    placeholder={`Uses "${project.title}" if empty`}
                  />
                </div>

                <div>
                  <label className="entity-popover-label">{t('card.internalTitle')}</label>
                  <input className="input" value={titleDraft} onChange={(e) => setTitleDraft(e.target.value)} />
                </div>

                <div>
                  <label className="entity-popover-label">Subtitle</label>
                  <input
                    className="input"
                    value={bookMetaDraft.subtitle ?? ''}
                    onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, subtitle: e.target.value })}
                    placeholder="Optional book subtitle"
                  />
                </div>

                <div>
                  <label className="entity-popover-label">Author</label>
                  <input
                    className="input"
                    value={authorDraft}
                    onChange={(e) => setAuthorDraft(e.target.value)}
                    placeholder="Author name"
                  />
                </div>

                <div>
                  <label className="entity-popover-label">Publisher / Imprint</label>
                  <input
                    className="input"
                    value={bookMetaDraft.publisher ?? ''}
                    onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, publisher: e.target.value })}
                    placeholder="Optional publisher / press"
                  />
                </div>

                <div>
                  <label className="entity-popover-label">Edition / Version</label>
                  <input
                    className="input"
                    value={bookMetaDraft.edition ?? ''}
                    onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, edition: e.target.value })}
                    placeholder="e.g. First Edition"
                  />
                </div>

                <div>
                  <label className="entity-popover-label">ISBN (optional)</label>
                  <input
                    className="input"
                    value={bookMetaDraft.isbn ?? ''}
                    onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, isbn: e.target.value })}
                    placeholder="978-..."
                  />
                </div>

                <div>
                  <label className="entity-popover-label">Publication Date</label>
                  <input
                    className="input"
                    value={exportDate}
                    onChange={(e) => setExportDate(e.target.value)}
                    placeholder="Defaults to today"
                  />
                </div>
              </div>

              {/* Title Image & Copyright Verso Page */}
              <div className="design-section-card">
                <div className="design-section-title">Title Page Graphic &amp; Copyright Page</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  {titleImageUrl && (
                    <img src={titleImageUrl} alt="Title Page Graphic" className="title-image-preview" />
                  )}
                  <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                    <Camera size={13} /> {titleImageUrl ? 'Change Title Image / Logo' : 'Upload Title Image / Logo'}
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        await api.uploadBookTitleImage(project.id, f);
                        broadcastLocalSync(project.id, 'project');
                        await refreshAll();
                        setPreviewNonce((n) => n + 1);
                      }}
                    />
                  </label>
                  {titleImageUrl && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={async () => {
                        await api.deleteBookTitleImage(project.id);
                        broadcastLocalSync(project.id, 'project');
                        await refreshAll();
                        setPreviewNonce((n) => n + 1);
                      }}
                    >
                      Remove Image
                    </button>
                  )}
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(bookMetaDraft.includeCopyrightPage)}
                      onChange={(e) =>
                        setBookMetaDraft({ ...bookMetaDraft, includeCopyrightPage: e.target.checked })
                      }
                    />
                    Include Copyright / Imprint Page after Title Page
                  </label>
                </div>

                {bookMetaDraft.includeCopyrightPage && (
                  <textarea
                    className="textarea"
                    rows={2}
                    value={bookMetaDraft.copyrightText ?? ''}
                    onChange={(e) => setBookMetaDraft({ ...bookMetaDraft, copyrightText: e.target.value })}
                    placeholder={`Copyright © ${new Date().getFullYear()} ${authorDraft || 'Author'}. All rights reserved.`}
                  />
                )}
              </div>

              {hasExplicitFrontMatter(project) && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'rgba(139, 94, 60, 0.08)',
                    border: '1px solid var(--border)',
                    fontSize: 12.5,
                    color: 'var(--ink-muted)',
                  }}
                >
                  <strong>{t('export.frontMatterNotice')}</strong> {t('export.frontMatterNoticeDesc')}
                </div>
              )}

              {/* Included Book Sections */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
                    <input type="checkbox" checked={includeToc} onChange={(e) => setIncludeToc(e.target.checked)} />
                    Include Table of Contents
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
                    <input
                      type="checkbox"
                      checked={includeCastList}
                      onChange={(e) => setIncludeCastList(e.target.checked)}
                    />
                    Include Cast List
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
                    <input
                      type="checkbox"
                      checked={includeGlossary}
                      onChange={(e) => setIncludeGlossary(e.target.checked)}
                    />
                    Include Glossary
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
                    <input type="checkbox" checked={includeIndex} onChange={(e) => setIncludeIndex(e.target.checked)} />
                    Include Back-of-Book Index (PDF)
                  </label>
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-sm" onClick={() => void handlePreviewTex()} disabled={busy !== null}>
                    <FileCode2 size={14} /> Inspect .tex
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => void handlePreviewHtml(false)} disabled={busy !== null}>
                    <Code2 size={14} /> Inspect .html
                  </button>
                </div>
              </div>

              {codePreview && (
                <textarea
                  className="textarea code-editor-area"
                  rows={12}
                  readOnly
                  value={codePreview.content}
                />
              )}
            </section>
          )}

          {/* TAB 2: PAGE & LAYOUT */}
          {activeTab === 'layout' && tplDraft && (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <div className="design-section-title">Paperback Page Trim, Bleed &amp; Mirrored Margins</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
                  <div>
                    <label className="entity-popover-label">Trim Preset</label>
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
                    <label className="entity-popover-label">Width ({tplDraft.page.unit})</label>
                    <input
                      type="number"
                      step="0.1"
                      className="input"
                      value={tplDraft.page.width}
                      onChange={(e) => updatePage({ preset: 'custom', width: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="entity-popover-label">Height ({tplDraft.page.unit})</label>
                    <input
                      type="number"
                      step="0.1"
                      className="input"
                      value={tplDraft.page.height}
                      onChange={(e) => updatePage({ preset: 'custom', height: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="entity-popover-label">Unit</label>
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
                    <label className="entity-popover-label">Inner / Gutter ({tplDraft.page.unit})</label>
                    <input
                      type="number"
                      step="0.5"
                      className="input"
                      value={tplDraft.page.margins.inner}
                      onChange={(e) => updateMargins({ inner: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="entity-popover-label">Outer ({tplDraft.page.unit})</label>
                    <input
                      type="number"
                      step="0.5"
                      className="input"
                      value={tplDraft.page.margins.outer}
                      onChange={(e) => updateMargins({ outer: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="entity-popover-label">Top ({tplDraft.page.unit})</label>
                    <input
                      type="number"
                      step="0.5"
                      className="input"
                      value={tplDraft.page.margins.top}
                      onChange={(e) => updateMargins({ top: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="entity-popover-label">Bottom ({tplDraft.page.unit})</label>
                    <input
                      type="number"
                      step="0.5"
                      className="input"
                      value={tplDraft.page.margins.bottom}
                      onChange={(e) => updateMargins({ bottom: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="entity-popover-label">Bleed ({tplDraft.page.unit})</label>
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
                  Two-sided book layout (mirrors Inner/Outer margins for left &amp; right pages)
                </label>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  <div className="design-section-title" style={{ marginBottom: 0 }}>
                    {t('pag.sectionTitle')}
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => void handleSaveSettings()}>
                    <Check size={13} /> {t('pag.saveRules')}
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="entity-popover-label">{t('pag.numberingMode')}</label>
                    <select
                      className="select"
                      value={paginationDraft.numberingMode}
                      onChange={(e) =>
                        setPaginationDraft({
                          ...paginationDraft,
                          numberingMode: e.target.value as PageNumberingMode,
                        })
                      }
                    >
                      {NUMBERING_MODE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {t(opt.labelKey)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="entity-popover-label">{t('pag.bodyStartsOn')}</label>
                    <select
                      className="select"
                      value={paginationDraft.bodyStartOn}
                      onChange={(e) =>
                        setPaginationDraft({
                          ...paginationDraft,
                          bodyStartOn: e.target.value as GlobalStartRule,
                        })
                      }
                    >
                      <option value="odd">{t('pag.oddOpt')}</option>
                      <option value="next">{t('pag.nextOpt')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="entity-popover-label">{t('pag.partsStartOn')}</label>
                    <select
                      className="select"
                      value={paginationDraft.partStartOn}
                      onChange={(e) =>
                        setPaginationDraft({
                          ...paginationDraft,
                          partStartOn: e.target.value as GlobalStartRule,
                        })
                      }
                    >
                      <option value="odd">{t('pag.oddOpt')}</option>
                      <option value="next">{t('pag.nextOpt')}</option>
                    </select>
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div className="design-section-title">Running Headers, Page Numbers &amp; Chapters</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 10 }}>
                  <div>
                    <label className="entity-popover-label">Top Heading</label>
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
                    <label className="entity-popover-label">{t('pag.chaptersStartOn')}</label>
                    <select
                      className="select"
                      value={paginationDraft.chapterStartOn}
                      onChange={(e) => {
                        const val = e.target.value as GlobalStartRule;
                        setPaginationDraft({ ...paginationDraft, chapterStartOn: val });
                        updateChapters({ openOn: val === 'odd' ? 'right' : 'any' });
                      }}
                    >
                      <option value="odd">{t('pag.oddOpt')}</option>
                      <option value="next">{t('pag.nextOpt')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="entity-popover-label">Chapter Top Drop (mm)</label>
                    <input
                      type="number"
                      className="input"
                      value={tplDraft.chapters.dropSpaceMm}
                      onChange={(e) => updateChapters({ dropSpaceMm: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="entity-popover-label">Left / Even Header</label>
                    <input
                      className="input"
                      value={tplDraft.runningFurniture.headerLeft}
                      onChange={(e) => updateFurniture({ headerLeft: e.target.value })}
                      placeholder="{{author}}"
                    />
                  </div>
                  <div>
                    <label className="entity-popover-label">Right / Odd Header</label>
                    <input
                      className="input"
                      value={tplDraft.runningFurniture.headerRight}
                      onChange={(e) => updateFurniture({ headerRight: e.target.value })}
                      placeholder="{{title}} or {{chapter}}"
                    />
                  </div>
                  <div>
                    <label className="entity-popover-label">Page Numbers</label>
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
                    Show Chapter &amp; Section Numbers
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

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div className="design-section-title">Document Roles, Text-Only Parts &amp; TOC Depth</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
                  <div>
                    <label className="entity-popover-label">Default Folder Role</label>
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
                    <label className="entity-popover-label">Default Top-Level Document</label>
                    <select
                      className="select"
                      value={tplDraft.chapters.defaultTopLevelDocRole ?? 'chapter'}
                      onChange={(e) =>
                        updateChapters({ defaultTopLevelDocRole: e.target.value as ResolvedSectionRole })
                      }
                    >
                      {RESOLVED_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="entity-popover-label">Default Nested Document</label>
                    <select
                      className="select"
                      value={tplDraft.chapters.defaultNestedDocRole ?? 'section'}
                      onChange={(e) =>
                        updateChapters({ defaultNestedDocRole: e.target.value as ResolvedSectionRole })
                      }
                    >
                      {RESOLVED_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="entity-popover-label">Text-Only Separator</label>
                    <select
                      className="select"
                      value={tplDraft.chapters.continuationSeparator ?? 'none'}
                      onChange={(e) =>
                        updateChapters({ continuationSeparator: e.target.value as ContinuationSeparator })
                      }
                    >
                      <option value="none">Seamless (paragraph break)</option>
                      <option value="blank-line">Blank space</option>
                      <option value="ornament">Scene ornament (* * *)</option>
                    </select>
                  </div>
                  {(tplDraft.chapters.continuationSeparator ?? 'none') === 'ornament' && (
                    <div>
                      <label className="entity-popover-label">Ornament Symbol</label>
                      <input
                        className="input"
                        value={tplDraft.chapters.continuationOrnament ?? '* * *'}
                        onChange={(e) => updateChapters({ continuationOrnament: e.target.value })}
                      />
                    </div>
                  )}
                  <div>
                    <label className="entity-popover-label">TOC Depth</label>
                    <select
                      className="select"
                      value={tplDraft.chapters.tocDepth ?? 2}
                      onChange={(e) => updateChapters({ tocDepth: Number(e.target.value) as 1 | 2 | 3 })}
                    >
                      <option value={1}>Chapters only</option>
                      <option value={2}>Chapters &amp; Sub-chapters</option>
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
            </section>
          )}

          {/* TAB 5: IMPORT & BACKUP */}
          {activeTab === 'backup' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {tplDraft && (
                <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 16 }}>Template JSON / ZIP Portability &amp; Advanced Preamble</h3>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <a
                      className="btn btn-sm"
                      href={`/api/templates/${encodeURIComponent(selectedTplId)}/export-json?projectId=${encodeURIComponent(project.id)}`}
                    >
                      <Download size={13} /> Export JSON
                    </a>
                    <a
                      className="btn btn-sm"
                      href={`/api/templates/${encodeURIComponent(selectedTplId)}/export?projectId=${encodeURIComponent(project.id)}`}
                    >
                      <Download size={13} /> Export Full ZIP
                    </a>
                    <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={13} /> Import JSON
                      <input
                        type="file"
                        accept=".json,application/json"
                        style={{ display: 'none' }}
                        onChange={(e) => void handleImportTemplateJson(e.target.files?.[0])}
                      />
                    </label>
                    <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={13} /> Import ZIP
                      <input
                        type="file"
                        accept=".zip"
                        style={{ display: 'none' }}
                        onChange={(e) => void handleImportTemplateZip(e.target.files?.[0])}
                      />
                    </label>
                  </div>

                  <div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowAdvanced((v) => !v)}
                    >
                      <ChevronDown size={13} /> {showAdvanced ? 'Hide Advanced LaTeX / EPUB' : 'Show Advanced LaTeX / EPUB'}
                    </button>

                    {showAdvanced && (
                      <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                          <div>
                            <label className="entity-popover-label">LaTeX Engine</label>
                            <select
                              className="select"
                              value={tplDraft.advanced.engine}
                              onChange={(e) =>
                                setTplDraft({
                                  ...tplDraft,
                                  advanced: {
                                    ...tplDraft.advanced,
                                    engine: e.target.value as 'xelatex' | 'lualatex' | 'pdflatex',
                                  },
                                })
                              }
                            >
                              <option value="xelatex">xelatex</option>
                              <option value="lualatex">lualatex</option>
                              <option value="pdflatex">pdflatex</option>
                            </select>
                          </div>
                          <div>
                            <label className="entity-popover-label">EPUB Chapter Split Level</label>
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
                          <label className="entity-popover-label">Custom LaTeX Preamble</label>
                          <textarea
                            className="textarea code-editor-area"
                            rows={4}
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
                          <label className="entity-popover-label">Custom EPUB-only CSS</label>
                          <textarea
                            className="textarea code-editor-area"
                            rows={4}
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
                            <label className="entity-popover-label">Generated LaTeX Preamble Preview</label>
                            <textarea
                              className="textarea code-editor-area"
                              rows={8}
                              readOnly
                              value={tplDetail.mainTex}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              )}

              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <BookCopy size={16} /> Write .scriv Package Folder to Disk
                </h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                  <input
                    className="input"
                    style={{ width: 380 }}
                    placeholder="Target folder on disk"
                    value={scrivOutDir}
                    onChange={(e) => setScrivOutDir(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => {
                      if (!scrivOutDir.trim()) return;
                      const r = await api.exportScrivToDir(project.id, scrivOutDir.trim());
                      setMsg(`Saved .scriv package (${r.fileCount} RTF files) to ${r.scrivDir}`);
                    }}
                  >
                    Write .scriv Folder
                  </button>
                </div>
              </section>

              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Upload size={16} /> Import Documents Into Project (.scriv, .txt, .md, .tex, .docx, .odt, .epub)
                </h3>
                <form onSubmit={handleImportIntoCurrent} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <textarea
                    className="textarea"
                    rows={3}
                    placeholder="Paste local file or folder paths (one per line)…"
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
            </div>
          )}
        </main>

        {showLivePreview && (
          <PrintPreviewPane
            projectId={project.id}
            templateId={selectedTplId}
            templateOverride={tplDraft ?? undefined}
            includeToc={includeToc}
            includeCastList={includeCastList}
            includeGlossary={includeGlossary}
            includeIndex={includeIndex}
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
