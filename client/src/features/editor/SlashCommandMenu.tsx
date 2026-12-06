import { type ReactNode } from 'react';

export interface SlashCommandDef {
  id: 'block' | 'insert-block' | 'character' | 'insert-character' | 'insert-entity' | 'heading' | 'quote' | 'divider';
  command: string;
  title: string;
  description: string;
  keywords: string[];
  icon: ReactNode;
}

export interface SlashMenuState {
  from: number;
  to: number;
  query: string;
  left: number;
  top: number;
  placeAbove: boolean;
}

interface SlashCommandMenuProps {
  menu: SlashMenuState;
  commands: SlashCommandDef[];
  selectedIndex: number;
  onHoverIndex: (idx: number) => void;
  onSelect: (cmd: SlashCommandDef) => void;
}

export function SlashCommandMenu({
  menu,
  commands,
  selectedIndex,
  onHoverIndex,
  onSelect,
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
        <span>Slash Commands</span>
        <span className="slash-menu-hint">↑↓ · ↵ · Esc</span>
      </div>
      {commands.length === 0 ? (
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
