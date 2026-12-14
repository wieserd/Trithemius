/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useState } from 'react';
import { ArrowLeftRight, Columns2, Maximize2, Type, X } from 'lucide-react';
import {
  BinderNode,
  BlockDisplayMode,
  ContentBlock,
  DocumentData,
  EditorialComment,
  Entity,
  Footnote,
  ProjectMeta,
  TipTapNode,
  UsageStat,
} from '../../types';
import { Editor } from '../../components/Editor';
import { StaticDocView } from '../../components/StaticDocView';
import type { ResolvedSmartTypographyPreset } from '../../components/SmartTypographyExtension';
import type { DictationLocale } from '../../utils/dictation';
import { FlatItem } from './writeHelpers';

interface SplitEditorPaneProps {
  project: ProjectMeta;
  splitDocId: string;
  activeDocId: string | null;
  editableItems: FlatItem[];
  docsMap: Record<string, DocumentData>;
  docVersions: Record<string, number>;
  entities: Entity[];
  entityMap: Map<string, Entity>;
  blocks: ContentBlock[];
  blockMap: Map<string, ContentBlock>;
  footnotes: Footnote[];
  footnoteNumberMap: Map<string, number>;
  comments: EditorialComment[];
  blockDisplayMode: BlockDisplayMode;
  blockUsage: Record<string, UsageStat>;
  entityUsage: Record<string, UsageStat>;
  orderedDocIds: string[];
  editorFontFamily?: 'serif' | 'sans' | 'mono';
  smartTypographyEnabled?: boolean;
  smartTypographyPreset?: ResolvedSmartTypographyPreset;
  preferredDictationLocale?: DictationLocale;
  typewriterScroll?: boolean;
  onSelectSplitDoc: (docId: string) => void;
  onSwapWithMain: () => void;
  onOpenInMain: (docId: string) => void;
  onClose: () => void;
  onScheduleDocSave: (docId: string, json: TipTapNode) => void;
  onRefreshAll: () => Promise<void>;
  onBumpPreviewNonce: () => void;
  onChangeBlockDisplayMode: (mode: BlockDisplayMode) => void;
  onRemoveBlockRefFromDoc: (docId: string, blockId: string, occIdx: number) => Promise<void>;
}

