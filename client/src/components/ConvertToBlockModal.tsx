/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useMemo, useState } from 'react';
import { Blocks, FolderTree, Layers, X } from 'lucide-react';
import { api } from '../api';
import {
  BinderNode,
  ConvertBlockHierarchyMode,
  ConvertBlockPlacement,
  ConvertNodeToBlockResult,
  ProjectMeta,
} from '../types';
import { broadcastLocalSync } from '../hooks/useProjectSync';

const AUTO_SPECIAL_KINDS = new Set([
  'title-page',
  'toc',
  'blank-page',
  'cast-list',
  'glossary',
  'index',
]);

export function isAutoSpecialBinderNode(node: BinderNode): boolean {
  return Boolean(node.specialKind && AUTO_SPECIAL_KINDS.has(node.specialKind));
}

export function summarizeBinderSubtree(node: BinderNode): {
  childCount: number;
  docCount: number;
  folderCount: number;
  maxDepth: number;
} {
  let childCount = 0;
  let docCount = 0;
  let folderCount = 0;
  let maxDepth = 0;

  const walk = (children: BinderNode[] | undefined, depth: number) => {
    for (const child of children ?? []) {
      if (isAutoSpecialBinderNode(child)) continue;
      childCount++;
      if (child.type === 'folder') folderCount++;
      else docCount++;
      if (depth > maxDepth) maxDepth = depth;
      if (child.children?.length) walk(child.children, depth + 1);
    }
  };
  walk(node.children, 1);
  return { childCount, docCount, folderCount, maxDepth };
}

export function computeNodeConversionContext(
  project: ProjectMeta | null | undefined,
  node: BinderNode | null | undefined
): { hasPreviousDoc: boolean; parentTitle: string; isContinuation: boolean } {
  if (!project || !node) {
    return { hasPreviousDoc: false, parentTitle: '', isContinuation: false };
  }

  const subtreeIds = new Set<string>();
  const collectIds = (n: BinderNode) => {
    subtreeIds.add(n.id);
    for (const c of n.children ?? []) collectIds(c);
  };
  collectIds(node);

  const flat: Array<{ node: BinderNode; parentTitle: string }> = [];
  const walk = (nodes: BinderNode[], pTitle: string) => {
    for (const n of nodes) {
      flat.push({ node: n, parentTitle: pTitle });
      if (n.children?.length) walk(n.children, n.title);
    }
  };
  walk(project.frontMatter ?? [], 'Front Matter');
  walk(project.binder ?? [], '');
  walk(project.backMatter ?? [], 'Back Matter');

  const idx = flat.findIndex((f) => f.node.id === node.id);
  const parentTitle = idx >= 0 ? flat[idx].parentTitle : '';
  let hasPreviousDoc = false;
  for (let i = idx - 1; i >= 0; i--) {
    if (flat[i].node.type === 'doc' && !subtreeIds.has(flat[i].node.id)) {
      hasPreviousDoc = true;
      break;
    }
  }
  const isContinuation = node.type === 'doc' && node.compileRole === 'continuation';
  return { hasPreviousDoc, parentTitle, isContinuation };
}

interface ConvertToBlockModalProps {
  projectId: string;
  node: BinderNode | null;
  hasPreviousDoc: boolean;
  parentTitle?: string;
  isContinuation?: boolean;
  onConverted: (result: ConvertNodeToBlockResult) => Promise<void> | void;
  onClose: () => void;
}

