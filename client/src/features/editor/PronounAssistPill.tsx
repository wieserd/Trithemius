/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Editor as TipTapEditor } from '@tiptap/react';
import { X } from 'lucide-react';
import { Entity, PronounSlot } from '../../types';

export interface PronounAssistCandidate {
  entity: Entity;
  slot: PronounSlot;
}

export interface PronounAssistHint {
  word: string;
  wordFrom: number;
  wordTo: number;
  capitalize: boolean;
  candidates: PronounAssistCandidate[];
  left: number;
  top: number;
  placeAbove: boolean;
}

const SLOT_ORDER: PronounSlot[] = [
  'subject',
  'possessive',
  'object',
  'possessivePronoun',
  'reflexive',
];

function findPronounSlotForWord(entity: Entity, lowerWord: string): PronounSlot | null {
  if (!entity.pronouns) return null;
  for (const slot of SLOT_ORDER) {
    const val = entity.pronouns[slot]?.trim().toLowerCase();
    if (val && val === lowerWord) {
      return slot;
    }
  }
  return null;
}

/**
 * Collect character IDs referenced near the cursor (most recent first) inside the
 * current block and up to 2 preceding blocks.
 */
export function collectRecentEntityIds(editor: TipTapEditor, entities: Map<string, Entity>): string[] {
  const { $from } = editor.state.selection;
  const recentIds: string[] = [];
  const pushId = (id: string) => {
    if (!id) return;
    if (!recentIds.includes(id)) recentIds.push(id);
  };

  // Walk current paragraph up to cursor in reverse
  const parent = $from.parent;
  const parentBeforeHits: string[] = [];
  parent.nodesBetween(0, $from.parentOffset, (node) => {
    if (node.type.name === 'entityRef') {
      const id = String(node.attrs.entityId ?? '');
      if (id) parentBeforeHits.push(id);
    }
  });
  for (let i = parentBeforeHits.length - 1; i >= 0; i--) {
    pushId(parentBeforeHits[i]);
  }

  // Also check up to 2 preceding top-level/parent blocks in reverse order
  if ($from.depth >= 1) {
    const parentContainer = $from.node($from.depth - 1);
    const curIndex = $from.index($from.depth - 1);
    const lookback = Math.max(0, curIndex - 2);
    for (let idx = curIndex - 1; idx >= lookback; idx--) {
      const sibling = parentContainer.child(idx);
      const hits: string[] = [];
      sibling.descendants((node) => {
        if (node.type.name === 'entityRef') {
          const id = String(node.attrs.entityId ?? '');
          if (id) hits.push(id);
        }
      });
      for (let i = hits.length - 1; i >= 0; i--) {
        pushId(hits[i]);
      }
    }
  }

  // Fallback: if nothing in nearby entityRefs, match character names mentioned in current paragraph
  if (recentIds.length === 0) {
    const paraText = parent.textBetween(0, $from.parentOffset, ' ', ' ').toLowerCase();
    for (const ent of entities.values()) {
      if (ent.kind !== 'character') continue;
      if (ent.name.length >= 2 && paraText.includes(ent.name.toLowerCase())) {
        pushId(ent.id);
      }
    }
  }

  return recentIds;
}

export function detectPronounAssistCandidate(
  editor: TipTapEditor,
  entities: Map<string, Entity>
): PronounAssistHint | null {
  const { selection } = editor.state;
  if (!selection.empty || !selection.$from.parent.isTextblock || selection.$from.parent.type.name === 'codeBlock') {
    return null;
  }

  const nodeBefore = selection.$from.nodeBefore;
  if (!nodeBefore || !nodeBefore.isText || !nodeBefore.text) {
    return null;
  }

  const text = nodeBefore.text;
  const match = /(?:^|[^\p{L}\p{N}_])([\p{L}]{2,14})([ ,.!?;:])$/u.exec(text);
  if (!match) return null;

  const word = match[1];
  const delimLen = match[2].length;
  const wordTo = selection.$from.pos - delimLen;
  const wordFrom = wordTo - word.length;
  if (wordFrom < 0) return null;

  const lowerWord = word.toLowerCase();
  const isCap = word.charAt(0) === word.charAt(0).toUpperCase() && word.charAt(0) !== word.charAt(0).toLowerCase();

  const recentIds = collectRecentEntityIds(editor, entities);
  if (recentIds.length === 0) return null;

  const candidates: PronounAssistCandidate[] = [];
  for (const eid of recentIds) {
    const ent = entities.get(eid);
    if (!ent || ent.kind !== 'character') continue;
    const slot = findPronounSlotForWord(ent, lowerWord);
    if (slot) {
      candidates.push({ entity: ent, slot });
      if (candidates.length >= 2) break;
    }
  }
  if (candidates.length === 0) return null;

  let left = 24;
  let top = 120;
  let placeAbove = true;
  try {
    const coords = editor.view.coordsAtPos(wordFrom);
    left = Math.min(window.innerWidth - 310, Math.max(12, coords.left));
    placeAbove = coords.top > 72;
    top = placeAbove ? coords.top - 8 : coords.bottom + 8;
  } catch {
    return null;
  }

  return {
    word,
    wordFrom,
    wordTo,
    capitalize: isCap,
    candidates,
    left,
    top,
    placeAbove,
  };
}

interface PronounAssistPillProps {
  hint: PronounAssistHint;
  onAccept: (candidate: PronounAssistCandidate) => void;
  onDismiss: () => void;
}

export function PronounAssistPill({ hint, onAccept, onDismiss }: PronounAssistPillProps) {
  return (
    <div
      className="pronoun-assist-pill"
      style={{
        left: hint.left,
        top: hint.top,
        transform: hint.placeAbove ? 'translateY(-100%)' : undefined,
      }}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {hint.candidates.length === 1 ? (
        <button
          type="button"
          className="pronoun-assist-action"
          onClick={() => onAccept(hint.candidates[0])}
          title="Press Tab to link this pronoun so gender/pronoun edits update here automatically"
        >
          <span>
            Link “{hint.word}” →{' '}
            <strong style={{ color: hint.candidates[0].entity.color }}>
              {hint.candidates[0].entity.name}
            </strong>
          </span>
          <kbd>Tab</kbd>
        </button>
      ) : (
        <div className="pronoun-assist-multi">
          <span>Link “{hint.word}”:</span>
          {hint.candidates.map((cand, idx) => (
            <button
              key={cand.entity.id}
              type="button"
              className="pronoun-assist-choice"
              onClick={() => onAccept(cand)}
              title={`Press ${idx + 1} to link to ${cand.entity.name}`}
            >
              <kbd>{idx + 1}</kbd>
              <strong style={{ color: cand.entity.color }}>{cand.entity.name}</strong>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className="pronoun-assist-close"
        onClick={onDismiss}
        title="Dismiss (Esc or keep typing)"
        aria-label="Dismiss pronoun suggestion"
      >
        <X size={11} />
      </button>
    </div>
  );
}
