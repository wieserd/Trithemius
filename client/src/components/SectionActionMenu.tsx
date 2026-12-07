/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Blocks,
  FilePlus2,
  FileText,
  FileX2,
  FolderPlus,
  GitMerge,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BinderNode,
  BookZone,
  PageStartRule,
  SectionRole,
  SpecialPageKind,
} from '../types';
import { BACK_PAGE_KINDS, FRONT_PAGE_KINDS } from '../utils/bookStructure';

export interface InsertNodePayload {
  zone: BookZone;
  type: 'doc' | 'folder';
  title: string;
  afterNodeId?: string | null;
  parentId?: string | null;
  compileRole?: SectionRole;
  specialKind?: SpecialPageKind;
  pageStart?: PageStartRule;
}

export function collectPresentSpecialKinds(nodes: BinderNode[] | undefined): Set<SpecialPageKind> {
  const out = new Set<SpecialPageKind>();
  const walk = (list: BinderNode[] | undefined) => {
    if (!list) return;
    for (const n of list) {
      if (n.specialKind) out.add(n.specialKind);
      if (n.children) walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

const FRONT_SINGLETON_KINDS = new Set<SpecialPageKind>([
  'half-title',
  'synopsis',
  'title-page',
  'copyright',
  'minor-title',
  'dedication',
  'toc',
  'epigraph',
  'foreword',
]);

const BACK_SINGLETON_KINDS = new Set<SpecialPageKind>([
  'cast-list',
  'glossary',
  'index',
  'colophon',
]);

function useClampedPosition(anchor: { x: number; y: number }, estWidth = 225, estHeight = 290) {
  const [pos, setPos] = useState({ left: anchor.x, top: anchor.y });
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const rect = ref.current?.getBoundingClientRect();
    const w = rect?.width || estWidth;
    const h = rect?.height || estHeight;
    const left = Math.max(8, Math.min(anchor.x, window.innerWidth - w - 10));
    const top = Math.max(8, Math.min(anchor.y, window.innerHeight - h - 10));
    setPos({ left, top });
  }, [anchor.x, anchor.y, estWidth, estHeight]);

  return { ref, pos };
}

export function AddSectionPopover({
  anchorRect,
  zone,
  existingFrontKinds,
  existingBackKinds,
  afterNodeId = null,
  parentId = null,
  onInsert,
  onApplyClassicFront,
  onClose,
}: {
  anchorRect: { x: number; y: number };
  zone: BookZone;
  existingFrontKinds: Set<SpecialPageKind>;
  existingBackKinds: Set<SpecialPageKind>;
  afterNodeId?: string | null;
  parentId?: string | null;
  onInsert: (payload: InsertNodePayload) => void;
  onApplyClassicFront?: () => void;
  onClose: () => void;
}) {
  const { ref, pos } = useClampedPosition(anchorRect, 224, zone === 'front' ? 330 : 180);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, ref]);

  const emit = (partial: Omit<InsertNodePayload, 'zone' | 'afterNodeId' | 'parentId'>) => {
    onClose();
    onInsert({
      ...partial,
      zone,
      afterNodeId,
      parentId,
    });
  };

  const missingFrontItems = FRONT_PAGE_KINDS.filter(
    (k) => FRONT_SINGLETON_KINDS.has(k.kind) && !existingFrontKinds.has(k.kind)
  );

  const missingBackItems = BACK_PAGE_KINDS.filter(
    (k) => BACK_SINGLETON_KINDS.has(k.kind) && !existingBackKinds.has(k.kind)
  );

  return (
    <div
      ref={ref}
      className="floating-ctx-menu"
      style={{ left: pos.left, top: pos.top }}
      onClick={(e) => e.stopPropagation()}
    >
      {zone === 'body' && (
        <>
          <button
            type="button"
            className="floating-ctx-item"
            onClick={() => emit({ type: 'doc', title: 'Untitled Section' })}
          >
            <span className="floating-ctx-left">
              <FilePlus2 size={13} /> Section
            </span>
          </button>
          <button
            type="button"
            className="floating-ctx-item"
            onClick={() => emit({ type: 'folder', title: 'New Chapter' })}
          >
            <span className="floating-ctx-left">
              <FolderPlus size={13} /> Chapter Folder
            </span>
          </button>
          <button
            type="button"
            className="floating-ctx-item"
            onClick={() =>
              emit({
                type: 'doc',
                title: 'Blank Page',
                specialKind: 'blank-page',
                pageStart: 'next',
              })
            }
          >
            <span className="floating-ctx-left">
              <FileX2 size={13} /> Blank Page
            </span>
          </button>
        </>
      )}

      {zone === 'front' && (
        <>
          <button
            type="button"
            className="floating-ctx-item"
            onClick={() =>
              emit({
                type: 'doc',
                title: 'Custom Page',
                compileRole: 'frontmatter',
                specialKind: 'custom',
                pageStart: 'next',
              })
            }
          >
            <span className="floating-ctx-left">
              <FileText size={13} /> Section
            </span>
          </button>
          <button
            type="button"
            className="floating-ctx-item"
            onClick={() =>
              emit({
                type: 'doc',
                title: 'Blank Page',
                compileRole: 'frontmatter',
                specialKind: 'blank-page',
                pageStart: 'next',
              })
            }
          >
            <span className="floating-ctx-left">
              <FileX2 size={13} /> Blank Page
            </span>
          </button>

          {missingFrontItems.length > 0 && (
            <>
              <div className="floating-ctx-divider" />
              {missingFrontItems.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  className="floating-ctx-item"
                  onClick={() =>
                    emit({
                      type: 'doc',
                      title: item.defaultTitle,
                      compileRole: 'frontmatter',
                      specialKind: item.kind,
                      pageStart: item.defaultPageStart,
                    })
                  }
                >
                  <span className="floating-ctx-left">{item.defaultTitle}</span>
                  <span className="zone-add-badge">{item.shortBadge}</span>
                </button>
              ))}
            </>
          )}

          {onApplyClassicFront && existingFrontKinds.size === 0 && (
            <>
              <div className="floating-ctx-divider" />
              <button
                type="button"
                className="floating-ctx-item highlight"
                onClick={() => {
                  onClose();
                  onApplyClassicFront();
                }}
              >
                <span className="floating-ctx-left">
                  <Sparkles size={12} /> Classic Literary Pack (9p)
                </span>
              </button>
            </>
          )}
        </>
      )}

      {zone === 'back' && (
        <>
          <button
            type="button"
            className="floating-ctx-item"
            onClick={() =>
              emit({
                type: 'doc',
                title: 'Afterword',
                compileRole: 'frontmatter',
                specialKind: 'afterword',
                pageStart: 'odd',
              })
            }
          >
            <span className="floating-ctx-left">
              <FileText size={13} /> Afterword / Section
            </span>
          </button>
          <button
            type="button"
            className="floating-ctx-item"
            onClick={() =>
              emit({
                type: 'doc',
                title: 'Blank Page',
                compileRole: 'frontmatter',
                specialKind: 'blank-page',
                pageStart: 'next',
              })
            }
          >
            <span className="floating-ctx-left">
              <FileX2 size={13} /> Blank Page
            </span>
          </button>
          <button
            type="button"
            className="floating-ctx-item"
            onClick={() =>
              emit({
                type: 'doc',
                title: 'Appendix',
                compileRole: 'frontmatter',
                specialKind: 'custom',
                pageStart: 'next',
              })
            }
          >
            <span className="floating-ctx-left">
              <FilePlus2 size={13} /> Custom Page
            </span>
          </button>

          {missingBackItems.length > 0 && (
            <>
              <div className="floating-ctx-divider" />
              {missingBackItems.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  className="floating-ctx-item"
                  onClick={() =>
                    emit({
                      type: 'doc',
                      title: item.defaultTitle,
                      compileRole: 'frontmatter',
                      specialKind: item.kind,
                      pageStart: item.defaultPageStart,
                    })
                  }
                >
                  <span className="floating-ctx-left">{item.defaultTitle}</span>
                  <span className="zone-add-badge">{item.shortBadge}</span>
                </button>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}

export function NodeContextMenu({
  anchorRect,
  node,
  zone,
  onAddAfter,
  onConvertToBlock,
  onSplitAtCursor,
  onMergeWithNext,
  onMoveToZone,
  onDelete,
  onClose,
}: {
  anchorRect: { x: number; y: number };
  node: BinderNode;
  zone: BookZone;
  onAddAfter: () => void;
  onConvertToBlock?: () => void;
  onSplitAtCursor?: () => void;
  onMergeWithNext?: () => void;
  onMoveToZone?: (targetZone: BookZone) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { ref, pos } = useClampedPosition(anchorRect, 210, 210);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, ref]);

  return (
    <div
      ref={ref}
      className="floating-ctx-menu"
      style={{ left: pos.left, top: pos.top }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="floating-ctx-item"
        onClick={() => {
          onClose();
          onAddAfter();
        }}
      >
        <span className="floating-ctx-left">
          <Plus size={13} /> Add After “{node.title}”…
        </span>
      </button>

      {onConvertToBlock && (
        <button
          type="button"
          className="floating-ctx-item"
          onClick={() => {
            onClose();
            onConvertToBlock();
          }}
        >
          <span className="floating-ctx-left">
            <Blocks size={13} /> Convert to Block…
          </span>
        </button>
      )}

      {onSplitAtCursor && (
        <button
          type="button"
          className="floating-ctx-item"
          onClick={() => {
            onClose();
            onSplitAtCursor();
          }}
        >
          <span className="floating-ctx-left">
            <Scissors size={13} /> Split Section at Cursor
          </span>
        </button>
      )}

      {onMergeWithNext && (
        <button
          type="button"
          className="floating-ctx-item"
          onClick={() => {
            onClose();
            onMergeWithNext();
          }}
        >
          <span className="floating-ctx-left">
            <GitMerge size={13} /> Merge with Next Section
          </span>
        </button>
      )}

      {onMoveToZone && (
        <>
          <div className="floating-ctx-divider" />
          {zone !== 'front' && (
            <button
              type="button"
              className="floating-ctx-item"
              onClick={() => {
                onClose();
                onMoveToZone('front');
              }}
            >
              <span className="floating-ctx-left">
                <ArrowRight size={12} /> Move to Front Matter
              </span>
            </button>
          )}
          {zone !== 'body' && (
            <button
              type="button"
              className="floating-ctx-item"
              onClick={() => {
                onClose();
                onMoveToZone('body');
              }}
            >
              <span className="floating-ctx-left">
                <ArrowRight size={12} /> Move to Manuscript
              </span>
            </button>
          )}
          {zone !== 'back' && (
            <button
              type="button"
              className="floating-ctx-item"
              onClick={() => {
                onClose();
                onMoveToZone('back');
              }}
            >
              <span className="floating-ctx-left">
                <ArrowRight size={12} /> Move to Back Matter
              </span>
            </button>
          )}
        </>
      )}

      {onDelete && (
        <>
          <div className="floating-ctx-divider" />
          <button
            type="button"
            className="floating-ctx-item danger"
            onClick={() => {
              onClose();
              onDelete();
            }}
          >
            <span className="floating-ctx-left">
              <Trash2 size={13} /> Delete (Move to Trash)
            </span>
          </button>
        </>
      )}
    </div>
  );
}
