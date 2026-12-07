/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChevronRight,
  Eye,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { api, compileWithProjectSettings, openDedicatedWindow } from '../api';
import {
  BookDesignSpec,
  DocumentData,
  PublishingTemplate,
  TemplateDetail,
  TemplateManifest,
} from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { PrintPreviewPane } from '../components/PrintPreviewPane';
import { DEFAULT_CLIENT_DESIGN } from '../utils/bookPresets';
import { extractPreviewSamples, InspectorTab } from '../features/design-studio/previewSamples';
import { DesignQuickbar } from '../features/design-studio/DesignQuickbar';
import { InteractiveBookCanvas } from '../features/design-studio/InteractiveBookCanvas';
import { DesignInspectorPanel } from '../features/design-studio/DesignInspectorPanel';

export function DesignStudioPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { project, entities, loading, error, refreshAll } = useProjectSync(projectId);

  const [templates, setTemplates] = useState<TemplateManifest[]>([]);
  const [selectedTplId, setSelectedTplId] = useState('kdp-paperback-6x9');
  const [tplDetail, setTplDetail] = useState<TemplateDetail | null>(null);
  const [tplDraft, setTplDraft] = useState<PublishingTemplate | null>(null);
  const [saveScope, setSaveScope] = useState<'global' | 'project'>('global');

  const [docsMap, setDocsMap] = useState<Record<string, DocumentData>>({});
  const [previewMode, setPreviewMode] = useState<'interactive' | 'pdf'>('interactive');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('presets');
  const [previewNonce, setPreviewNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    if (!projectId) return;
    const res = await api.listTemplates(projectId);
    setTemplates(res.templates);
  }, [projectId]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    if (!projectId) return;
    api.getAllDocs(projectId).then((res) => setDocsMap(res.docs)).catch(() => {});
  }, [projectId]);

  useEffect(() => {
    if (!project) return;
    setSelectedTplId(project.settings.defaultTemplateId || 'kdp-paperback-6x9');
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

  const handleSaveTemplate = useCallback(
    async (asNew = false) => {
      if (!project || !tplDraft) return;
      setErrMsg(null);
      setBusy(true);
      try {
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
        if (project.settings.defaultTemplateId !== res.template.id) {
          await api.updateProject(project.id, {
            settings: { ...project.settings, defaultTemplateId: res.template.id },
          });
          broadcastLocalSync(project.id, 'project');
          await refreshAll();
        }
        setPreviewNonce((n) => n + 1);
        setMsg(
          `Saved "${res.template.name}" (${saveScope === 'project' ? 'this project only' : 'global library'}).`
        );
      } catch (e) {
        setErrMsg(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [project, tplDraft, saveScope, loadTemplates, refreshAll]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveTemplate(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSaveTemplate]);

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const sample = useMemo(
    () => (project ? extractPreviewSamples(project.binder, docsMap, entityMap as never) : null),
    [project, docsMap, entityMap]
  );

  if (loading || !tplDraft) {
    return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading Design Studio…</div>;
  }
  if (error || !project) {
    return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;
  }

  const design: BookDesignSpec = tplDraft.design ?? DEFAULT_CLIENT_DESIGN;
  const updateDesign = (patch: Partial<BookDesignSpec>) =>
    setTplDraft({ ...tplDraft, design: { ...design, ...patch, presetId: undefined } });
  const updateTitlePage = (patch: Partial<BookDesignSpec['titlePage']>) =>
    updateDesign({ titlePage: { ...design.titlePage, ...patch } });
  const updateChapterOpener = (patch: Partial<BookDesignSpec['chapterOpener']>) =>
    updateDesign({ chapterOpener: { ...design.chapterOpener, ...patch } });
  const updateHeadings = (patch: Partial<BookDesignSpec['headings']>) =>
    updateDesign({ headings: { ...design.headings, ...patch } });
  const updateColors = (patch: Partial<BookDesignSpec['colors']>) =>
    updateDesign({ colors: { ...design.colors, ...patch } });
  const updateTypography = (patch: Partial<PublishingTemplate['typography']>) =>
    setTplDraft({ ...tplDraft, typography: { ...tplDraft.typography, ...patch } });
  const updateChapters = (patch: Partial<PublishingTemplate['chapters']>) =>
    setTplDraft({ ...tplDraft, chapters: { ...tplDraft.chapters, ...patch } });

  const handleSelectTheme = async (nextId: string) => {
    setSelectedTplId(nextId);
    await api.updateProject(project.id, {
      settings: { ...project.settings, defaultTemplateId: nextId },
    });
    broadcastLocalSync(project.id, 'project');
    await refreshAll();
  };

  const handleUploadHtmlDesign = async (file: File, target: 'update' | 'new') => {
    setErrMsg(null);
    const res = await api.importHtmlDesign(file, {
      templateId: target === 'update' ? selectedTplId : undefined,
      projectId: saveScope === 'project' ? project.id : undefined,
    });
    await loadTemplates();
    setSelectedTplId(res.template.id);
    setTplDetail(res.template);
    const { mainTex: _, assets: __, engine: ___, topLevelHeading: ____, ...structured } = res.template;
    setTplDraft(structured);
    await api.updateProject(project.id, {
      settings: { ...project.settings, defaultTemplateId: res.template.id },
    });
    broadcastLocalSync(project.id, 'project');
    await refreshAll();
    setMsg(`Uploaded custom design "${res.template.name}".`);
  };

  const handlePreviewHtmlWindow = async () => {
    await handleSaveTemplate(false);
    const res = await api.exportHtml(project.id, {
      templateId: tplDraft.id,
      includeToc: project.settings.includeToc ?? true,
      includeCastList: project.settings.includeCastList ?? false,
      includeGlossary: project.settings.includeGlossary ?? false,
      date: project.settings.exportDate?.trim() || undefined,
    });
    const blob = new Blob([res.html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  const handleCompileBook = async () => {
    setBusy(true);
    setErrMsg(null);
    try {
      await handleSaveTemplate(false);
      const { project: fresh } = await api.getProject(project.id);
      const res = await compileWithProjectSettings(fresh);
      setMsg(`Compiled ${res.label} cleanly.`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const bodyFontCss = `"${(tplDraft.typography.bodyFont || 'Baskerville').replace(/"/g, '')}", Georgia, serif`;
  const headingFontCss = `"${(tplDraft.typography.headingFont || tplDraft.typography.bodyFont || 'Baskerville').replace(/"/g, '')}", Georgia, serif`;
  const aspectRatio = `${tplDraft.page.width} / ${tplDraft.page.height}`;
  const titleImgUrl = project.settings.bookMeta?.titleImageFile
    ? `/api/projects/${encodeURIComponent(project.id)}/assets/book/${encodeURIComponent(
        project.settings.bookMeta.titleImageFile
      )}`
    : null;

  return (
    <div className="app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="design"
        breadcrumb={
          <>
            <span>{project.title}</span>
            <ChevronRight size={13} />
            <strong>Book Design Studio</strong>
          </>
        }
        rightExtra={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="segmented-control">
              <button
                type="button"
                className={`seg-btn ${previewMode === 'interactive' ? 'active' : ''}`}
                onClick={() => setPreviewMode('interactive')}
                title="Click elements directly on the live page to edit typography & style"
              >
                <Eye size={12} /> Interactive Editor
              </button>
              <button
                type="button"
                className={`seg-btn ${previewMode === 'pdf' ? 'active' : ''}`}
                onClick={() => {
                  setPreviewMode('pdf');
                  setPreviewNonce((n) => n + 1);
                }}
                title="Inspect the real typeset PDF spread"
              >
                <BookOpen size={12} /> Real PDF Proof
              </button>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => openDedicatedWindow(`/project/${project.id}/export`, `trithemius-export-${project.id}`)}
              title="Open Export & Page Setup"
            >
              <SlidersHorizontal size={13} /> Page Setup
            </button>
            <button
              type="button"
              className="btn btn-accent btn-sm"
              disabled={busy}
              onClick={() => void handleSaveTemplate(false)}
              title="Save Design (⌘S)"
            >
              <Check size={13} /> Save (⌘S)
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => void handleCompileBook()}
            >
              <Sparkles size={13} /> Compile
            </button>
          </div>
        }
      />

      <div className="design-studio-layout">
        <section className="design-canvas-stage">
          <div className="design-stage-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <select
                className="select"
                style={{ width: 'auto', minWidth: 210, fontSize: 12.5, padding: '5px 8px' }}
                value={selectedTplId}
                onChange={(e) => void handleSelectTheme(e.target.value)}
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.renderMode === 'html' ? '[HTML/CSS]' : ''}
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ width: 'auto', fontSize: 12.5, padding: '5px 8px' }}
                value={saveScope}
                onChange={(e) => setSaveScope(e.target.value as 'global' | 'project')}
              >
                <option value="global">Global Library</option>
                <option value="project">This Project Only</option>
              </select>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handleSaveTemplate(true)}
                title="Save a copy as a new theme"
              >
                <Plus size={12} /> Duplicate
              </button>
            </div>

            {msg && <span style={{ fontSize: 12.5, color: 'var(--ok)', fontWeight: 600 }}>{msg}</span>}
            {errMsg && <span style={{ fontSize: 12.5, color: 'var(--danger)' }}>{errMsg}</span>}
          </div>

          {previewMode === 'interactive' && (
            <DesignQuickbar
              inspectorTab={inspectorTab}
              design={design}
              tplDraft={tplDraft}
              updateDesign={updateDesign}
              updateTitlePage={updateTitlePage}
              updateChapterOpener={updateChapterOpener}
              updateHeadings={updateHeadings}
              updateTypography={updateTypography}
            />
          )}

          {previewMode === 'pdf' ? (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <PrintPreviewPane
                projectId={project.id}
                templateId={selectedTplId}
                templateOverride={tplDraft}
                includeToc={project.settings.includeToc ?? true}
                includeCastList={project.settings.includeCastList ?? false}
                includeGlossary={project.settings.includeGlossary ?? false}
                includeIndex={project.settings.includeIndex ?? false}
                exportDate={project.settings.exportDate}
                refreshTrigger={previewNonce}
                defaultScope="full"
                title="Typeset PDF Spread"
              />
            </div>
          ) : (
            <InteractiveBookCanvas
              project={project}
              tplDraft={tplDraft}
              design={design}
              inspectorTab={inspectorTab}
              setInspectorTab={setInspectorTab}
              sample={sample}
              bodyFontCss={bodyFontCss}
              headingFontCss={headingFontCss}
              aspectRatio={aspectRatio}
              titleImgUrl={titleImgUrl}
            />
          )}
        </section>

        <DesignInspectorPanel
          projectId={project.id}
          inspectorTab={inspectorTab}
          setInspectorTab={setInspectorTab}
          tplDraft={tplDraft}
          setTplDraft={setTplDraft}
          tplDetail={tplDetail}
          design={design}
          updateDesign={updateDesign}
          updateTitlePage={updateTitlePage}
          updateChapterOpener={updateChapterOpener}
          updateHeadings={updateHeadings}
          updateColors={updateColors}
          updateTypography={updateTypography}
          updateChapters={updateChapters}
          onUploadHtmlDesign={handleUploadHtmlDesign}
          onPreviewHtml={handlePreviewHtmlWindow}
        />
      </div>
    </div>
  );
}
