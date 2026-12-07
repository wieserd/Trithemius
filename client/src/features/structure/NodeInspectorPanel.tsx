/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useState } from 'react';
import { ArrowDown, ArrowUp, Blocks, ExternalLink, Trash2 } from 'lucide-react';
import { api, openDedicatedWindow } from '../../api';
import { broadcastLocalSync } from '../../hooks/useProjectSync';
import { useI18n } from '../../i18n';
import {
  BinderNode,
  BookZone,
  ContinuationSeparator,
  PageStartRule,
  ProjectMeta,
  SectionRole,
  SpecialPageKind,
  TemplateDetail,
} from '../../types';
import { ALL_SPECIAL_PAGE_KINDS, PAGE_START_OPTIONS } from '../../utils/bookStructure';
import { ROLE_OPTIONS, SEPARATOR_OPTIONS, resolveClientRole, roleLabelText } from '../../utils/sectionRoles';
import {
  ConvertToBlockModal,
  computeNodeConversionContext,
  isAutoSpecialBinderNode,
} from '../../components/ConvertToBlockModal';

interface NodeInspectorPanelProps {
  project?: ProjectMeta;
  projectId: string;
  selectedZone: BookZone;
  selectedNode: BinderNode | null;
  selectedDepth: number;
  activeTemplate: TemplateDetail | null;
  synopsisDraft: string;
  setSynopsisDraft: (v: string) => void;
  notesDraft: string;
  setNotesDraft: (v: string) => void;
  onMove: (nodeId: string, delta: -1 | 1) => Promise<void>;
  onMoveToZone: (nodeId: string, targetZone: BookZone) => Promise<void>;
  onClearSelection: () => void;
  onSaveDetailMeta: () => Promise<void>;
}

