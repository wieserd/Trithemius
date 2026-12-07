/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useState } from 'react';
import { BookOpen, Camera, ExternalLink, FileX2, ListOrdered, Sparkles, Users } from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import { broadcastLocalSync } from '../hooks/useProjectSync';
import { useI18n } from '../i18n';
import {
  BinderNode,
  BookMetadata,
  Entity,
  PageStartRule,
  ProjectMeta,
  TemplateDetail,
} from '../types';
import {
  PAGE_START_OPTIONS,
  getPageStartBadge,
  resolveBookTitle,
} from '../utils/bookStructure';
import { resolveClientRole } from '../utils/sectionRoles';

export function PageStartPillSelect({
  value,
  pageBreakBefore,
  titlePrefix,
  onChange,
}: {
  value?: PageStartRule;
  pageBreakBefore?: boolean;
  titlePrefix?: string;
  onChange: (next: PageStartRule) => void;
}) {
  const { t } = useI18n();
  const effective: PageStartRule =
    value && value !== 'auto' ? value : pageBreakBefore ? 'next' : 'auto';
  const badge = getPageStartBadge(value, pageBreakBefore);
  const opt = PAGE_START_OPTIONS.find((o) => o.value === effective);
  const label = opt ? t(opt.labelKey) : 'Auto';

  return (
    <span
      className={`sidebar-role-badge page-start-badge ${effective !== 'auto' ? `is-explicit start-${effective}` : 'is-auto'}`}
      title={`${titlePrefix ? `${titlePrefix}: ` : `${t('write.pageStart')}: `}${label}`}
      onClick={(e) => e.stopPropagation()}
    >
      <span>{badge || 'Auto'}</span>
      <select
        aria-label={`${t('write.pageStart')} ${titlePrefix ?? ''}`}
        className="sidebar-role-overlay"
        value={effective}
        onChange={(e) => onChange(e.target.value as PageStartRule)}
      >
        {PAGE_START_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {t(o.labelKey)}
          </option>
        ))}
      </select>
    </span>
  );
}

