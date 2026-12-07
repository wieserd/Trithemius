/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { GripVertical, PanelLeft, PanelRight, X } from 'lucide-react';
import {
  BinderNode,
  BookZone,
  ContentBlock,
  Entity,
  EntityInsertSpec,
  Footnote,
  FootnoteLocation,
  PageStartRule,
  ProjectMeta,
  SectionRole,
  SpecialPageKind,
  TemplateDetail,
  UsageStat,
} from '../../types';
import { StructureSidebar } from '../../components/StructureSidebar';
import { BlocksSidebarPanel } from '../../components/BlocksSidebarPanel';
import { EntitiesSidebarPanel } from '../../components/EntitiesSidebarPanel';
import { FootnotesSidebarPanel } from '../../components/FootnotesSidebarPanel';
import { InsertNodePayload } from '../../components/SectionActionMenu';
import { DropImportPayload, isPanelDrag } from '../../utils/binderTree';
import { DockSide, DockState, PanelKey } from './writeHelpers';

interface DockSidebarRailProps {
  side: 'left' | 'right';
  dockState: DockState;
  activeTab: PanelKey;
  setActiveTab: (panel: PanelKey) => void;
  setDraggingPanel: (panel: PanelKey | null) => void;
  setHoverSnapSide: (side: 'left' | 'right' | null) => void;
  movePanel: (panel: PanelKey, side: DockSide) => void;
  project: ProjectMeta;
  entities: Entity[];
  blocks: ContentBlock[];
  footnotes: Footnote[];
  footnoteLocations: FootnoteLocation[];
  entityUsage: Record<string, UsageStat>;
  blockUsage: Record<string, UsageStat>;
  effectiveActiveId: string | null;
  activeEditableDocId: string | null;
  orderedDocIds: string[];
  totalWords: number;
  activeTemplate: TemplateDetail | null;
  onSelectNode: (node: BinderNode) => void;
  onInsertAfter: (afterNodeId: string) => void;
  onInsertInside: (parentId: string | null, type: 'folder' | 'doc') => void;
  onCreateZoneNode: (
    zone: BookZone,
    specialKind: SpecialPageKind,
    title: string,
    pageStart: PageStartRule
  ) => Promise<void>;
  onInsertItem: (payload: InsertNodePayload) => Promise<void>;
  onConvertToBlock?: (node: BinderNode) => void;
  onSplitNode?: (node: BinderNode) => void;
  canSplitNode?: (node: BinderNode) => boolean;
  onMergeWithNext?: (node: BinderNode) => void;
  canMergeWithNext?: (node: BinderNode) => boolean;
  onTrashNode: (node: BinderNode) => Promise<void>;
  onApplyFrontPreset: (presetId: 'classic-literary' | 'compact-novel' | 'nonfiction') => Promise<void>;
  onChangeRole: (node: BinderNode, role: SectionRole) => Promise<void>;
  onChangePageStart: (node: BinderNode, pageStart: PageStartRule) => Promise<void>;
  onReorderBinder: (nextBinder: BinderNode[]) => Promise<void>;
  onReorderZones: (nextZones: {
    frontMatter: BinderNode[];
    binder: BinderNode[];
    backMatter: BinderNode[];
  }) => Promise<void>;
  onDropFiles: (payload: DropImportPayload) => Promise<void>;
  onInsertBlock: (blockId: string) => void;
  onInsertEntity: (spec: EntityInsertSpec) => void;
  onNavigateToDoc: (docId: string) => void;
  onRefresh: () => Promise<void>;
}

