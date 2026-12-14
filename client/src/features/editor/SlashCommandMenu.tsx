/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { type ReactNode } from 'react';
import { Blocks, Plus } from 'lucide-react';
import { ContentBlock, UsageStat } from '../../types';

export interface SlashCommandDef {
  id:
    | 'block'
    | 'footnote'
    | 'comment'
    | 'character'
    | 'insert-character'
    | 'insert-entity'
    | 'heading'
    | 'quote'
    | 'divider'
    | 'table'
    | 'image'
    | 'split'
    | 'dictate';
  command: string;
  title: string;
  description: string;
  keywords: string[];
  icon: ReactNode;
}

export interface SlashMenuState {
  mode: 'commands' | 'blocks';
  from: number;
  to: number;
  query: string;
  left: number;
  top: number;
  placeAbove: boolean;
}

export type SlashBlockOption =
  | { kind: 'existing'; block: ContentBlock }
  | { kind: 'create'; title: string };

interface SlashCommandMenuProps {
  menu: SlashMenuState;
  commands: SlashCommandDef[];
  selectedIndex: number;
  onHoverIndex: (idx: number) => void;
  onSelect: (cmd: SlashCommandDef) => void;
  blockOptions?: SlashBlockOption[];
  blockUsage?: Record<string, UsageStat>;
  docId?: string;
  onSelectBlock?: (opt: SlashBlockOption) => void;
}

export function SlashCommandMenu({
  menu,
  commands,
  selectedIndex,
  onHoverIndex,
  onSelect,
  blockOptions = [],
  blockUsage,
  docId,
  onSelectBlock,
}: SlashCommandMenuProps) {
  return (
    <div
      className="slash-menu"
      style={{
        left: menu.left,
        top: menu.top,
        transform: menu.placeAbove ? 'translateY(-100%)' : undefined,
      }}
    >
      <div className="slash-menu-header">
        <span>{menu.mode === 'blocks' ? 'Insert Content Block (/block.name)' : 'Slash Commands'}</span>
        <span className="slash-menu-hint">↑↓ · ↵ · Esc</span>
      </div>

      {menu.mode === 'blocks' ? (
        <div style={{ maxHeight: 280, overflowY: 'auto' }}>
          {blockOptions.length === 0 ? (
            <div className="slash-menu-empty">
              No reusable blocks yet. Type a name after <code>/block.</code> to create one.
            </div>
          ) : (
            blockOptions.map((opt, idx) => {
              if (opt.kind === 'create') {
                return (
                  <button
                    key={`create-${opt.title}`}
                    type="button"
                    className={`slash-menu-item ${idx === selectedIndex ? 'active' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => onHoverIndex(idx)}
                    onClick={() => onSelectBlock?.(opt)}
                  >
                    <span className="slash-menu-icon">
                      <Plus size={14} />
                    </span>
                    <span className="slash-menu-copy">
                      <span className="slash-menu-title">
                        <span>Create & insert block “{opt.title}”</span>
                      </span>
                      <span className="slash-menu-desc">
                        Creates a new reusable block and opens inline editing
                      </span>
                    </span>
                  </button>
                );
              }

              const blk = opt.block;
              const usage = blockUsage?.[blk.id];
              const count = usage?.count ?? 0;
              const usedHere = Boolean(docId && usage?.docIds.includes(docId));
              return (
                <button
                  key={blk.id}
                  type="button"
                  className={`slash-menu-item ${idx === selectedIndex ? 'active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => onHoverIndex(idx)}
                  onClick={() => onSelectBlock?.(opt)}
                >
                  <span className="slash-menu-icon">
                    <Blocks size={14} />
                  </span>
                  <span className="slash-menu-copy">
                    <span className="slash-menu-title" style={{ flexWrap: 'wrap' }}>
                      <span>{blk.title}</span>
                      {blk.folder && <span className="badge">{blk.folder}</span>}
                      {usedHere && <span className="block-used-pill is-reused">In this doc</span>}
                      <span className="badge">{count > 0 ? `Used ${count}×` : 'Unused'}</span>
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      ) : commands.length === 0 ? (
        <div className="slash-menu-empty">No matching command for "/{menu.query}"</div>
      ) : (
        commands.map((cmd, idx) => (
          <button
            key={cmd.id}
            type="button"
            className={`slash-menu-item ${idx === selectedIndex ? 'active' : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => onHoverIndex(idx)}
            onClick={() => onSelect(cmd)}
          >
            <span className="slash-menu-icon">{cmd.icon}</span>
            <span className="slash-menu-copy">
              <span className="slash-menu-title">
                <code>{cmd.command}</code>
                <span>{cmd.title}</span>
              </span>
              <span className="slash-menu-desc">{cmd.description}</span>
            </span>
          </button>
        ))
      )}
    </div>
  );
}