export function TitlePageCard({
  project,
  node,
  onRefresh,
  onChangePageStart,
}: {
  project: ProjectMeta;
  node: BinderNode;
  onRefresh: () => Promise<void>;
  onChangePageStart: (node: BinderNode, pageStart: PageStartRule) => void;
}) {
  const { t } = useI18n();
  const [meta, setMeta] = useState<BookMetadata>(project.settings.bookMeta ?? {});
  const [author, setAuthor] = useState(project.author ?? '');
  const [exportDate, setExportDate] = useState(project.settings.exportDate ?? '');
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    setMeta(project.settings.bookMeta ?? {});
    setAuthor(project.author ?? '');
    setExportDate(project.settings.exportDate ?? '');
  }, [project]);

  const effectiveTitle = resolveBookTitle(project);
  const titleImageUrl = project.settings.bookMeta?.titleImageFile
    ? `/api/projects/${encodeURIComponent(project.id)}/assets/book/${encodeURIComponent(
        project.settings.bookMeta.titleImageFile
      )}`
    : null;

  const persist = async () => {
    await api.updateProject(project.id, {
      author,
      settings: {
        ...project.settings,
        exportDate,
        bookMeta: {
          ...project.settings.bookMeta,
          ...meta,
          bookTitle: meta.bookTitle?.trim() || undefined,
          subtitle: meta.subtitle?.trim() || undefined,
          publisher: meta.publisher?.trim() || undefined,
          edition: meta.edition?.trim() || undefined,
          isbn: meta.isbn?.trim() || undefined,
        },
      },
    });
    broadcastLocalSync(project.id, 'project');
    await onRefresh();
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 1800);
  };

  return (
    <div className="special-page-card">
      <div className="special-page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="badge badge-primary">{t('card.titlePageBadge')}</span>
          <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            {t('card.titlePageSyncNote')} <strong>{project.title}</strong>
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <PageStartPillSelect
            value={node.pageStart}
            pageBreakBefore={node.pageBreakBefore}
            titlePrefix={node.title}
            onChange={(ps) => onChangePageStart(node, ps)}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => openDedicatedWindow(`/project/${project.id}/design`, `trithemius-design-${project.id}`)}
          >
            <Sparkles size={12} /> {t('nav.designStudio')}
          </button>
        </div>
      </div>

      <div className="special-title-preview-strip">
        <div className="special-title-preview-name">{meta.bookTitle?.trim() || effectiveTitle}</div>
        {meta.subtitle?.trim() && <div className="special-title-preview-sub">{meta.subtitle}</div>}
        <div className="special-title-preview-author">{author || t('card.author')}</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 10 }}>
        <div>
          <label className="entity-popover-label">{t('card.printedTitle')}</label>
          <input
            className="input"
            value={meta.bookTitle ?? ''}
            onChange={(e) => setMeta({ ...meta, bookTitle: e.target.value })}
            onBlur={() => void persist()}
            placeholder={`Default: ${project.title}`}
          />
        </div>
        <div>
          <label className="entity-popover-label">{t('card.subtitle')}</label>
          <input
            className="input"
            value={meta.subtitle ?? ''}
            onChange={(e) => setMeta({ ...meta, subtitle: e.target.value })}
            onBlur={() => void persist()}
            placeholder="Optional book subtitle"
          />
        </div>
        <div>
          <label className="entity-popover-label">{t('card.author')}</label>
          <input
            className="input"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            onBlur={() => void persist()}
            placeholder="Author name"
          />
        </div>
        <div>
          <label className="entity-popover-label">{t('card.publisher')}</label>
          <input
            className="input"
            value={meta.publisher ?? ''}
            onChange={(e) => setMeta({ ...meta, publisher: e.target.value })}
            onBlur={() => void persist()}
            placeholder="e.g. Literary Press"
          />
        </div>
        <div>
          <label className="entity-popover-label">{t('card.edition')}</label>
          <input
            className="input"
            value={meta.edition ?? ''}
            onChange={(e) => setMeta({ ...meta, edition: e.target.value })}
            onBlur={() => void persist()}
            placeholder="e.g. First Edition"
          />
        </div>
        <div>
          <label className="entity-popover-label">{t('card.pubDate')}</label>
          <input
            className="input"
            value={exportDate}
            onChange={(e) => setExportDate(e.target.value)}
            onBlur={() => void persist()}
            placeholder="Today"
          />
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {titleImageUrl && <img src={titleImageUrl} alt="Title Graphic" className="title-image-preview" />}
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Camera size={12} /> {titleImageUrl ? 'Change Title Image' : 'Upload Title Image / Crest'}
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.gif,image/*"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                await api.uploadBookTitleImage(project.id, f);
                broadcastLocalSync(project.id, 'project');
                await onRefresh();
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
                await onRefresh();
              }}
            >
              Remove
            </button>
          )}
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void persist()}>
          {savedFlag ? t('card.savedCheck') : t('card.saveTitleBtn')}
        </button>
      </div>
    </div>
  );
}

export function TocPreviewCard({
  project,
  node,
  activeTemplate,
  onChangePageStart,
  onSelectTarget,
}: {
  project: ProjectMeta;
  node: BinderNode;
  activeTemplate?: TemplateDetail | null;
  onChangePageStart: (node: BinderNode, pageStart: PageStartRule) => void;
  onSelectTarget: (nodeId: string) => void;
}) {
  const { t } = useI18n();
  const entries: Array<{ id: string; title: string; depth: number; role: string }> = [];
  const walk = (nodes: BinderNode[], depth = 0) => {
    for (const n of nodes) {
      if (!n.includeInCompile) continue;
      const role = resolveClientRole(n, depth, activeTemplate);
      if (role === 'part' || role === 'chapter' || role === 'section') {
        entries.push({ id: n.id, title: n.title, depth, role });
      }
      if (n.children?.length) walk(n.children, depth + 1);
    }
  };
  walk(project.binder, 0);

  return (
    <div className="special-page-card">
      <div className="special-page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ListOrdered size={15} style={{ color: 'var(--accent)' }} />
          <strong>{t('card.tocTitle')}</strong>
        </div>
        <PageStartPillSelect
          value={node.pageStart}
          pageBreakBefore={node.pageBreakBefore}
          titlePrefix={node.title}
          onChange={(ps) => onChangePageStart(node, ps)}
        />
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>{t('card.tocNote')}</div>
      {entries.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--ink-muted)', fontStyle: 'italic' }}>{t('card.tocEmpty')}</div>
      ) : (
        <ul className="toc-preview-list">
          {entries.map((entry) => (
            <li
              key={entry.id}
              style={{ paddingLeft: entry.depth * 18 }}
              onClick={() => onSelectTarget(entry.id)}
            >
              <span className="toc-preview-title">{entry.title}</span>
              <span className="toc-preview-dots" />
              <span className="toc-preview-role">{entry.role === 'part' ? 'Part' : entry.role === 'chapter' ? 'Ch.' : '§'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function BlankPageCard({
  node,
  onChangePageStart,
}: {
  node: BinderNode;
  onChangePageStart: (node: BinderNode, pageStart: PageStartRule) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="special-page-card special-blank-card">
      <div className="special-page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <FileX2 size={15} style={{ color: 'var(--ink-muted)' }} />
          <strong>{node.title || t('card.blankTitle')}</strong>
        </div>
        <PageStartPillSelect
          value={node.pageStart}
          pageBreakBefore={node.pageBreakBefore}
          titlePrefix={node.title}
          onChange={(ps) => onChangePageStart(node, ps)}
        />
      </div>
      <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{t('card.blankNote')}</div>
    </div>
  );
}

export function AutoEntitySectionCard({
  project,
  node,
  entities,
  onChangePageStart,
}: {
  project: ProjectMeta;
  node: BinderNode;
  entities: Entity[];
  onChangePageStart: (node: BinderNode, pageStart: PageStartRule) => void;
}) {
  const kind = node.specialKind ?? 'cast-list';
  const filtered =
    kind === 'cast-list'
      ? entities.filter((e) => e.kind === 'character')
      : kind === 'glossary'
      ? entities.filter((e) => e.kind !== 'character')
      : entities.filter((e) => e.includeInIndex);

  return (
    <div className="special-page-card">
      <div className="special-page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {kind === 'index' ? <BookOpen size={15} /> : <Users size={15} />}
          <strong>{node.title}</strong>
          <span className="badge">{filtered.length} entries</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <PageStartPillSelect
            value={node.pageStart}
            pageBreakBefore={node.pageBreakBefore}
            titlePrefix={node.title}
            onChange={(ps) => onChangePageStart(node, ps)}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => openDedicatedWindow(`/project/${project.id}/entities`, `trithemius-entities-${project.id}`)}
          >
            <ExternalLink size={12} /> Open Story Bible
          </button>
        </div>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
        {kind === 'cast-list' && 'Generates a formatted Cast of Characters at this exact book position.'}
        {kind === 'glossary' && 'Generates an alphabetical Glossary of places, terms, and concepts at this position.'}
        {kind === 'index' && 'Generates a back-of-book subject index with printed page numbers in PDF.'}
      </div>
    </div>
  );
}