export function SplitEditorPane({
  project,
  splitDocId,
  activeDocId,
  editableItems,
  docsMap,
  docVersions,
  entities,
  entityMap,
  blocks,
  blockMap,
  footnotes,
  footnoteNumberMap,
  comments,
  blockDisplayMode,
  blockUsage,
  entityUsage,
  orderedDocIds,
  editorFontFamily,
  smartTypographyEnabled = true,
  smartTypographyPreset = 'en',
  preferredDictationLocale,
  typewriterScroll = false,
  onSelectSplitDoc,
  onSwapWithMain,
  onOpenInMain,
  onClose,
  onScheduleDocSave,
  onRefreshAll,
  onBumpPreviewNonce,
  onChangeBlockDisplayMode,
  onRemoveBlockRefFromDoc,
}: SplitEditorPaneProps) {
  const [splitShowToolbar, setSplitShowToolbar] = useState(false);

  const selectedItem = editableItems.find((i) => i.node.id === splitDocId) ?? editableItems[0] ?? null;
  const resolvedId = selectedItem?.node.id ?? splitDocId;
  const docData = docsMap[resolvedId];
  const sameAsMain = Boolean(activeDocId && resolvedId === activeDocId);

  const frontDocs = editableItems.filter((i) => i.zone === 'front');
  const bodyDocs = editableItems.filter((i) => i.zone === 'body');
  const backDocs = editableItems.filter((i) => i.zone === 'back');

  const renderGroup = (label: string, list: FlatItem[]) => {
    if (list.length === 0) return null;
    return (
      <optgroup label={label}>
        {list.map((it) => {
          const prefix = it.trail.length > 1 ? `${it.trail[it.trail.length - 2].title} › ` : '';
          return (
            <option key={it.node.id} value={it.node.id}>
              {prefix}
              {it.node.title}
            </option>
          );
        })}
      </optgroup>
    );
  };

  return (
    <aside className="split-editor-pane" aria-label="Split Editor Pane">
      <div className="split-editor-header">
        <span className="split-editor-badge">
          <Columns2 size={13} /> Split
        </span>
        <select
          className="select split-editor-select"
          value={resolvedId}
          onChange={(e) => onSelectSplitDoc(e.target.value)}
          title="Choose document to view or edit in Split Pane"
        >
          {renderGroup('Front Matter', frontDocs)}
          {renderGroup('Manuscript', bodyDocs)}
          {renderGroup('Back Matter', backDocs)}
        </select>

        {!sameAsMain && (
          <button
            type="button"
            className={`btn btn-ghost btn-sm ${splitShowToolbar ? 'active-pill' : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setSplitShowToolbar((v) => !v)}
            title="Show floating formatting menu for split editor"
          >
            <Type size={12} /> Format
          </button>
        )}

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onSwapWithMain}
          disabled={!activeDocId || sameAsMain}
          title="Swap active document between main and split panes"
        >
          <ArrowLeftRight size={13} />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => onOpenInMain(resolvedId)}
          title="Focus this section in the main editor"
        >
          <Maximize2 size={12} />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          title="Close Split View (⌘⇧\)"
          aria-label="Close Split View"
        >
          <X size={14} />
        </button>
      </div>

      <div className="split-editor-body">
        {!docData ? (
          <div className="split-editor-empty">Select a document from the dropdown to edit side-by-side.</div>
        ) : sameAsMain ? (
          <div className="split-editor-paper">
            <div className="split-mirror-banner">
              This section is active in the main editor (live read-only mirror here to prevent edit conflicts).
            </div>
            <h2 className="split-mirror-title">{selectedItem?.node.title}</h2>
            <StaticDocView
              projectId={project.id}
              docId={resolvedId}
              doc={docData.doc}
              entities={entityMap}
              blocks={blockMap}
              footnoteNumbers={footnoteNumberMap}
              fontFamily={editorFontFamily}
              blockDisplayMode={blockDisplayMode}
              blockUsage={blockUsage}
            />
          </div>
        ) : (
          <div className="split-editor-paper">
            <h2 className="split-mirror-title">{selectedItem?.node.title}</h2>
            <Editor
              key={`split-${resolvedId}-${docVersions[resolvedId] ?? 0}`}
              projectId={project.id}
              docId={resolvedId}
              initialContent={docData.doc}
              entities={entities}
              blocks={blocks}
              footnotes={footnotes}
              footnoteNumbers={footnoteNumberMap}
              comments={comments}
              showToolbar={splitShowToolbar}
              floatingToolbar
              onChangeShowToolbar={setSplitShowToolbar}
              blockDisplayMode={blockDisplayMode}
              onChangeBlockDisplayMode={onChangeBlockDisplayMode}
              blockUsage={blockUsage}
              entityUsage={entityUsage}
              orderedDocIds={orderedDocIds}
              onNavigateToDoc={onOpenInMain}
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
              fontFamily={editorFontFamily}
              smartTypographyEnabled={smartTypographyEnabled}
              smartTypographyPreset={smartTypographyPreset}
              preferredDictationLocale={preferredDictationLocale}
              typewriterScroll={typewriterScroll}
              onChange={(json) => onScheduleDocSave(resolvedId, json)}
            />
          </div>
        )}
      </div>
    </aside>
  );
}

export function pickSplitCandidateDocId(
  items: FlatItem[],
  activeDocId: string | null,
  currentSplitId: string | null
): string | null {
  const docs = items.filter((i) => i.node.type === 'doc');
  if (docs.length === 0) return null;
  if (currentSplitId && docs.some((d) => d.node.id === currentSplitId) && currentSplitId !== activeDocId) {
    return currentSplitId;
  }
  const idx = activeDocId ? docs.findIndex((d) => d.node.id === activeDocId) : -1;
  if (idx >= 0 && docs.length > 1) {
    return docs[(idx + 1) % docs.length].node.id;
  }
  return docs[0].node.id;
}

export function findNodeZone(
  project: ProjectMeta,
  nodeId: string
): 'front' | 'body' | 'back' | null {
  const has = (list: BinderNode[]): boolean =>
    list.some((n) => n.id === nodeId || (n.children ? has(n.children) : false));
  if (has(project.frontMatter ?? [])) return 'front';
  if (has(project.binder)) return 'body';
  if (has(project.backMatter ?? [])) return 'back';
  return null;
}