export function ConvertToBlockModal({
  projectId,
  node,
  hasPreviousDoc,
  parentTitle = '',
  isContinuation = false,
  onConverted,
  onClose,
}: ConvertToBlockModalProps) {
  const summary = useMemo(
    () => (node ? summarizeBinderSubtree(node) : { childCount: 0, docCount: 0, folderCount: 0, maxDepth: 0 }),
    [node]
  );
  const hasChildren = summary.childCount > 0;

  const [placement, setPlacement] = useState<ConvertBlockPlacement>('replace-in-place');
  const [hierarchyMode, setHierarchyMode] = useState<ConvertBlockHierarchyMode>('nested');
  const [includeChildHeadings, setIncludeChildHeadings] = useState(true);
  const [folder, setFolder] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!node) return;
    setPlacement(hasPreviousDoc && isContinuation && !hasChildren ? 'fold-previous' : 'replace-in-place');
    setHierarchyMode(hasChildren || node.type === 'folder' ? 'nested' : 'parent-only');
    setIncludeChildHeadings(true);
    setFolder(hasChildren || node.type === 'folder' ? node.title : parentTitle || '');
    setError(null);
  }, [node, hasChildren, hasPreviousDoc, isContinuation, parentTitle]);

  useEffect(() => {
    if (!node) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [node, submitting, onClose]);

  if (!node) return null;

  const totalBlocksToCreate = hierarchyMode === 'nested' ? summary.childCount + 1 : 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await api.convertNodeToBlock(projectId, node.id, {
        folder: folder.trim() || undefined,
        placement,
        hierarchyMode: hasChildren || node.type === 'folder' ? hierarchyMode : 'parent-only',
        includeChildHeadings,
      });
      broadcastLocalSync(projectId, 'blocks');
      if (result.placement !== 'copy-only') {
        broadcastLocalSync(projectId, 'project');
      }
      if (result.insertedIntoDocId) {
        broadcastLocalSync(projectId, 'doc');
      }
      await onConverted(result);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !submitting && onClose()}>
      <div className="modal-card" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Blocks size={16} style={{ color: 'var(--block-accent)' }} />
              <strong style={{ fontSize: 15 }}>Convert to Content Block</strong>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <span>
                Source: <strong style={{ color: 'var(--ink)' }}>{node.title}</strong>
              </span>
              {hasChildren && (
                <span className="badge badge-primary">
                  1 {node.type === 'folder' ? 'folder' : 'parent'} + {summary.childCount} nested item(s) · {summary.maxDepth + 1} levels
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="sidebar-action-btn"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {hasChildren && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                <FolderTree size={13} /> Nested documents underneath
              </div>

              <label className="mention-card" style={{ cursor: 'pointer', flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <input
                  type="radio"
                  name="hierarchyMode"
                  checked={hierarchyMode === 'nested'}
                  onChange={() => setHierarchyMode('nested')}
                  style={{ marginTop: 3 }}
                />
                <div>
                  <strong style={{ fontSize: 13 }}>Nested Modular Blocks (recommended)</strong>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    Turns every nested document into its own block ({totalBlocksToCreate} total) and embeds child block links inside parent blocks.
                  </div>
                </div>
              </label>

              <label className="mention-card" style={{ cursor: 'pointer', flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <input
                  type="radio"
                  name="hierarchyMode"
                  checked={hierarchyMode === 'merge'}
                  onChange={() => setHierarchyMode('merge')}
                  style={{ marginTop: 3 }}
                />
                <div>
                  <strong style={{ fontSize: 13 }}>Merge into One Single Block</strong>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    Flattens the parent and all {summary.childCount} nested document(s) into one combined block in reading order.
                  </div>
                </div>
              </label>

              {node.type === 'doc' && (
                <label className="mention-card" style={{ cursor: 'pointer', flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                  <input
                    type="radio"
                    name="hierarchyMode"
                    checked={hierarchyMode === 'parent-only'}
                    onChange={() => setHierarchyMode('parent-only')}
                    style={{ marginTop: 3 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13 }}>Convert Only This Document</strong>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      Converts only “{node.title}”. Nested children stay in the manuscript (and are promoted if this doc is folded).
                    </div>
                  </div>
                </label>
              )}

              {hierarchyMode !== 'parent-only' && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, paddingLeft: 2 }}>
                  <input
                    type="checkbox"
                    checked={includeChildHeadings}
                    onChange={(e) => setIncludeChildHeadings(e.target.checked)}
                  />
                  <span>
                    Include child titles as headings{' '}
                    <span style={{ color: 'var(--ink-muted)' }}>(skips “Part · No Heading” sections)</span>
                  </span>
                </label>
              )}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Layers size={13} /> Manuscript behavior
            </div>

            <label className="mention-card" style={{ cursor: 'pointer', flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <input
                type="radio"
                name="placement"
                checked={placement === 'replace-in-place'}
                onChange={() => setPlacement('replace-in-place')}
                style={{ marginTop: 3 }}
              />
              <div>
                <strong style={{ fontSize: 13 }}>Replace in place</strong>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  Keeps “{node.title}” in the binder (preserving heading/TOC/page rules) and replaces its body with a live link to the new block.
                </div>
              </div>
            </label>

            <label
              className="mention-card"
              style={{
                cursor: hasPreviousDoc ? 'pointer' : 'not-allowed',
                opacity: hasPreviousDoc ? 1 : 0.55,
                flexDirection: 'row',
                gap: 10,
                alignItems: 'flex-start',
              }}
            >
              <input
                type="radio"
                name="placement"
                disabled={!hasPreviousDoc}
                checked={placement === 'fold-previous'}
                onChange={() => setPlacement('fold-previous')}
                style={{ marginTop: 3 }}
              />
              <div>
                <strong style={{ fontSize: 13 }}>Fold into previous section</strong>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  {hasPreviousDoc
                    ? 'Removes this node from the binder and appends the block link to the end of the preceding section.'
                    : 'Unavailable because there is no preceding document before this item.'}
                </div>
              </div>
            </label>

            <label className="mention-card" style={{ cursor: 'pointer', flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <input
                type="radio"
                name="placement"
                checked={placement === 'copy-only'}
                onChange={() => setPlacement('copy-only')}
                style={{ marginTop: 3 }}
              />
              <div>
                <strong style={{ fontSize: 13 }}>Copy to Blocks (keep original)</strong>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  Creates the reusable block(s) without modifying the manuscript or binder.
                </div>
              </div>
            </label>
          </div>

          <div>
            <label className="entity-popover-label">Block Folder (optional)</label>
            <input
              className="input"
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              placeholder="General"
            />
          </div>

          {error && <div style={{ color: 'var(--danger)', fontSize: 12.5 }}>{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-sm" disabled={submitting} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              <Blocks size={13} /> {submitting ? 'Converting…' : `Create ${totalBlocksToCreate} Block${totalBlocksToCreate === 1 ? '' : 's'}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
