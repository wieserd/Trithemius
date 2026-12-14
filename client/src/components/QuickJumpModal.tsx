/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useMemo, useState } from 'react';
import { Command, Keyboard, Search, X } from 'lucide-react';
import { api } from '../api';
import { SearchHit } from '../types';

export interface CommandPaletteAction {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  keywords?: string;
  run: () => void;
}

interface QuickJumpModalProps {
  projectId: string;
  open: boolean;
  commands?: CommandPaletteAction[];
  onClose: () => void;
  onSelect: (hit: SearchHit) => void;
}

type PaletteEntry =
  | { kind: 'command'; cmd: CommandPaletteAction }
  | { kind: 'hit'; hit: SearchHit };

export function QuickJumpModal({
  projectId,
  open,
  commands = [],
  onClose,
  onSelect,
}: QuickJumpModalProps) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSelectedIndex(0);
      return;
    }
    const cleanQ = query.startsWith('>') ? query.slice(1).trim() : query.trim();
    if (query.startsWith('>')) {
      setHits([]);
      return;
    }
    let cancelled = false;
    api.search(projectId, cleanQ).then((res) => {
      if (!cancelled) setHits(res.results.slice(0, 16));
    });
    return () => {
      cancelled = true;
    };
  }, [open, projectId, query]);

  const matchingCommands = useMemo(() => {
    const commandOnly = query.startsWith('>');
    const clean = (commandOnly ? query.slice(1) : query).trim().toLowerCase();
    if (!clean) {
      return commandOnly ? commands : commands.slice(0, 6);
    }
    return commands.filter((c) => {
      const hay = `${c.group} ${c.label} ${c.keywords ?? ''}`.toLowerCase();
      return hay.includes(clean);
    });
  }, [commands, query]);

  const entries: PaletteEntry[] = useMemo(() => {
    const list: PaletteEntry[] = [];
    for (const cmd of matchingCommands) {
      list.push({ kind: 'command', cmd });
    }
    if (!query.startsWith('>')) {
      for (const hit of hits) {
        list.push({ kind: 'hit', hit });
      }
    }
    return list;
  }, [matchingCommands, hits, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  if (!open) return null;

  const activateEntry = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    onClose();
    if (entry.kind === 'command') {
      entry.cmd.run();
    } else {
      onSelect(entry.hit);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card cmd-palette-card" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-palette-input-row">
          <Search size={15} />
          <input
            autoFocus
            className="cmd-palette-input"
            placeholder="Jump to document, entity, block — or type > for commands…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (entries.length > 0) setSelectedIndex((i) => (i + 1) % entries.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (entries.length > 0) setSelectedIndex((i) => (i - 1 + entries.length) % entries.length);
              } else if (e.key === 'Enter' && entries.length > 0) {
                e.preventDefault();
                activateEntry(entries[Math.min(selectedIndex, entries.length - 1)]);
              }
            }}
          />
          <kbd className="cmd-kbd">⌘K</kbd>
        </div>
        <div className="cmd-palette-list">
          {entries.map((entry, idx) => {
            const isSelected = idx === selectedIndex;
            if (entry.kind === 'command') {
              return (
                <div
                  key={`cmd-${entry.cmd.id}`}
                  className={`miller-item cmd-palette-item${isSelected ? ' is-selected' : ''}`}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => activateEntry(entry)}
                >
                  <div className="cmd-item-left">
                    <Command size={13} />
                    <span>{entry.cmd.label}</span>
                  </div>
                  <div className="cmd-item-right">
                    <span className="badge">{entry.cmd.group}</span>
                    {entry.cmd.shortcut && <kbd className="cmd-kbd">{entry.cmd.shortcut}</kbd>}
                  </div>
                </div>
              );
            }
            const h = entry.hit;
            return (
              <div
                key={`hit-${h.kind}-${h.id}`}
                className={`miller-item cmd-palette-item${isSelected ? ' is-selected' : ''}`}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => activateEntry(entry)}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{h.title}</div>
                  {h.snippet && (
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--ink-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        maxWidth: 420,
                      }}
                    >
                      {h.snippet}
                    </div>
                  )}
                </div>
                <span className="badge">{h.kind}</span>
              </div>
            );
          })}
          {entries.length === 0 && (
            <div style={{ padding: 20, color: 'var(--ink-muted)', fontSize: 13 }}>
              No matching commands or documents found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const SHORTCUT_GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: 'Navigation & Views',
    items: [
      ['Command Palette / Quick Jump', '⌘K'],
      ['Toggle Structure Panel', '⌘\\'],
      ['Toggle Split Editor', '⌘⇧\\'],
      ['Distraction-Free Focus Mode', '⌘⇧E'],
      ['Keyboard Shortcuts Sheet', '?'],
    ],
  },
  {
    title: 'Writing & Formatting',
    items: [
      ['Save Immediately', '⌘S'],
      ['Insert Slash Command', '/'],
      ['Insert Entity / Character', '@'],
      ['Insert or Edit Link', '⌘⇧K'],
      ['Dictate Speech-to-Text', '⌘⇧D'],
    ],
  },
  {
    title: 'Find & Editing',
    items: [
      ['Find & Replace in Section', '⌘F'],
      ['Find & Replace Across Manuscript', '⌘⇧F'],
      ['Multi-Select Binder Nodes', 'Shift+Click / ⌘+Click'],
      ['Selection Actions (Block, Footnote, Comment, Format)', 'Double-click / Select text'],
    ],
  },
];

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card shortcuts-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="shortcuts-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Keyboard size={16} />
            <strong>Keyboard Shortcuts</strong>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        <div className="shortcuts-grid">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="shortcuts-group">
              <h4>{group.title}</h4>
              <ul>
                {group.items.map(([label, keys]) => (
                  <li key={label}>
                    <span>{label}</span>
                    <kbd className="cmd-kbd">{keys}</kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