export function DockSidebarRail({
  side,
  dockState,
  activeTab,
  setActiveTab,
  setDraggingPanel,
  setHoverSnapSide,
  movePanel,
  project,
  entities,
  blocks,
  footnotes,
  footnoteLocations,
  entityUsage,
  blockUsage,
  effectiveActiveId,
  activeEditableDocId,
  orderedDocIds,
  totalWords,
  activeTemplate,
  onSelectNode,
  onInsertAfter,
  onInsertInside,
  onCreateZoneNode,
  onInsertItem,
  onConvertToBlock,
  onSplitNode,
  canSplitNode,
  onMergeWithNext,
  canMergeWithNext,
  onTrashNode,
  onApplyFrontPreset,
  onChangeRole,
  onChangePageStart,
  onReorderBinder,
  onReorderZones,
  onDropFiles,
  onInsertBlock,
  onInsertEntity,
  onNavigateToDoc,
  onRefresh,
}: DockSidebarRailProps) {
  const panelTitle = (p: PanelKey) =>
    p === 'structure'
      ? 'Structure'
      : p === 'blocks'
      ? `Blocks (${blocks.length})`
      : p === 'entities'
      ? `Entities (${entities.length})`
      : `Footnotes (${footnotes.length})`;

  const visiblePanels: PanelKey[] = (['structure', 'blocks', 'entities', 'footnotes'] as PanelKey[]).filter(
    (p) => dockState[p] === side
  );
  if (visiblePanels.length === 0) return null;

  const shownPanel: PanelKey = visiblePanels.includes(activeTab) ? activeTab : visiblePanels[0];
  const oppositeSide: 'left' | 'right' = side === 'left' ? 'right' : 'left';

  return (
    <aside className={`structure-sidebar ${side === 'right' ? 'is-right-dock' : ''}`}>
      <div className="dock-header-bar">
        {visiblePanels.length > 1 ? (
          <div
            className="sidebar-tabs"
            style={{
              flex: 1,
              borderBottom: 'none',
              gridTemplateColumns: `repeat(${visiblePanels.length}, 1fr)`,
            }}
          >
            {visiblePanels.map((p) => (
              <button
                key={p}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-trithemius-panel', p);
                  e.dataTransfer.effectAllowed = 'move';
                  setDraggingPanel(p);
                }}
                onDragEnd={() => {
                  setDraggingPanel(null);
                  setHoverSnapSide(null);
                }}
                className={`sidebar-tab-btn ${shownPanel === p ? 'active' : ''}`}
                onClick={() => setActiveTab(p)}
                title={`Click to view ${panelTitle(p)} or drag tab to snap to left/right edge`}
              >
                <GripVertical size={11} style={{ opacity: 0.5 }} /> {panelTitle(p)}
              </button>
            ))}
          </div>
        ) : (
          <div
            className="dock-single-title"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-trithemius-panel', shownPanel);
              e.dataTransfer.effectAllowed = 'move';
              setDraggingPanel(shownPanel);
            }}
            onDragEnd={() => {
              setDraggingPanel(null);
              setHoverSnapSide(null);
            }}
            title={
              side === 'left'
                ? 'Drag to snap this panel to the left or right side'
                : 'Drag to snap this panel to left or right'
            }
          >
            <GripVertical size={13} style={{ opacity: 0.55 }} />
            {panelTitle(shownPanel)}
          </div>
        )}

        <div className="dock-controls">
          <button
            type="button"
            className="sidebar-action-btn"
            title={`Snap ${panelTitle(shownPanel)} to ${oppositeSide} side`}
            onClick={() => movePanel(shownPanel, oppositeSide)}
          >
            {side === 'left' ? <PanelRight size={13} /> : <PanelLeft size={13} />}
          </button>
          <button
            type="button"
            className="sidebar-action-btn"
            title={`Hide ${panelTitle(shownPanel)} panel`}
            onClick={() => movePanel(shownPanel, 'hidden')}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {shownPanel === 'structure' ? (
        <StructureSidebar
          embedded
          projectId={project.id}
          project={project}
          frontMatter={project.frontMatter}
          binder={project.binder}
          backMatter={project.backMatter}
          activeNodeId={effectiveActiveId}
          totalWords={totalWords}
          activeTemplate={activeTemplate}
          onSelectNode={onSelectNode}
          onInsertAfter={onInsertAfter}
          onInsertInside={onInsertInside}
          onCreateZoneNode={onCreateZoneNode}
          onInsertItem={onInsertItem}
          onConvertToBlock={onConvertToBlock}
          onSplitNode={onSplitNode}
          canSplitNode={canSplitNode}
          onMergeWithNext={onMergeWithNext}
          canMergeWithNext={canMergeWithNext}
          onTrashNode={onTrashNode}
          onApplyFrontPreset={onApplyFrontPreset}
          onChangeRole={onChangeRole}
          onChangePageStart={onChangePageStart}
          onReorderBinder={onReorderBinder}
          onReorderZones={onReorderZones}
          onDropFiles={onDropFiles}
        />
      ) : shownPanel === 'blocks' ? (
        <BlocksSidebarPanel
          projectId={project.id}
          blocks={blocks}
          entities={entities}
          blockUsage={blockUsage}
          activeDocId={activeEditableDocId}
          dockSide={side}
          onInsertBlock={onInsertBlock}
          onNavigateToDoc={onNavigateToDoc}
          onRefresh={onRefresh}
        />
      ) : shownPanel === 'entities' ? (
        <EntitiesSidebarPanel
          projectId={project.id}
          entities={entities}
          blocks={blocks}
          entityUsage={entityUsage}
          activeDocId={activeEditableDocId}
          orderedDocIds={orderedDocIds}
          dockSide={side}
          onInsertEntity={onInsertEntity}
          onNavigateToDoc={onNavigateToDoc}
          onRefresh={onRefresh}
        />
      ) : (
        <FootnotesSidebarPanel
          project={project}
          footnotes={footnotes}
          footnoteLocations={footnoteLocations}
          entities={entities}
          activeDocId={activeEditableDocId}
          onNavigateToDoc={onNavigateToDoc}
          onRefresh={onRefresh}
        />
      )}
    </aside>
  );
}

