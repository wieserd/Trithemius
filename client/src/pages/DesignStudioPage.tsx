import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  BookOpen,
  Check,
  ChevronRight,
  Code2,
  Eye,
  Minus,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Type,
} from 'lucide-react';
import { api, compileWithProjectSettings, openDedicatedWindow } from '../api';
import {
  BinderNode,
  BookDesignSpec,
  ChapterOpenerStyle,
  DocumentData,
  PublishingTemplate,
  QuoteStyle,
  TemplateDetail,
  TemplateManifest,
  TipTapNode,
  TitlePageStyle,
} from '../types';
import { broadcastLocalSync, useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';
import { PrintPreviewPane } from '../components/PrintPreviewPane';
import { HtmlDesignEditor } from '../components/HtmlDesignEditor';
import { FontSelect } from '../components/FontSelect';
import {
  applyPresetToTemplate,
  BOOK_DESIGN_PRESETS,
  DEFAULT_CLIENT_DESIGN,
} from '../utils/bookPresets';
import { resolveEntityLabel } from '../utils/entityHelpers';
import { resolveBookTitle } from '../utils/bookStructure';

type InspectorTab = 'presets' | 'title' | 'chapter' | 'headings' | 'body' | 'quotes' | 'colors' | 'html';

function extractPreviewSamples(
  binder: BinderNode[],
  docs: Record<string, DocumentData>,
  entityMap: Map<string, { name: string; variants?: Array<{ id: string; label: string; value: string }> }>
): {
  chapterTitle: string;
  paragraphs: string[];
  subheading: string;
  quote: string;
} {
  let chapterTitle = 'Chapter Title';
  const paragraphs: string[] = [];
  let subheading = '';
  let quote = '';

  const nodeText = (n: TipTapNode): string => {
    if (n.type === 'text') return n.text ?? '';
    if (n.type === 'entityRef') {
      const id = String(n.attrs?.entityId ?? '');
      const ent = entityMap.get(id);
      return resolveEntityLabel(ent as never, n.attrs);
    }
    return (n.content ?? []).map(nodeText).join('');
  };

  const orderedDocs: BinderNode[] = [];
  const walk = (nodes: BinderNode[]) => {
    for (const n of nodes) {
      if (!n.includeInCompile) continue;
      if (n.type === 'folder' && chapterTitle === 'Chapter Title') {
        chapterTitle = n.title;
      }
      if (n.type === 'doc') orderedDocs.push(n);
      if (n.children?.length) walk(n.children);
    }
  };
  walk(binder);

  if (chapterTitle === 'Chapter Title' && orderedDocs[0]) {
    chapterTitle = orderedDocs[0].title;
  }

  for (const dn of orderedDocs.slice(0, 4)) {
    const data = docs[dn.id];
    if (!data?.doc?.content) continue;
    for (const block of data.doc.content) {
      if (block.type === 'heading' && !subheading) {
        const t = nodeText(block).trim();
        if (t) subheading = t;
      } else if (block.type === 'blockquote' && !quote) {
        const t = nodeText(block).trim();
        if (t) quote = t;
      } else if (block.type === 'paragraph' && paragraphs.length < 3) {
        const t = nodeText(block).trim();
        if (t) paragraphs.push(t);
      }
    }
  }

  return {
    chapterTitle: chapterTitle || 'The First Meridian',
    paragraphs:
      paragraphs.length > 0
        ? paragraphs
        : [
            'Across quiet pages, typography gives voice to thought. Click any element on this preview page—title, chapter opener, subheading, body text, or quote—to adjust its font, size, spacing, and color directly.',
            'Good book design stays invisible to the reader while shaping every pause, rhythm, and emphasis across the manuscript.',
          ],
    subheading: subheading || 'Section Subheading',
    quote: quote || 'A book is a lens ground cleanly so the reader sees only the world inside.',
  };
}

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
        {/* Left/Center: Interactive Click-in-Preview Book Spread OR Real PDF Proof */}
        <section className="design-canvas-stage">
          {/* Theme & Quick Floating Context Toolbar */}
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

          {/* Contextual Floating Quickbar for whatever element the user clicked in the preview */}
          {previewMode === 'interactive' && (
            <div className="design-quickbar">
              <span className="design-quickbar-label">
                {inspectorTab === 'title'
                  ? 'Title Page'
                  : inspectorTab === 'chapter'
                  ? 'Chapter Opener'
                  : inspectorTab === 'headings'
                  ? 'Headers (H1–H3)'
                  : inspectorTab === 'body'
                  ? 'Body Text'
                  : inspectorTab === 'quotes'
                  ? 'Block Quotes'
                  : inspectorTab === 'colors'
                  ? 'Palette'
                  : inspectorTab === 'html'
                  ? 'HTML/CSS Mode'
                  : 'Click any book element below to edit it'}
              </span>

              {inspectorTab === 'title' && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => updateTitlePage({ titleSizePt: Math.max(16, design.titlePage.titleSizePt - 2) })}
                  >
                    <Minus size={12} />
                  </button>
                  <span style={{ fontSize: 12 }}>{design.titlePage.titleSizePt}pt</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => updateTitlePage({ titleSizePt: Math.min(54, design.titlePage.titleSizePt + 2) })}
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.titlePage.uppercaseTitle ? 'btn-accent' : ''}`}
                    onClick={() => updateTitlePage({ uppercaseTitle: !design.titlePage.uppercaseTitle })}
                  >
                    AA
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.titlePage.showRule ? 'btn-accent' : ''}`}
                    onClick={() => updateTitlePage({ showRule: !design.titlePage.showRule })}
                  >
                    Rule
                  </button>
                </>
              )}

              {inspectorTab === 'chapter' && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => updateChapterOpener({ sizePt: Math.max(14, design.chapterOpener.sizePt - 1) })}
                  >
                    <Minus size={12} />
                  </button>
                  <span style={{ fontSize: 12 }}>{design.chapterOpener.sizePt}pt</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => updateChapterOpener({ sizePt: Math.min(42, design.chapterOpener.sizePt + 1) })}
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.chapterOpener.align === 'left' ? 'btn-accent' : ''}`}
                    onClick={() => updateChapterOpener({ align: 'left' })}
                  >
                    <AlignLeft size={12} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.chapterOpener.align === 'center' ? 'btn-accent' : ''}`}
                    onClick={() => updateChapterOpener({ align: 'center' })}
                  >
                    <AlignCenter size={12} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.chapterOpener.align === 'right' ? 'btn-accent' : ''}`}
                    onClick={() => updateChapterOpener({ align: 'right' })}
                  >
                    <AlignRight size={12} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.chapterOpener.dropCap ? 'btn-accent' : ''}`}
                    onClick={() => updateChapterOpener({ dropCap: !design.chapterOpener.dropCap })}
                  >
                    Drop Cap
                  </button>
                </>
              )}

              {inspectorTab === 'headings' && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => updateHeadings({ h1SizePt: Math.max(11, design.headings.h1SizePt - 0.5) })}
                  >
                    <Minus size={12} />
                  </button>
                  <span style={{ fontSize: 12 }}>H1: {design.headings.h1SizePt}pt</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => updateHeadings({ h1SizePt: Math.min(28, design.headings.h1SizePt + 0.5) })}
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.headings.bold ? 'btn-accent' : ''}`}
                    onClick={() => updateHeadings({ bold: !design.headings.bold })}
                  >
                    <strong>B</strong>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.headings.italic ? 'btn-accent' : ''}`}
                    onClick={() => updateHeadings({ italic: !design.headings.italic })}
                  >
                    <em>I</em>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${design.headings.underlineRule ? 'btn-accent' : ''}`}
                    onClick={() => updateHeadings({ underlineRule: !design.headings.underlineRule })}
                  >
                    Rule
                  </button>
                </>
              )}

              {inspectorTab === 'body' && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      updateTypography({ fontSizePt: Math.max(8, Number((tplDraft.typography.fontSizePt - 0.5).toFixed(1))) })
                    }
                  >
                    <Minus size={12} />
                  </button>
                  <span style={{ fontSize: 12 }}>{tplDraft.typography.fontSizePt}pt</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      updateTypography({ fontSizePt: Math.min(18, Number((tplDraft.typography.fontSizePt + 0.5).toFixed(1))) })
                    }
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${tplDraft.typography.textAlign === 'justify' ? 'btn-accent' : ''}`}
                    onClick={() => updateTypography({ textAlign: 'justify' })}
                  >
                    <AlignJustify size={12} />
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${tplDraft.typography.textAlign === 'left' ? 'btn-accent' : ''}`}
                    onClick={() => updateTypography({ textAlign: 'left' })}
                  >
                    <AlignLeft size={12} />
                  </button>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    Leading: {tplDraft.typography.lineSpacing.toFixed(2)}
                  </span>
                </>
              )}

              {inspectorTab === 'quotes' && (
                <>
                  {(['italic-indent', 'accent-bar', 'tinted-box'] as const).map((qs) => (
                    <button
                      key={qs}
                      type="button"
                      className={`btn btn-sm ${design.quotes.style === qs ? 'btn-accent' : ''}`}
                      onClick={() => updateDesign({ quotes: { style: qs } })}
                    >
                      {qs === 'italic-indent' ? 'Italic' : qs === 'accent-bar' ? 'Accent Bar' : 'Tinted Box'}
                    </button>
                  ))}
                </>
              )}
            </div>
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
            <div className="design-spread-scroll">
              {tplDraft.renderMode === 'html' && tplDraft.customHtml?.css && (
                <style>{tplDraft.customHtml.css}</style>
              )}
              <div className="design-spread-grid">
                {/* LEFT PAGE: Title Page */}
                <div
                  className={`design-book-page design-editable ${inspectorTab === 'title' ? 'is-selected' : ''}`}
                  style={{
                    aspectRatio,
                    fontFamily: bodyFontCss,
                    color: design.colors.text,
                    border: design.titlePage.style === 'framed' ? `1.5px solid ${design.colors.accent}` : undefined,
                  }}
                  onClick={() => setInspectorTab('title')}
                >
                  <span className="design-element-tag">Title Page</span>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      height: '100%',
                      textAlign:
                        design.titlePage.style === 'modern-left' || design.titlePage.style === 'editorial-rule'
                          ? 'left'
                          : 'center',
                      padding: design.titlePage.style === 'framed' ? 14 : 6,
                      border:
                        design.titlePage.style === 'framed'
                          ? `1px solid ${design.colors.accent}`
                          : 'none',
                    }}
                  >
                    <div>
                      {design.titlePage.style === 'editorial-rule' && (
                        <div style={{ height: 3, background: design.colors.accent, marginBottom: 18 }} />
                      )}
                      <div
                        style={{
                          fontFamily: headingFontCss,
                          fontSize: `${Math.round(design.titlePage.titleSizePt * 0.92)}px`,
                          fontWeight: 700,
                          lineHeight: 1.15,
                          color: design.colors.heading,
                          textTransform: design.titlePage.uppercaseTitle ? 'uppercase' : 'none',
                          letterSpacing: design.titlePage.uppercaseTitle ? '0.06em' : '0',
                          marginTop: 22,
                        }}
                      >
                        {resolveBookTitle(project)}
                      </div>
                      {project.settings.bookMeta?.subtitle && (
                        <div
                          style={{
                            fontFamily: headingFontCss,
                            fontSize: `${Math.round(design.titlePage.subtitleSizePt * 0.95)}px`,
                            fontStyle: 'italic',
                            marginTop: 8,
                            color: design.colors.text,
                          }}
                        >
                          {project.settings.bookMeta.subtitle}
                        </div>
                      )}
                      {design.titlePage.showRule && (
                        <div
                          style={{
                            width:
                              design.titlePage.style === 'modern-left' || design.titlePage.style === 'editorial-rule'
                                ? '36%'
                                : '44%',
                            height: 1.5,
                            background: design.colors.accent,
                            margin:
                              design.titlePage.style === 'modern-left' || design.titlePage.style === 'editorial-rule'
                                ? '14px 0'
                                : '14px auto',
                          }}
                        />
                      )}
                      {design.titlePage.ornament?.trim() && (
                        <div style={{ color: design.colors.accent, fontSize: 16, marginTop: 10 }}>
                          {design.titlePage.ornament}
                        </div>
                      )}
                      {titleImgUrl && (
                        <img
                          src={titleImgUrl}
                          alt={resolveBookTitle(project)}
                          style={{
                            maxWidth: '42%',
                            maxHeight: 90,
                            objectFit: 'contain',
                            margin:
                              design.titlePage.style === 'modern-left' || design.titlePage.style === 'editorial-rule'
                                ? '12px 0'
                                : '12px auto',
                            display: 'block',
                          }}
                        />
                      )}
                    </div>

                    <div style={{ paddingBottom: 10 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: design.colors.heading }}>
                        {project.author || 'Author Name'}
                      </div>
                      {(project.settings.bookMeta?.publisher || project.settings.bookMeta?.edition) && (
                        <div style={{ fontSize: 11, opacity: 0.72, marginTop: 4 }}>
                          {[project.settings.bookMeta?.publisher, project.settings.bookMeta?.edition]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* RIGHT PAGE: Interactive Chapter Spread */}
                <div
                  className="design-book-page"
                  style={{
                    aspectRatio,
                    fontFamily: bodyFontCss,
                    color: design.colors.text,
                    fontSize: `${(tplDraft.typography.fontSizePt * 1.06).toFixed(1)}px`,
                    lineHeight: tplDraft.typography.lineSpacing,
                    textAlign: tplDraft.typography.textAlign,
                  }}
                >
                  {/* Chapter Opener Region */}
                  <div
                    className={`design-editable ${inspectorTab === 'chapter' ? 'is-selected' : ''}`}
                    style={{
                      textAlign: design.chapterOpener.style === 'centered-ornament' ? 'center' : design.chapterOpener.align,
                      paddingTop: Math.min(26, Math.max(4, Math.round(tplDraft.chapters.dropSpaceMm * 0.65))),
                      marginBottom: 14,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectorTab('chapter');
                    }}
                  >
                    <span className="design-element-tag">Chapter Opener</span>
                    {tplDraft.chapters.showNumbers !== false && (
                      <div
                        style={{
                          fontFamily: headingFontCss,
                          color: design.colors.accent,
                          fontSize: design.chapterOpener.style === 'big-number' ? 34 : 10,
                          fontWeight: design.chapterOpener.style === 'big-number' ? 700 : 600,
                          letterSpacing: design.chapterOpener.style === 'big-number' ? 0 : '0.14em',
                          textTransform: design.chapterOpener.style === 'big-number' ? 'none' : 'uppercase',
                          lineHeight: 1.05,
                          marginBottom: 4,
                        }}
                      >
                        {design.chapterOpener.style === 'big-number' ? '1' : 'Chapter 1'}
                      </div>
                    )}
                    <div
                      style={{
                        fontFamily: headingFontCss,
                        fontSize: `${Math.round(design.chapterOpener.sizePt * 0.9)}px`,
                        fontWeight: design.chapterOpener.style === 'centered-ornament' ? 500 : 700,
                        lineHeight: 1.18,
                        color: design.colors.heading,
                        textTransform: design.chapterOpener.uppercase ? 'uppercase' : 'none',
                        fontVariant: design.chapterOpener.smallCaps ? 'small-caps' : 'normal',
                      }}
                    >
                      {sample?.chapterTitle}
                    </div>
                    {design.chapterOpener.style === 'editorial-rule' && (
                      <div style={{ height: 1.5, background: design.colors.accent, marginTop: 8 }} />
                    )}
                    {design.chapterOpener.style === 'centered-ornament' && design.chapterOpener.ornament && (
                      <div style={{ color: design.colors.accent, fontSize: 11, marginTop: 6 }}>
                        {design.chapterOpener.ornament}
                      </div>
                    )}
                  </div>

                  {/* Body Text Region */}
                  <div
                    className={`design-editable ${inspectorTab === 'body' ? 'is-selected' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectorTab('body');
                    }}
                  >
                    <span className="design-element-tag">Body Text</span>
                    {sample?.paragraphs.slice(0, 2).map((para, idx) => (
                      <p
                        key={idx}
                        className={idx === 0 && design.chapterOpener.dropCap ? 'preview-dropcap' : ''}
                        style={
                          {
                            '--accent-dropcap': design.colors.accent,
                            marginTop: 0,
                            marginBottom: `${tplDraft.typography.paragraphSpacingEm}em`,
                            textIndent:
                              idx === 0 && design.chapterOpener.dropCap
                                ? 0
                                : idx === 0
                                ? 0
                                : `${tplDraft.typography.firstLineIndentEm}em`,
                          } as React.CSSProperties
                        }
                      >
                        {para}
                      </p>
                    ))}
                  </div>

                  {/* Scene Break Clickable Strip */}
                  <div
                    className={`design-editable ${inspectorTab === 'body' ? 'is-selected' : ''}`}
                    style={{
                      textAlign: 'center',
                      color: design.colors.accent,
                      fontSize: 12,
                      letterSpacing: '0.18em',
                      margin: '8px 0',
                      padding: '2px 0',
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectorTab('body');
                    }}
                  >
                    <span className="design-element-tag">Scene Break</span>
                    {tplDraft.chapters.continuationSeparator === 'ornament'
                      ? tplDraft.chapters.continuationOrnament || '* * *'
                      : tplDraft.chapters.continuationSeparator === 'blank-line'
                      ? '•   •   •'
                      : '·'}
                  </div>

                  {/* Subheading Region */}
                  <div
                    className={`design-editable ${inspectorTab === 'headings' ? 'is-selected' : ''}`}
                    style={{ marginTop: 6, marginBottom: 6 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectorTab('headings');
                    }}
                  >
                    <span className="design-element-tag">Headers (H1–H3)</span>
                    <div
                      style={{
                        fontFamily: headingFontCss,
                        fontSize: `${Math.round(design.headings.h1SizePt * 0.92)}px`,
                        color: design.colors.heading,
                        fontWeight: design.headings.bold ? 700 : 400,
                        fontStyle: design.headings.italic ? 'italic' : 'normal',
                        textTransform: design.headings.uppercase ? 'uppercase' : 'none',
                        borderBottom: design.headings.underlineRule ? `1px solid ${design.colors.accent}` : 'none',
                        paddingBottom: design.headings.underlineRule ? 2 : 0,
                      }}
                    >
                      {sample?.subheading}
                    </div>
                  </div>

                  {/* Block Quote Region */}
                  <div
                    className={`design-editable ${inspectorTab === 'quotes' ? 'is-selected' : ''}`}
                    style={{
                      marginTop: 8,
                      fontStyle: 'italic',
                      textIndent: 0,
                      padding:
                        design.quotes.style === 'tinted-box'
                          ? '8px 10px'
                          : design.quotes.style === 'accent-bar'
                          ? '2px 0 2px 10px'
                          : '2px 14px',
                      borderLeft:
                        design.quotes.style === 'accent-bar' || design.quotes.style === 'tinted-box'
                          ? `2.5px solid ${design.colors.accent}`
                          : 'none',
                      background:
                        design.quotes.style === 'tinted-box' ? 'rgba(47, 93, 138, 0.07)' : 'transparent',
                      borderRadius: design.quotes.style === 'tinted-box' ? 4 : 0,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectorTab('quotes');
                    }}
                  >
                    <span className="design-element-tag">Block Quote</span>
                    {sample?.quote}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right: Focused Design Inspector */}
        <aside className="design-inspector">
          <div className="design-inspector-tabs">
            {(
              [
                ['presets', 'Presets', <Sparkles size={12} key="p" />],
                ['title', 'Title', <Type size={12} key="t" />],
                ['chapter', 'Chapter', <BookOpen size={12} key="c" />],
                ['headings', 'Headers', <Type size={12} key="h" />],
                ['body', 'Text', <AlignJustify size={12} key="b" />],
                ['quotes', 'Quotes', <Eye size={12} key="q" />],
                ['colors', 'Colors', <Palette size={12} key="col" />],
                ['html', 'HTML/CSS', <Code2 size={12} key="html" />],
              ] as const
            ).map(([key, label, icon]) => (
              <button
                key={key}
                type="button"
                className={`design-insp-pill ${inspectorTab === key ? 'active' : ''}`}
                onClick={() => setInspectorTab(key)}
              >
                {icon} {label}
              </button>
            ))}
          </div>

          <div className="design-inspector-body">
            {inspectorTab === 'presets' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13 }}>Book Design Presets</strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setTplDraft(applyPresetToTemplate(tplDraft, 'classic-literary'))}
                  >
                    <RotateCcw size={12} /> Reset
                  </button>
                </div>
                {BOOK_DESIGN_PRESETS.map((preset) => {
                  const active = tplDraft.design?.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`preset-card ${active ? 'active' : ''}`}
                      onClick={() => setTplDraft(applyPresetToTemplate(tplDraft, preset.id))}
                    >
                      <div className="preset-swatch-row">
                        <span className="preset-swatch" style={{ background: preset.design.colors.text }} />
                        <span className="preset-swatch" style={{ background: preset.design.colors.heading }} />
                        <span className="preset-swatch" style={{ background: preset.design.colors.accent }} />
                        <span className="badge" style={{ marginLeft: 'auto', fontSize: 10 }}>
                          {preset.headingFont}
                        </span>
                      </div>
                      <strong style={{ fontSize: 13 }}>{preset.name}</strong>
                      <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{preset.tagline}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {inspectorTab === 'title' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <strong style={{ fontSize: 13 }}>Title Page Formatting</strong>
                <div>
                  <label className="entity-popover-label">Layout Style</label>
                  <select
                    className="select"
                    value={design.titlePage.style}
                    onChange={(e) => updateTitlePage({ style: e.target.value as TitlePageStyle })}
                  >
                    <option value="classic-centered">Classic Centered</option>
                    <option value="modern-left">Modern Left-Aligned</option>
                    <option value="editorial-rule">Editorial Top Rule</option>
                    <option value="framed">Framed Literary Box</option>
                  </select>
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">Title Size</label>
                    <strong>{design.titlePage.titleSizePt} pt</strong>
                  </div>
                  <input
                    type="range"
                    min={16}
                    max={52}
                    step={1}
                    value={design.titlePage.titleSizePt}
                    onChange={(e) => updateTitlePage({ titleSizePt: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">Subtitle Size</label>
                    <strong>{design.titlePage.subtitleSizePt} pt</strong>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={28}
                    step={1}
                    value={design.titlePage.subtitleSizePt}
                    onChange={(e) => updateTitlePage({ subtitleSizePt: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="entity-popover-label">Title Ornament</label>
                  <select
                    className="select"
                    value={design.titlePage.ornament}
                    onChange={(e) => updateTitlePage({ ornament: e.target.value })}
                  >
                    <option value="">None</option>
                    <option value="❧">Aldine Leaf (❧)</option>
                    <option value="✦">Fleuron (✦)</option>
                    <option value="* * *">Asterism (* * *)</option>
                    <option value="—">Em Rule (—)</option>
                  </select>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={design.titlePage.showRule}
                    onChange={(e) => updateTitlePage({ showRule: e.target.checked })}
                  />
                  Show accent rule below title
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={design.titlePage.uppercaseTitle}
                    onChange={(e) => updateTitlePage({ uppercaseTitle: e.target.checked })}
                  />
                  Uppercase title
                </label>
              </div>
            )}

            {inspectorTab === 'chapter' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <strong style={{ fontSize: 13 }}>Chapter Openers</strong>
                <div>
                  <label className="entity-popover-label">Opener Style</label>
                  <select
                    className="select"
                    value={design.chapterOpener.style}
                    onChange={(e) => updateChapterOpener({ style: e.target.value as ChapterOpenerStyle })}
                  >
                    <option value="classic">Classic Stacked</option>
                    <option value="centered-ornament">Centered + Ornament</option>
                    <option value="big-number">Oversized Chapter Numeral</option>
                    <option value="editorial-rule">Editorial Underline Rule</option>
                    <option value="modern-sans">Clean Inline Heading</option>
                  </select>
                </div>
                <div>
                  <label className="entity-popover-label">Alignment</label>
                  <div className="segmented-control">
                    {(['left', 'center', 'right'] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        className={`seg-btn ${design.chapterOpener.align === al ? 'active' : ''}`}
                        onClick={() => updateChapterOpener({ align: al })}
                      >
                        {al.charAt(0).toUpperCase() + al.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">Chapter Heading Size</label>
                    <strong>{design.chapterOpener.sizePt} pt</strong>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={42}
                    step={1}
                    value={design.chapterOpener.sizePt}
                    onChange={(e) => updateChapterOpener({ sizePt: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">Top Drop Space</label>
                    <strong>{tplDraft.chapters.dropSpaceMm} mm</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={45}
                    step={2}
                    value={tplDraft.chapters.dropSpaceMm}
                    onChange={(e) => updateChapters({ dropSpaceMm: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="entity-popover-label">Ornament</label>
                  <select
                    className="select"
                    value={design.chapterOpener.ornament}
                    onChange={(e) => updateChapterOpener({ ornament: e.target.value })}
                  >
                    <option value="">None</option>
                    <option value="* * *">* * *</option>
                    <option value="✦ ✦ ✦">✦ ✦ ✦</option>
                    <option value="❧">❧</option>
                    <option value="—">—</option>
                  </select>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={design.chapterOpener.dropCap}
                    onChange={(e) => updateChapterOpener({ dropCap: e.target.checked })}
                  />
                  Drop Cap (Initiale) on first paragraph
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={design.chapterOpener.smallCaps}
                    onChange={(e) => updateChapterOpener({ smallCaps: e.target.checked })}
                  />
                  Small Caps
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={design.chapterOpener.uppercase}
                    onChange={(e) => updateChapterOpener({ uppercase: e.target.checked })}
                  />
                  Uppercase
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={tplDraft.chapters.showNumbers}
                    onChange={(e) => updateChapters({ showNumbers: e.target.checked })}
                  />
                  Show Chapter Numbers
                </label>
              </div>
            )}

            {inspectorTab === 'headings' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <strong style={{ fontSize: 13 }}>Headers &amp; Subheaders (H1, H2, H3)</strong>
                <div>
                  <label className="entity-popover-label">Heading Font</label>
                  <FontSelect
                    value={tplDraft.typography.headingFont}
                    onChange={(fontFamily) => updateTypography({ headingFont: fontFamily })}
                  />
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">H1 / Section Size</label>
                    <strong>{design.headings.h1SizePt} pt</strong>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={28}
                    step={0.5}
                    value={design.headings.h1SizePt}
                    onChange={(e) => updateHeadings({ h1SizePt: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">H2 / Subheader Size</label>
                    <strong>{design.headings.h2SizePt} pt</strong>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={22}
                    step={0.5}
                    value={design.headings.h2SizePt}
                    onChange={(e) => updateHeadings({ h2SizePt: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">H3 / Minor Size</label>
                    <strong>{design.headings.h3SizePt} pt</strong>
                  </div>
                  <input
                    type="range"
                    min={9.5}
                    max={18}
                    step={0.5}
                    value={design.headings.h3SizePt}
                    onChange={(e) => updateHeadings({ h3SizePt: Number(e.target.value) })}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={design.headings.bold}
                    onChange={(e) => updateHeadings({ bold: e.target.checked })}
                  />
                  Bold Headings
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={design.headings.italic}
                    onChange={(e) => updateHeadings({ italic: e.target.checked })}
                  />
                  Italic Headings
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={design.headings.uppercase}
                    onChange={(e) => updateHeadings({ uppercase: e.target.checked })}
                  />
                  Small Caps / Uppercase
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={design.headings.underlineRule}
                    onChange={(e) => updateHeadings({ underlineRule: e.target.checked })}
                  />
                  Underline Rule on H1
                </label>
              </div>
            )}

            {inspectorTab === 'body' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <strong style={{ fontSize: 13 }}>Body Text, Paragraphs &amp; Scene Breaks</strong>
                <div>
                  <label className="entity-popover-label">Body Font</label>
                  <FontSelect
                    value={tplDraft.typography.bodyFont}
                    onChange={(fontFamily) => updateTypography({ bodyFont: fontFamily })}
                  />
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">Font Size</label>
                    <strong>{tplDraft.typography.fontSizePt} pt</strong>
                  </div>
                  <input
                    type="range"
                    min={8.5}
                    max={16}
                    step={0.5}
                    value={tplDraft.typography.fontSizePt}
                    onChange={(e) => updateTypography({ fontSizePt: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">Line Spacing</label>
                    <strong>{tplDraft.typography.lineSpacing.toFixed(2)}</strong>
                  </div>
                  <input
                    type="range"
                    min={1.05}
                    max={2.0}
                    step={0.05}
                    value={tplDraft.typography.lineSpacing}
                    onChange={(e) => updateTypography({ lineSpacing: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="entity-popover-label">Text Alignment</label>
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={`seg-btn ${tplDraft.typography.textAlign === 'justify' ? 'active' : ''}`}
                      onClick={() => updateTypography({ textAlign: 'justify' })}
                    >
                      Justified
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${tplDraft.typography.textAlign === 'left' ? 'active' : ''}`}
                      onClick={() => updateTypography({ textAlign: 'left' })}
                    >
                      Left / Ragged
                    </button>
                  </div>
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">First-Line Indent</label>
                    <strong>{tplDraft.typography.firstLineIndentEm.toFixed(1)} em</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2.5}
                    step={0.1}
                    value={tplDraft.typography.firstLineIndentEm}
                    onChange={(e) => updateTypography({ firstLineIndentEm: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <div className="range-row">
                    <label className="entity-popover-label">Paragraph Spacing</label>
                    <strong>{tplDraft.typography.paragraphSpacingEm.toFixed(2)} em</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={tplDraft.typography.paragraphSpacingEm}
                    onChange={(e) => updateTypography({ paragraphSpacingEm: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="entity-popover-label">Scene Break Style</label>
                  <select
                    className="select"
                    value={tplDraft.chapters.continuationSeparator ?? 'none'}
                    onChange={(e) =>
                      updateChapters({
                        continuationSeparator: e.target.value as 'none' | 'blank-line' | 'ornament',
                      })
                    }
                  >
                    <option value="none">Seamless Paragraph</option>
                    <option value="blank-line">Blank Space</option>
                    <option value="ornament">Scene Ornament</option>
                  </select>
                </div>
                {tplDraft.chapters.continuationSeparator === 'ornament' && (
                  <div>
                    <label className="entity-popover-label">Scene Ornament</label>
                    <select
                      className="select"
                      value={tplDraft.chapters.continuationOrnament ?? '* * *'}
                      onChange={(e) => updateChapters({ continuationOrnament: e.target.value })}
                    >
                      <option value="* * *">* * *</option>
                      <option value="✦ ✦ ✦">✦ ✦ ✦</option>
                      <option value="❧">❧</option>
                      <option value="—">—</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {inspectorTab === 'quotes' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <strong style={{ fontSize: 13 }}>Block Quote Formatting</strong>
                {(
                  [
                    ['italic-indent', 'Italic Indented', 'Classic literary indented quotation in italics.'],
                    ['accent-bar', 'Left Accent Bar', 'Crisp vertical accent line beside indented italic text.'],
                    ['tinted-box', 'Tinted Editorial Box', 'Subtle tinted callout card with left accent bar.'],
                  ] as Array<[QuoteStyle, string, string]>
                ).map(([key, title, desc]) => (
                  <button
                    key={key}
                    type="button"
                    className={`preset-card ${design.quotes.style === key ? 'active' : ''}`}
                    onClick={() => updateDesign({ quotes: { style: key } })}
                  >
                    <strong style={{ fontSize: 13 }}>{title}</strong>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{desc}</span>
                  </button>
                ))}
              </div>
            )}

            {inspectorTab === 'colors' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <strong style={{ fontSize: 13 }}>Book Color Palette</strong>
                <div>
                  <label className="entity-popover-label">Body Text Color</label>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="color"
                      className="input"
                      style={{ width: 52, height: 36, padding: 3 }}
                      value={design.colors.text}
                      onChange={(e) => updateColors({ text: e.target.value })}
                    />
                    <code style={{ fontSize: 12 }}>{design.colors.text}</code>
                  </div>
                </div>
                <div>
                  <label className="entity-popover-label">Headings &amp; Author Color</label>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="color"
                      className="input"
                      style={{ width: 52, height: 36, padding: 3 }}
                      value={design.colors.heading}
                      onChange={(e) => updateColors({ heading: e.target.value })}
                    />
                    <code style={{ fontSize: 12 }}>{design.colors.heading}</code>
                  </div>
                </div>
                <div>
                  <label className="entity-popover-label">Accent Color (Rules, Drop Caps, Bars)</label>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="color"
                      className="input"
                      style={{ width: 52, height: 36, padding: 3 }}
                      value={design.colors.accent}
                      onChange={(e) => updateColors({ accent: e.target.value })}
                    />
                    <code style={{ fontSize: 12 }}>{design.colors.accent}</code>
                  </div>
                </div>
              </div>
            )}

            {inspectorTab === 'html' && (
              <HtmlDesignEditor
                projectId={project.id}
                template={tplDraft}
                assets={tplDetail?.assets ?? []}
                onChange={setTplDraft}
                onUploadDesign={handleUploadHtmlDesign}
                onPreviewHtml={handlePreviewHtmlWindow}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
