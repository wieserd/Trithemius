/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useRef, useState } from 'react';
import { Blocks, GitMerge, MoreHorizontal, Plus, Scissors, Type } from 'lucide-react';
import { openDedicatedWindow } from '../../api';
import {
  BinderNode,
  BlockDisplayMode,
  BookZone,
  ContentBlock,
  DocumentData,
  EditorialComment,
  Entity,
  EntityInsertSpec,
  Footnote,
  PageStartRule,
  ProjectMeta,
  ResolvedSectionRole,
  SectionRole,
  TemplateDetail,
  TipTapNode,
  UsageStat,
} from '../../types';
import { useI18n } from '../../i18n';
import { Editor } from '../../components/Editor';
import type { EditorSearchController } from '../../components/SearchHighlightExtension';
import type { EditorEditingController } from '../../components/RevisionMarkExtension';
import type { ProseLensConfig, ResolvedProseLang } from '../../utils/proseAnalyzer';
import type { ResolvedSmartTypographyPreset } from '../../components/SmartTypographyExtension';
import type { DictationLocale } from '../../utils/dictation';
import { StaticDocView } from '../../components/StaticDocView';
import {
  AutoEntitySectionCard,
  BlankPageCard,
  PageStartPillSelect,
  TitlePageCard,
  TocPreviewCard,
} from '../../components/SpecialPageCards';
import { resolveClientRole, ROLE_OPTIONS, roleLabelText } from '../../utils/sectionRoles';
import { getSpecialKindMeta } from '../../utils/bookStructure';
import {
  BLOCK_MOVE_MIME,
  BlockMovePayload,
  hasExternalFiles,
  isBlockDrag,
  isBlockMoveDrag,
  isEntityDrag,
} from '../../utils/binderTree';

interface WriteSectionItemProps {
  project: ProjectMeta;
  node: BinderNode;
  zone: BookZone;
  depth: number;
  viewMode: 'continuous' | 'single' | 'print';
  isActive: boolean;
  currentTitle: string;
  showDividerAfter: boolean;
  effectiveRole: ResolvedSectionRole;
  isContinuation: boolean;
  chapterNumber: number;
  hadContentBefore: boolean;
  activeTemplate: TemplateDetail | null;
  docData: DocumentData;
  docVersion: number;
  entities: Entity[];
  entityMap: Map<string, Entity>;
  blocks: ContentBlock[];
  blockMap: Map<string, ContentBlock>;
  footnotes: Footnote[];
  footnoteNumberMap: Map<string, number>;
  comments: EditorialComment[];
  focusCommentRequest?: { commentId: string; nonce: number } | null;
  blockDisplayMode: BlockDisplayMode;
  blockUsage: Record<string, UsageStat>;
  entityUsage: Record<string, UsageStat>;
  orderedDocIds: string[];
  pendingInsertBlock: { id: string; nonce: number } | null;
  pendingInsertEntity: (EntityInsertSpec & { nonce: number }) | null;
  editorFontFamily?: 'serif' | 'sans' | 'mono';
  smartTypographyEnabled?: boolean;
  smartTypographyPreset?: ResolvedSmartTypographyPreset;
  preferredDictationLocale?: DictationLocale;
  typewriterScroll?: boolean;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  autoFocusEditor: boolean;
  canvasDropAfterId: string | null;
  canvasDropDocId: string | null;
  setSectionRef: (nodeId: string, el: HTMLElement | null) => void;
  setActiveId: (id: string) => void;
  setAutoFocusEditor: (val: boolean) => void;
  setTitleDraft: (nodeId: string, title: string) => void;
  onTitleBlur: (node: BinderNode) => void;
  onInsertAfter: (afterNodeId: string) => void;
  onInsertInside: (parentId: string | null, type: 'folder' | 'doc') => void;
  onChangeRole: (node: BinderNode, role: SectionRole) => Promise<void>;
  onChangePageStart: (node: BinderNode, pageStart: PageStartRule) => Promise<void>;
  onTogglePageBreak: (node: BinderNode, pageBreakBefore: boolean) => Promise<void>;
  onConvertNodeToBlock: (node: BinderNode) => void;
  onSplitAtCursor: (docId: string, beforeDoc: TipTapNode, afterDoc: TipTapNode) => Promise<void>;
  onTriggerSplit?: (docId: string) => void;
  splitRequest?: { docId: string; nonce: number } | null;
  onConsumeSplitRequest?: () => void;
  showFormattingBar?: boolean;
  onToggleFormattingBar?: () => void;
  onSetShowFormattingBar?: (open: boolean) => void;
  onRegisterSearchController?: (ctrl: EditorSearchController | null) => void;
  trackChangesEnabled?: boolean;
  proseLensState?: { enabled: boolean; lang: ResolvedProseLang; lens: ProseLensConfig };
  onRegisterEditingController?: (ctrl: EditorEditingController | null) => void;
  onMergeWithNext?: (node: BinderNode) => void;
  canMergeWithNext?: boolean;
  shouldFocusTitle?: boolean;
  onClearFocusTitle?: () => void;
  onChangeBlockDisplayMode: (mode: BlockDisplayMode) => void;
  onScrollToAndActivate: (docId: string, focus?: boolean) => void;
  onScheduleDocSave: (docId: string, json: TipTapNode) => void;
  onRefreshAll: () => Promise<void>;
  onBumpPreviewNonce: () => void;
  setCanvasDropAfterId: (id: string | null) => void;
  setCanvasDropDocId: (id: string | null) => void;
  onDropImportAfter: (files: File[], afterNodeId: string) => void;
  onAppendEntityToDoc: (docId: string, spec: EntityInsertSpec) => Promise<void>;
  onAppendBlockToDoc: (docId: string, blockId: string) => Promise<void>;
  onRemoveBlockRefFromDoc: (docId: string, blockId: string, occurrenceIndex: number) => Promise<void>;
  onMoveBlockToDoc: (
    sourceDocId: string,
    targetDocId: string,
    blockId: string,
    occurrenceIndex: number,
    displayMode?: string
  ) => Promise<void>;
  onPendingDocDrop: (docId: string, docTitle: string, files: File[]) => void;
}

