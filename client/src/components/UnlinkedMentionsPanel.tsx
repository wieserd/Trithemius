/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Link2, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { Entity, UnlinkedMentionMatch } from '../types';
import { broadcastLocalSync } from '../hooks/useProjectSync';

interface UnlinkedMentionsPanelProps {
  projectId: string;
  entities: Entity[];
  initialEntityId?: string;
  onLinked: () => void | Promise<void>;
  onJumpToDoc: (docId: string) => void;
}

export function UnlinkedMentionsPanel({
  projectId,
  entities,
  initialEntityId = '',
  onLinked,
  onJumpToDoc,
}: UnlinkedMentionsPanelProps) {
  const [filterEntityId, setFilterEntityId] = useState(initialEntityId);
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [includePronouns, setIncludePronouns] = useState(false);
  const [includeAttributes, setIncludeAttributes] = useState(false);
  const [matches, setMatches] = useState<UnlinkedMentionMatch[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [linking, setLinking] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const runScan = async (
    targetId = filterEntityId,
    cs = caseSensitive,
    pron = includePronouns,
    attrs = includeAttributes
  ) => {
    setScanning(true);
    setStatus(null);
    try {
      const res = await api.scanEntityMentions(projectId, {
        entityId: targetId || undefined,
        caseSensitive: cs,
        includePronouns: pron,
        includeAttributes: attrs,
      });
      setMatches(res.matches);
      setTotalMatches(res.totalMatches);
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    setFilterEntityId(initialEntityId);
    void runScan(initialEntityId, caseSensitive, includePronouns, includeAttributes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, initialEntityId]);

  const groupedByEntity = useMemo(() => {
    const map = new Map<string, { entityName: string; total: number; items: UnlinkedMentionMatch[] }>();
    for (const m of matches) {
      const g = map.get(m.entityId) ?? { entityName: m.entityName, total: 0, items: [] };
      g.total += m.count;
      g.items.push(m);
      map.set(m.entityId, g);
    }
    return Array.from(map.entries());
  }, [matches]);

  const handleLinkScope = async (entityId?: string, docIds?: string[]) => {
    setLinking(true);
    setStatus(null);
    try {
      const res = await api.linkEntityMentions(projectId, {
        entityId: entityId || undefined,
        docIds,
        caseSensitive,
        includePronouns,
        includeAttributes,
      });
      broadcastLocalSync(projectId, 'entities');
      broadcastLocalSync(projectId, 'doc');
      setStatus(`Converted ${res.linkedCount} plain-text mention(s) across ${res.updatedDocIds.length} document(s) into live links.`);
      await onLinked();
      await runScan(filterEntityId, caseSensitive, includePronouns, includeAttributes);
    } finally {
      setLinking(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>Unlinked Plain-Text Mentions</h3>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            Find places where you typed an entity&apos;s name, variant, or alias as plain text and convert them to live references.
          </div>
        </div>
        {totalMatches > 0 && (
          <button
            type="button"
            className="btn btn-accent"
            disabled={linking || scanning}
            onClick={() => void handleLinkScope(filterEntityId || undefined)}
          >
            <Link2 size={14} /> Link All ({totalMatches})
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <select
          className="select"
          style={{ width: 'auto', minWidth: 200 }}
          value={filterEntityId}
          onChange={(e) => {
            const val = e.target.value;
            setFilterEntityId(val);
            void runScan(val, caseSensitive);
          }}
        >
          <option value="">All Entities ({entities.length})</option>
          {entities.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} ({e.kind})
            </option>
          ))}
        </select>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={caseSensitive}
            onChange={(e) => {
              const cs = e.target.checked;
              setCaseSensitive(cs);
              void runScan(filterEntityId, cs, includePronouns, includeAttributes);
            }}
          />
          Case-sensitive match
        </label>

        <label
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
          title="Detect unambiguous pronouns (e.g. She / her) immediately following a named character"
        >
          <input
            type="checkbox"
            checked={includePronouns}
            onChange={(e) => {
              const pron = e.target.checked;
              setIncludePronouns(pron);
              void runScan(filterEntityId, caseSensitive, pron, includeAttributes);
            }}
          />
          Include contextual pronouns
        </label>

        <label
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
          title="Also match attribute values (length ≥ 3)"
        >
          <input
            type="checkbox"
            checked={includeAttributes}
            onChange={(e) => {
              const attrs = e.target.checked;
              setIncludeAttributes(attrs);
              void runScan(filterEntityId, caseSensitive, includePronouns, attrs);
            }}
          />
          Include attributes
        </label>

        <button
          type="button"
          className="btn btn-sm"
          style={{ marginLeft: 'auto' }}
          disabled={scanning}
          onClick={() => void runScan(filterEntityId, caseSensitive, includePronouns, includeAttributes)}
        >
          <RefreshCw size={12} /> {scanning ? 'Scanning…' : 'Rescan Manuscript'}
        </button>
      </div>

      {status && <div style={{ color: 'var(--ok)', fontSize: 13 }}>{status}</div>}

      {!scanning && matches.length === 0 ? (
        <div className="card" style={{ color: 'var(--ink-muted)', fontSize: 13.5 }}>
          No unlinked plain-text mentions detected for this filter.
        </div>
      ) : (
        groupedByEntity.map(([entId, group]) => (
          <div key={entId} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 15 }}>{group.entityName}</strong>
                <span className="badge">{group.total} unlinked hit(s)</span>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={linking}
                onClick={() => void handleLinkScope(entId)}
              >
                <Link2 size={12} /> Link All for {group.entityName}
              </button>
            </div>

            {group.items.map((item, idx) => (
              <div key={`${item.docId}-${item.matchedText}-${idx}`} className="mention-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 12.5 }}>{item.docPath}</strong>
                    <span className="badge">matched "{item.matchedText}"</span>
                    {item.field && item.field !== 'name' && (
                      <span className="badge">{item.field}</span>
                    )}
                    <span className="block-used-pill">{item.count}×</span>
                  </div>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={linking}
                      onClick={() => void handleLinkScope(entId, [item.docId])}
                    >
                      <Link2 size={11} /> Link Here
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onJumpToDoc(item.docId)}
                      title="Open scene in Writer"
                    >
                      <ExternalLink size={11} />
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>{item.preview}</div>
              </div>
            ))}
          </div>
        ))
      )}
    </div>
  );
}