export function NodeInspectorPanel({
  project,
  projectId,
  selectedZone,
  selectedNode,
  selectedDepth,
  activeTemplate,
  synopsisDraft,
  setSynopsisDraft,
  notesDraft,
  setNotesDraft,
  onMove,
  onMoveToZone,
  onClearSelection,
  onSaveDetailMeta,
}: NodeInspectorPanelProps) {
  const { t } = useI18n();
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const convCtx = computeNodeConversionContext(project, selectedNode);

  return (
    <div className="miller-detail">
      {selectedNode ? (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                {selectedZone === 'front'
                  ? t('book.frontMatter')
                  : selectedZone === 'back'
                  ? t('book.backMatter')
                  : t('book.manuscript')}
              </div>
              <h3 style={{ margin: 0, fontSize: 17 }}>{selectedNode.title}</h3>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                openDedicatedWindow(
                  `/project/${projectId}/write/${selectedNode.id}`,
                  `trithemius-write-${projectId}`
                )
              }
            >
              <ExternalLink size={13} /> {t('book.openInWriter')}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => void onMove(selectedNode.id, -1)}>
              <ArrowUp size={13} /> Move Up
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void onMove(selectedNode.id, 1)}>
              <ArrowDown size={13} /> Move Down
            </button>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={selectedNode.includeInCompile}
                onChange={async (e) => {
                  await api.updateNode(projectId, selectedNode.id, {
                    includeInCompile: e.target.checked,
                  });
                  broadcastLocalSync(projectId, 'project');
                }}
              />
              Include in Export / PDF
            </label>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={async () => {
                if (!confirm(`Are you sure you want to move "${selectedNode.title}" to Trash?`)) return;
                await api.trashNode(projectId, selectedNode.id);
                onClearSelection();
                broadcastLocalSync(projectId, 'project');
              }}
            >
              <Trash2 size={13} /> Move to Trash
            </button>
            {!isAutoSpecialBinderNode(selectedNode) && (
              <button
                type="button"
                className="btn btn-sm"
                title="Convert this section or nested folder into Reusable Content Block(s)…"
                onClick={() => setConvertModalOpen(true)}
              >
                <Blocks size={13} /> Convert to Block…
              </button>
            )}
          </div>

          {convertModalOpen && (
            <ConvertToBlockModal
              projectId={projectId}
              node={selectedNode}
              hasPreviousDoc={convCtx.hasPreviousDoc}
              parentTitle={convCtx.parentTitle}
              isContinuation={convCtx.isContinuation}
              onConverted={(res) => {
                if (res.placement === 'fold-previous') {
                  onClearSelection();
                }
              }}
              onClose={() => setConvertModalOpen(false)}
            />
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 10,
              padding: '10px 12px',
              borderRadius: 8,
              background: 'var(--bg)',
              border: '1px solid var(--border)',
            }}
          >
            {selectedZone !== 'body' ? (
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                  {t('book.pageType')}
                </label>
                <select
                  className="select"
                  value={selectedNode.specialKind ?? (selectedZone === 'front' ? 'custom' : 'afterword')}
                  onChange={async (e) => {
                    await api.updateNode(projectId, selectedNode.id, {
                      specialKind: e.target.value as SpecialPageKind,
                    });
                    broadcastLocalSync(projectId, 'project');
                  }}
                >
                  {ALL_SPECIAL_PAGE_KINDS.map((opt) => (
                    <option key={opt.kind} value={opt.kind}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                  Compile Role ({roleLabelText(resolveClientRole(selectedNode, selectedDepth, activeTemplate))})
                </label>
                <select
                  className="select"
                  value={selectedNode.compileRole ?? 'auto'}
                  onChange={async (e) => {
                    await api.updateNode(projectId, selectedNode.id, {
                      compileRole: e.target.value as SectionRole,
                    });
                    broadcastLocalSync(projectId, 'project');
                  }}
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                {t('write.pageStart')} (Recto / Verso)
              </label>
              <select
                className="select"
                value={
                  selectedNode.pageStart && selectedNode.pageStart !== 'auto'
                    ? selectedNode.pageStart
                    : selectedNode.pageBreakBefore
                    ? 'next'
                    : 'auto'
                }
                onChange={async (e) => {
                  const ps = e.target.value as PageStartRule;
                  await api.updateNode(projectId, selectedNode.id, {
                    pageStart: ps,
                    pageBreakBefore: ps === 'next',
                  });
                  broadcastLocalSync(projectId, 'project');
                }}
              >
                {PAGE_START_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </div>

            {selectedZone === 'body' &&
              resolveClientRole(selectedNode, selectedDepth, activeTemplate) === 'continuation' && (
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
                    Separator Before Part
                  </label>
                  <select
                    className="select"
                    value={selectedNode.separatorBefore ?? 'auto'}
                    onChange={async (e) => {
                      await api.updateNode(projectId, selectedNode.id, {
                        separatorBefore: e.target.value as 'auto' | ContinuationSeparator,
                      });
                      broadcastLocalSync(projectId, 'project');
                    }}
                  >
                    {SEPARATOR_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{t('book.moveTo')}</span>
            {selectedZone !== 'front' && (
              <button type="button" className="btn btn-sm" onClick={() => void onMoveToZone(selectedNode.id, 'front')}>
                → Front Matter
              </button>
            )}
            {selectedZone !== 'body' && (
              <button type="button" className="btn btn-sm" onClick={() => void onMoveToZone(selectedNode.id, 'body')}>
                → Manuscript
              </button>
            )}
            {selectedZone !== 'back' && (
              <button type="button" className="btn btn-sm" onClick={() => void onMoveToZone(selectedNode.id, 'back')}>
                → Back Matter
              </button>
            )}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
              Synopsis
            </label>
            <textarea
              className="textarea"
              rows={3}
              value={synopsisDraft}
              onChange={(e) => setSynopsisDraft(e.target.value)}
              onBlur={() => void onSaveDetailMeta()}
              placeholder="Short summary of this section…"
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 4 }}>
              Private Notes
            </label>
            <textarea
              className="textarea"
              rows={4}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              onBlur={() => void onSaveDetailMeta()}
              placeholder="Notes for yourself (excluded from export)…"
            />
          </div>
        </>
      ) : (
        <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
          Select any section from Front Matter, Manuscript, or Back Matter to configure its page type, odd/even page start, synopsis, or book zone.
        </div>
      )}
    </div>
  );
}