export function WriteSectionItem({
  project,
  node,
  zone,
  depth,
  viewMode,
  isActive,
  currentTitle,
  showDividerAfter,
  effectiveRole,
  isContinuation,
  chapterNumber,
  hadContentBefore,
  activeTemplate,
  docData,
  docVersion,
  entities,
  entityMap,
  blocks,
  blockMap,
  footnotes,
  footnoteNumberMap,
  comments,
  focusCommentRequest = null,
  blockDisplayMode,
  blockUsage,
  entityUsage,
  orderedDocIds,
  pendingInsertBlock,
  pendingInsertEntity,
  editorFontFamily,
  smartTypographyEnabled = true,
  smartTypographyPreset = 'en',
  preferredDictationLocale,
  typewriterScroll = false,
  scrollContainerRef,
  autoFocusEditor,
  canvasDropAfterId,
  canvasDropDocId,
  setSectionRef,
  setActiveId,
  setAutoFocusEditor,
  setTitleDraft,
  onTitleBlur,
  onInsertAfter,
  onInsertInside,
  onChangeRole,
  onChangePageStart,
  onTogglePageBreak,
  onConvertNodeToBlock,
  onSplitAtCursor,
  onTriggerSplit,
  splitRequest = null,
  onConsumeSplitRequest,
  showFormattingBar = false,
  onToggleFormattingBar,
  onSetShowFormattingBar,
  onRegisterSearchController,
  trackChangesEnabled = false,
  proseLensState,
  onRegisterEditingController,
  onMergeWithNext,
  canMergeWithNext = false,
  shouldFocusTitle = false,
  onClearFocusTitle,
  onChangeBlockDisplayMode,
  onScrollToAndActivate,
  onScheduleDocSave,
  onRefreshAll,
  onBumpPreviewNonce,
  setCanvasDropAfterId,
  setCanvasDropDocId,
  onDropImportAfter,
  onAppendEntityToDoc,
  onAppendBlockToDoc,
  onRemoveBlockRefFromDoc,
  onMoveBlockToDoc,
  onPendingDocDrop,
}: WriteSectionItemProps) {
  const { t } = useI18n();
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [actionsMenuOpen]);

  const roleTooltip = (role: ResolvedSectionRole): string => {
    switch (role) {
      case 'part':
        return 'Top-level book division (Part)';
      case 'chapter':
        return 'Starts a new chapter in print & e-book export';
      case 'continuation':
        return 'Continues the current chapter without a heading';
      case 'frontmatter':
        return 'Unnumbered section in Front or Back Matter';
      default:
        return 'Standard numbered or titled manuscript section';
    }
  };

  const renderSectionActions = (includeFormattingToggle: boolean) => (
    <div
      className="section-actions-wrap"
      ref={actionsMenuRef}
      onClick={(e) => e.stopPropagation()}
    >
      {includeFormattingToggle && isActive && onToggleFormattingBar && (
        <button
          type="button"
          className={`inline-role-select section-format-pill ${showFormattingBar ? 'is-active' : ''}`}
          title={showFormattingBar ? 'Hide formatting toolbar' : 'Show formatting toolbar'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onToggleFormattingBar}
        >
          <Type size={11} /> Format
        </button>
      )}
      <div className="section-menu-anchor">
        <button
          type="button"
          className="inline-role-select section-more-btn"
          aria-label="Section actions"
          title="Section actions (Split, Merge, Convert to Block)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setActionsMenuOpen((v) => !v)}
        >
          <MoreHorizontal size={13} />
        </button>
        {actionsMenuOpen && (
          <div className="section-actions-popover" role="menu">
            {isActive && onTriggerSplit && (
              <button
                type="button"
                className="section-actions-item"
                role="menuitem"
                onClick={() => {
                  setActionsMenuOpen(false);
                  onTriggerSplit(node.id);
                }}
              >
                <Scissors size={13} /> Split Section at Cursor
              </button>
            )}
            {canMergeWithNext && onMergeWithNext && (
              <button
                type="button"
                className="section-actions-item"
                role="menuitem"
                onClick={() => {
                  setActionsMenuOpen(false);
                  onMergeWithNext(node);
                }}
              >
                <GitMerge size={13} /> Merge with Next Section
              </button>
            )}
            <button
              type="button"
              className="section-actions-item"
              role="menuitem"
              onClick={() => {
                setActionsMenuOpen(false);
                onConvertNodeToBlock(node);
              }}
            >
              <Blocks size={13} /> Convert to Reusable Block…
            </button>
          </div>
        )}
      </div>
    </div>
  );

  useEffect(() => {
    if (shouldFocusTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
      onClearFocusTitle?.();
    }
  }, [shouldFocusTitle, onClearFocusTitle]);

  const kindMeta = zone !== 'body' ? getSpecialKindMeta(node.specialKind) : undefined;
  const isSpecialAutoCard =
    node.specialKind === 'title-page' ||
    node.specialKind === 'toc' ||
    node.specialKind === 'blank-page' ||
    node.specialKind === 'cast-list' ||
    node.specialKind === 'glossary' ||
    node.specialKind === 'index';

  const renderDivider = (afterId: string) => (
    <div
      data-drop-after-id={afterId}
      className={`insert-between ${canvasDropAfterId === afterId ? 'is-drop-target' : ''}`}
      onDragOver={(e) => {
        if (!hasExternalFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setCanvasDropAfterId(afterId);
        setCanvasDropDocId(null);
      }}
      onDragLeave={() => {
        if (canvasDropAfterId === afterId) setCanvasDropAfterId(null);
      }}
      onDrop={(e) => {
        if (!hasExternalFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        setCanvasDropAfterId(null);
        setCanvasDropDocId(null);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) onDropImportAfter(files, afterId);
      }}
    >
      <button
        type="button"
        className="insert-between-btn"
        onClick={() => onInsertAfter(afterId)}
      >
        <Plus size={12} /> Insert section here
      </button>
    </div>
  );

  if (isSpecialAutoCard && node.type === 'doc') {
    return (
      <div>
        <section
          ref={(el) => setSectionRef(node.id, el)}
          className={`continuous-section special-zone-section ${isActive ? 'is-active' : 'is-inactive'}`}
          onClick={() => setActiveId(node.id)}
        >
          {node.specialKind === 'title-page' && (
            <TitlePageCard
              project={project}
              node={node}
              onRefresh={onRefreshAll}
              onChangePageStart={onChangePageStart}
            />
          )}
          {node.specialKind === 'toc' && (
            <TocPreviewCard
              project={project}
              node={node}
              activeTemplate={activeTemplate}
              onChangePageStart={onChangePageStart}
              onSelectTarget={(dId) => onScrollToAndActivate(dId, true)}
            />
          )}
          {node.specialKind === 'blank-page' && (
            <BlankPageCard node={node} onChangePageStart={onChangePageStart} />
          )}
          {(node.specialKind === 'cast-list' ||
            node.specialKind === 'glossary' ||
            node.specialKind === 'index') && (
            <AutoEntitySectionCard
              project={project}
              node={node}
              entities={entities}
              onChangePageStart={onChangePageStart}
            />
          )}
        </section>
        {showDividerAfter && renderDivider(node.id)}
      </div>
    );
  }

  if (viewMode === 'print') {
    const sep =
      node.separatorBefore && node.separatorBefore !== 'auto'
        ? node.separatorBefore
        : activeTemplate?.chapters.continuationSeparator ?? 'none';

    if (node.type === 'folder') {
      return (
        <section
          ref={(el) => setSectionRef(node.id, el)}
          className={`paperback-section paperback-folder role-${effectiveRole} ${isActive ? 'is-active' : ''}`}
          onClick={() => setActiveId(node.id)}
        >
          {!isContinuation && (
            <div className="paperback-chapter-header">
              {effectiveRole === 'chapter' && activeTemplate?.chapters.showNumbers !== false && (
                <div className="paperback-chapter-eyebrow">Chapter {chapterNumber}</div>
              )}
              {effectiveRole === 'part' && <div className="paperback-chapter-eyebrow">Part</div>}
              <input
                className={`paperback-heading-input role-${effectiveRole}`}
                value={currentTitle}
                onChange={(e) => setTitleDraft(node.id, e.target.value)}
                onBlur={() => onTitleBlur(node)}
              />
            </div>
          )}
        </section>
      );
    }

    return (
      <section
        ref={(el) => setSectionRef(node.id, el)}
        className={`paperback-section role-${effectiveRole} ${isContinuation ? 'is-continuation' : ''} ${
          isActive ? 'is-active' : 'is-inactive'
        }`}
        onClick={() => {
          if (!isActive) {
            setAutoFocusEditor(true);
            setActiveId(node.id);
          }
        }}
      >
        {isContinuation && hadContentBefore && !node.pageBreakBefore && sep === 'blank-line' && (
          <div className="paperback-scene-gap" />
        )}
        {isContinuation && hadContentBefore && !node.pageBreakBefore && sep === 'ornament' && (
          <div className="paperback-scene-break">
            {activeTemplate?.chapters.continuationOrnament || '* * *'}
          </div>
        )}

        {!isContinuation ? (
          <div className="paperback-chapter-header">
            {effectiveRole === 'chapter' && activeTemplate?.chapters.showNumbers !== false && (
              <div className="paperback-chapter-eyebrow">Chapter {chapterNumber}</div>
            )}
            {effectiveRole === 'part' && <div className="paperback-chapter-eyebrow">Part</div>}
            <input
              ref={titleInputRef}
              className={`paperback-heading-input role-${effectiveRole}`}
              value={currentTitle}
              onChange={(e) => setTitleDraft(node.id, e.target.value)}
              onBlur={() => onTitleBlur(node)}
            />
          </div>
        ) : (
          <div className="paperback-hover-role" onClick={(e) => e.stopPropagation()}>
            <span>{currentTitle} (Part)</span>
            <select
              className="inline-role-select"
              value={node.compileRole ?? 'auto'}
              onChange={(e) => onChangeRole(node, e.target.value as SectionRole)}
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {renderSectionActions(true)}
          </div>
        )}

        {isActive ? (
          <Editor
            key={`${node.id}-${docVersion}`}
            projectId={project.id}
            docId={node.id}
            initialContent={docData.doc}
            entities={entities}
            blocks={blocks}
            showToolbar={showFormattingBar}
            floatingToolbar
            onChangeShowToolbar={onSetShowFormattingBar}
            blockDisplayMode="seamless"
            onChangeBlockDisplayMode={onChangeBlockDisplayMode}
            blockUsage={blockUsage}
            entityUsage={entityUsage}
            orderedDocIds={orderedDocIds}
            onNavigateToDoc={(dId) => onScrollToAndActivate(dId, true)}
            onBlockUpdated={async () => {
              await onRefreshAll();
              onBumpPreviewNonce();
            }}
            onEntityUpdated={async () => {
              await onRefreshAll();
              onBumpPreviewNonce();
            }}
            pendingInsertBlock={pendingInsertBlock}
            pendingInsertEntity={pendingInsertEntity}
            onSplitAtCursor={(before, after) => onSplitAtCursor(node.id, before, after)}
            splitRequest={splitRequest}
            onConsumeSplitRequest={onConsumeSplitRequest}
            onRegisterSearchController={onRegisterSearchController}
            trackChangesEnabled={trackChangesEnabled}
            proseLensState={proseLensState}
            onRegisterEditingController={onRegisterEditingController}
            fontFamily={editorFontFamily}
            smartTypographyEnabled={smartTypographyEnabled}
            smartTypographyPreset={smartTypographyPreset}
            preferredDictationLocale={preferredDictationLocale}
            typewriterScroll={typewriterScroll}
            scrollContainerRef={scrollContainerRef}
            autoFocus={autoFocusEditor}
            onChange={(json) => onScheduleDocSave(node.id, json)}
          />
        ) : (
          <StaticDocView
            projectId={project.id}
            doc={docData.doc}
            entities={entityMap}
            blocks={blockMap}
            blockDisplayMode="seamless"
            blockUsage={blockUsage}
            onOpenBlockWindow={(blkId) =>
              openDedicatedWindow(
                `/project/${project.id}/blocks?blockId=${encodeURIComponent(blkId)}`,
                `trithemius-blocks-${project.id}`,
                1040,
                740
              )
            }
            onNavigateToDoc={(dId) => onScrollToAndActivate(dId, true)}
            onRemoveBlockRef={(blkId, occIdx) => void onRemoveBlockRefFromDoc(node.id, blkId, occIdx)}
            fontFamily={editorFontFamily}
          />
        )}
      </section>
    );
  }

  if (node.type === 'folder') {
    return (
      <div>
        <section
          ref={(el) => setSectionRef(node.id, el)}
          className={`folder-divider ${viewMode === 'continuous' ? 'continuous-folder' : ''} depth-${Math.min(depth, 3)} ${isActive ? 'active' : ''}`}
          onClick={() => setActiveId(node.id)}
        >
          <div className="folder-divider-meta" onClick={(e) => e.stopPropagation()}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span className="badge is-tooltip-badge" title={roleTooltip(effectiveRole)}>
                {roleLabelText(effectiveRole)}
              </span>
              <select
                className="inline-role-select"
                aria-label={`Compile role for ${node.title}`}
                value={node.compileRole ?? 'auto'}
                onChange={(e) => onChangeRole(node, e.target.value as SectionRole)}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </span>
            <div className="section-actions-wrap" ref={actionsMenuRef}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onInsertInside(node.id, 'doc')}
              >
                <Plus size={12} /> Add Section Inside
              </button>
              <div className="section-menu-anchor">
                <button
                  type="button"
                  className="inline-role-select section-more-btn"
                  aria-label="Folder actions"
                  title="Folder actions"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setActionsMenuOpen((v) => !v)}
                >
                  <MoreHorizontal size={13} />
                </button>
                {actionsMenuOpen && (
                  <div className="section-actions-popover" role="menu">
                    <button
                      type="button"
                      className="section-actions-item"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        onConvertNodeToBlock(node);
                      }}
                    >
                      <Blocks size={13} /> Convert Folder to Block(s)…
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          <input
            className="folder-title-input"
            value={currentTitle}
            onChange={(e) => setTitleDraft(node.id, e.target.value)}
            onBlur={() => onTitleBlur(node)}
            placeholder="Folder title…"
          />
        </section>

        {showDividerAfter && renderDivider(node.id)}
      </div>
    );
  }

  return (
    <div>
      <section
        ref={(el) => setSectionRef(node.id, el)}
        data-drop-doc-id={node.id}
        data-drop-doc-title={node.title}
        onDragOver={(e) => {
          if (e.defaultPrevented) {
            if (canvasDropDocId === node.id) setCanvasDropDocId(null);
            return;
          }
          const isMove = isBlockMoveDrag(e.dataTransfer);
          if (
            !isMove &&
            !hasExternalFiles(e.dataTransfer) &&
            !isBlockDrag(e.dataTransfer) &&
            !isEntityDrag(e.dataTransfer)
          ) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = isMove ? 'move' : 'copy';
          setCanvasDropDocId(node.id);
          setCanvasDropAfterId(null);
        }}
        onDragLeave={() => {
          if (canvasDropDocId === node.id) setCanvasDropDocId(null);
        }}
        onDrop={(e) => {
          if (e.defaultPrevented) {
            setCanvasDropDocId(null);
            return;
          }
          if (isBlockMoveDrag(e.dataTransfer)) {
            const raw = e.dataTransfer.getData(BLOCK_MOVE_MIME);
            if (!raw) return;
            e.preventDefault();
            e.stopPropagation();
            setCanvasDropDocId(null);
            setCanvasDropAfterId(null);
            try {
              const payload = JSON.parse(raw) as BlockMovePayload;
              if (payload?.blockId && payload.sourceDocId && payload.sourceDocId !== node.id) {
                void onMoveBlockToDoc(
                  payload.sourceDocId,
                  node.id,
                  payload.blockId,
                  payload.occurrenceIndex,
                  payload.displayMode
                );
              }
            } catch {
              // ignore invalid move payload
            }
            return;
          }
          if (isEntityDrag(e.dataTransfer)) {
            const raw = e.dataTransfer.getData('application/x-trithemius-entity');
            if (!raw) return;
            e.preventDefault();
            e.stopPropagation();
            setCanvasDropDocId(null);
            setCanvasDropAfterId(null);
            let spec: EntityInsertSpec = { entityId: raw };
            try {
              const parsed = JSON.parse(raw) as Partial<EntityInsertSpec>;
              if (parsed.entityId) spec = { entityId: parsed.entityId, ...parsed };
            } catch {
              // ignore
            }
            void onAppendEntityToDoc(node.id, spec);
            return;
          }
          if (isBlockDrag(e.dataTransfer)) {
            const blkId = e.dataTransfer.getData('application/x-trithemius-block');
            if (!blkId) return;
            e.preventDefault();
            e.stopPropagation();
            setCanvasDropDocId(null);
            setCanvasDropAfterId(null);
            void onAppendBlockToDoc(node.id, blkId);
            return;
          }
          if (!hasExternalFiles(e.dataTransfer)) return;
          e.preventDefault();
          e.stopPropagation();
          setCanvasDropDocId(null);
          setCanvasDropAfterId(null);
          const files = Array.from(e.dataTransfer.files);
          if (files.length > 0) {
            onPendingDocDrop(node.id, node.title, files);
          }
        }}
        className={`${viewMode === 'continuous' ? 'continuous-section' : 'writing-paper section-sheet'} ${isContinuation ? 'is-continuation' : ''} ${isActive ? 'is-active' : 'is-inactive'} ${canvasDropDocId === node.id ? 'is-doc-drop-target' : ''}`}
        onClick={() => {
          if (!isActive) {
            setAutoFocusEditor(true);
            setActiveId(node.id);
          }
        }}
      >
        {isContinuation && viewMode === 'continuous' ? (
          <div className="continuation-working-header section-sticky-header" onClick={(e) => e.stopPropagation()}>
            <span className="continuation-tag" title="Text only: excluded as a heading during PDF & EPUB export">
              Part · No Heading
            </span>
            <input
              ref={titleInputRef}
              className="continuation-title-input"
              value={currentTitle}
              onChange={(e) => setTitleDraft(node.id, e.target.value)}
              onBlur={() => onTitleBlur(node)}
              placeholder="Working section note (hidden on export)…"
            />
            <div className="inline-role-controls">
              <select
                className="inline-role-select"
                aria-label={`Compile role for ${node.title}`}
                value={node.compileRole ?? 'auto'}
                onChange={(e) => onChangeRole(node, e.target.value as SectionRole)}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <label className="inline-pagebreak-toggle" title="Start this part on a fresh page in PDF/EPUB">
                <input
                  type="checkbox"
                  checked={Boolean(node.pageBreakBefore)}
                  onChange={(e) => onTogglePageBreak(node, e.target.checked)}
                />
                Page break
              </label>
              {renderSectionActions(true)}
            </div>
          </div>
        ) : (
          <div className="section-sticky-header">
            <div className="doc-role-bar" onClick={(e) => e.stopPropagation()}>
              {zone !== 'body' && kindMeta ? (
                <span
                  className="badge badge-primary is-tooltip-badge"
                  title={kindMeta.hint || kindMeta.label}
                >
                  {kindMeta.label}
                </span>
              ) : (
                <>
                  <span className="badge is-tooltip-badge" title={roleTooltip(effectiveRole)}>
                    {roleLabelText(effectiveRole)}
                  </span>
                  <select
                    className="inline-role-select"
                    aria-label={`Compile role for ${node.title}`}
                    value={node.compileRole ?? 'auto'}
                    onChange={(e) => onChangeRole(node, e.target.value as SectionRole)}
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{t('write.pageStart')}:</span>
                <PageStartPillSelect
                  value={node.pageStart}
                  pageBreakBefore={node.pageBreakBefore}
                  titlePrefix={node.title}
                  onChange={(ps) => onChangePageStart(node, ps)}
                />
              </span>
              {renderSectionActions(true)}
            </div>
            <input
              ref={titleInputRef}
              className="doc-title-input"
              value={currentTitle}
              onChange={(e) => setTitleDraft(node.id, e.target.value)}
              onBlur={() => onTitleBlur(node)}
              placeholder="Section title…"
            />
          </div>
        )}

        {isActive ? (
          <Editor
            key={`${node.id}-${docVersion}`}
            projectId={project.id}
            docId={node.id}
            initialContent={docData.doc}
            entities={entities}
            blocks={blocks}
            footnotes={footnotes}
            footnoteNumbers={footnoteNumberMap}
            comments={comments}
            focusCommentRequest={isActive ? focusCommentRequest : null}
            showToolbar={showFormattingBar}
            floatingToolbar
            onChangeShowToolbar={onSetShowFormattingBar}
            blockDisplayMode={blockDisplayMode}
            onChangeBlockDisplayMode={onChangeBlockDisplayMode}
            blockUsage={blockUsage}
            entityUsage={entityUsage}
            orderedDocIds={orderedDocIds}
            onNavigateToDoc={(dId) => onScrollToAndActivate(dId, true)}
            onBlockUpdated={async () => {
              await onRefreshAll();
              onBumpPreviewNonce();
            }}
            onEntityUpdated={async () => {
              await onRefreshAll();
              onBumpPreviewNonce();
            }}
            onFootnoteUpdated={async () => {
              await onRefreshAll();
              onBumpPreviewNonce();
            }}
            onCommentUpdated={onRefreshAll}
            onBlockMovedFromOtherDoc={(srcDocId, blkId, occIdx) =>
              onRemoveBlockRefFromDoc(srcDocId, blkId, occIdx)
            }
            pendingInsertBlock={pendingInsertBlock}
            pendingInsertEntity={pendingInsertEntity}
            onSplitAtCursor={(before, after) => onSplitAtCursor(node.id, before, after)}
            splitRequest={splitRequest}
            onConsumeSplitRequest={onConsumeSplitRequest}
            onRegisterSearchController={onRegisterSearchController}
            trackChangesEnabled={trackChangesEnabled}
            proseLensState={proseLensState}
            onRegisterEditingController={onRegisterEditingController}
            fontFamily={editorFontFamily}
            smartTypographyEnabled={smartTypographyEnabled}
            smartTypographyPreset={smartTypographyPreset}
            preferredDictationLocale={preferredDictationLocale}
            typewriterScroll={typewriterScroll}
            scrollContainerRef={scrollContainerRef}
            autoFocus={autoFocusEditor}
            onChange={(json) => onScheduleDocSave(node.id, json)}
          />
        ) : (
          <StaticDocView
            projectId={project.id}
            docId={node.id}
            doc={docData.doc}
            entities={entityMap}
            blocks={blockMap}
            footnoteNumbers={footnoteNumberMap}
            blockDisplayMode={blockDisplayMode}
            blockUsage={blockUsage}
            onOpenBlockWindow={(blkId) =>
              openDedicatedWindow(
                `/project/${project.id}/blocks?blockId=${encodeURIComponent(blkId)}`,
                `trithemius-blocks-${project.id}`,
                1040,
                740
              )
            }
            onNavigateToDoc={(dId) => onScrollToAndActivate(dId, true)}
            onRemoveBlockRef={(blkId, occIdx) => void onRemoveBlockRefFromDoc(node.id, blkId, occIdx)}
            fontFamily={editorFontFamily}
          />
        )}
      </section>

      {showDividerAfter && renderDivider(node.id)}
    </div>
  );
}