interface DockSnapOverlayProps {
  draggingPanel: PanelKey | null;
  hoverSnapSide: 'left' | 'right' | null;
  setDraggingPanel: (panel: PanelKey | null) => void;
  setHoverSnapSide: (side: 'left' | 'right' | null) => void;
  movePanel: (panel: PanelKey, side: DockSide) => void;
}

export function DockSnapOverlay({
  draggingPanel,
  hoverSnapSide,
  setDraggingPanel,
  setHoverSnapSide,
  movePanel,
}: DockSnapOverlayProps) {
  if (!draggingPanel) return null;

  return (
    <>
      {(['left', 'right'] as const).map((edge) => (
        <div
          key={edge}
          className={`dock-snap-zone is-${edge} ${hoverSnapSide === edge ? 'is-over' : ''}`}
          onDragOver={(e) => {
            if (!isPanelDrag(e.dataTransfer)) return;
            e.preventDefault();
            setHoverSnapSide(edge);
          }}
          onDragLeave={() => {
            if (hoverSnapSide === edge) setHoverSnapSide(null);
          }}
          onDrop={(e) => {
            const panelKey = (e.dataTransfer.getData('application/x-trithemius-panel') ||
              draggingPanel) as PanelKey | null;
            setDraggingPanel(null);
            setHoverSnapSide(null);
            if (panelKey === 'structure' || panelKey === 'blocks' || panelKey === 'entities' || panelKey === 'footnotes') {
              e.preventDefault();
              movePanel(panelKey, edge);
            }
          }}
        >
          <span>
            Snap{' '}
            {draggingPanel === 'structure'
              ? 'Structure'
              : draggingPanel === 'blocks'
              ? 'Blocks'
              : draggingPanel === 'entities'
              ? 'Entities'
              : 'Footnotes'}{' '}
            {edge}
          </span>
        </div>
      ))}
    </>
  );
}
