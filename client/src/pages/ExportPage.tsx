/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChevronRight,
  Layout,
  Palette,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { api, compileWithProjectSettings, openDedicatedWindow } from '../api';
import {
  BookMetadata,
  BookPaginationSettings,
  ExportFormat,
  FootnoteNumberingMode,
  ImportReport,
  PublishingTemplate,
  SmartTypographyPreset,
  TemplateDetail,
  TemplateManifest,
} from '../types';
import { resolveClientPagination } from '../utils/bookStructure';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { PrintPreviewPane } from '../components/PrintPreviewPane';
import { PublishTab } from '../features/export/constants';
import { ExportOverviewTab } from '../features/export/ExportOverviewTab';
import { PageLayoutTab } from '../features/export/PageLayoutTab';
import { BackupAndImportTab } from '../features/export/BackupAndImportTab';

export function ExportPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const { project, loading, error, refreshAll } = useProjectSync(projectId);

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
  const [footnoteNumbering, setFootnoteNumbering] = useState<FootnoteNumberingMode>('continuous');
  const [smartTypographyPreset, setSmartTypographyPreset] = useState<SmartTypographyPreset>('auto');
  const [smartTypographyEnabled, setSmartTypographyEnabled] = useState<boolean>(true);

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

  const [scrivOutDir, setScrivOutDir] = useState('');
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
    setFootnoteNumbering(project.settings.footnoteNumbering === 'per-chapter' ? 'per-chapter' : 'continuous');
    setSmartTypographyPreset(project.settings.smartTypographyPreset ?? 'auto');
    setSmartTypographyEnabled(project.settings.smartTypographyEnabled ?? true);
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
        footnoteNumbering,
        smartTypographyPreset,
        smartTypographyEnabled,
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
  const updateTypography = (patch: Partial<PublishingTemplate['typography']>) =>
    setTplDraft((prev) =>
      prev ? { ...prev, typography: { ...prev.typography, ...patch } } : prev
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

          {activeTab === 'overview' && (
            <ExportOverviewTab
              project={project}
              titleImageUrl={titleImageUrl}
              exportFormat={exportFormat}
              setExportFormat={setExportFormat}
              tplDraft={tplDraft}
              setTplDraft={setTplDraft}
              bookMetaDraft={bookMetaDraft}
              setBookMetaDraft={setBookMetaDraft}
              titleDraft={titleDraft}
              setTitleDraft={setTitleDraft}
              authorDraft={authorDraft}
              setAuthorDraft={setAuthorDraft}
              exportDate={exportDate}
              setExportDate={setExportDate}
              includeToc={includeToc}
              setIncludeToc={setIncludeToc}
              includeCastList={includeCastList}
              setIncludeCastList={setIncludeCastList}
              includeGlossary={includeGlossary}
              setIncludeGlossary={setIncludeGlossary}
              includeIndex={includeIndex}
              setIncludeIndex={setIncludeIndex}
              codePreview={codePreview}
              busy={busy}
              onSaveSettings={handleSaveSettings}
              onCompileNow={handleCompileNow}
              onPreviewTex={handlePreviewTex}
              onPreviewHtml={handlePreviewHtml}
              onRefreshAll={refreshAll}
              onBumpPreview={() => setPreviewNonce((n) => n + 1)}
            />
          )}

          {activeTab === 'layout' && tplDraft && (
            <PageLayoutTab
              tplDraft={tplDraft}
              paginationDraft={paginationDraft}
              setPaginationDraft={setPaginationDraft}
              footnoteNumbering={footnoteNumbering}
              setFootnoteNumbering={setFootnoteNumbering}
              smartTypographyPreset={smartTypographyPreset}
              setSmartTypographyPreset={setSmartTypographyPreset}
              smartTypographyEnabled={smartTypographyEnabled}
              setSmartTypographyEnabled={setSmartTypographyEnabled}
              updatePage={updatePage}
              updateMargins={updateMargins}
              updateTypography={updateTypography}
              updateChapters={updateChapters}
              updateFurniture={updateFurniture}
              onSavePagination={handleSaveSettings}
            />
          )}

          {activeTab === 'backup' && (
            <BackupAndImportTab
              projectId={project.id}
              selectedTplId={selectedTplId}
              tplDraft={tplDraft}
              setTplDraft={setTplDraft}
              tplDetail={tplDetail}
              showAdvanced={showAdvanced}
              setShowAdvanced={setShowAdvanced}
              scrivOutDir={scrivOutDir}
              setScrivOutDir={setScrivOutDir}
              importPathsText={importPathsText}
              setImportPathsText={setImportPathsText}
              setImportFilesList={setImportFilesList}
              importReport={importReport}
              setImportReport={setImportReport}
              onImportTemplateJson={handleImportTemplateJson}
              onImportTemplateZip={handleImportTemplateZip}
              onImportIntoCurrent={handleImportIntoCurrent}
              onMessage={(m) => setMsg(m)}
            />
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
