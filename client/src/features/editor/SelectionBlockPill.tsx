/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Editor as TipTapEditor } from '@tiptap/react';
import { Blocks, MessageSquarePlus, MessageSquareQuote, Type, X } from 'lucide-react';
import { ContentBlock, Entity, TipTapNode } from '../../types';
import { resolveEntityLabel } from '../../utils/entityHelpers';
import { summarizeUniqueBlockTitle } from '../../utils/blockTitleSummary';

export interface ExtractedBlockUnit {
  doc: TipTapNode;
  plainText: string;
  headingText?: string;
}

export type SelectionSplitItem =
  | { kind: 'newBlock'; unit: ExtractedBlockUnit }
  | { kind: 'passthrough'; node: TipTapNode };

export interface SelectionExtractionResult {
  doc: TipTapNode;
  plainText: string;
  headingText?: string;
  splitItems: SelectionSplitItem[];
  unitCount: number;
}

export interface SelectionBlockAction {
  from: number;
  to: number;
  suggestedTitle: string;
  unitCount: number;
  splitPreviewTitles: string[];
  left: number;
  top: number;
  placeAbove: boolean;
}

function collectNodePlainText(
  node: TipTapNode,
  entities: Map<string, Entity>,
  blocks: Map<string, ContentBlock>
): string {
  if (node.type === 'text') {
    return node.text ?? '';
  }
  if (node.type === 'hardBreak') {
    return ' ';
  }
  if (node.type === 'entityRef') {
    const eid = String(node.attrs?.entityId ?? '');
    return resolveEntityLabel(entities.get(eid), node.attrs);
  }
  if (node.type === 'blockRef') {
    const bid = String(node.attrs?.blockId ?? '');
    return blocks.get(bid)?.title ?? '';
  }
  return (node.content ?? [])
    .map((child) => collectNodePlainText(child, entities, blocks))
    .join('');
}

export function extractSelectionToTipTapDoc(
  editor: TipTapEditor,
  entities: Map<string, Entity>,
  blocks: Map<string, ContentBlock>
): SelectionExtractionResult | null {
  const { selection } = editor.state;
  if (selection.empty) return null;

  if (
    'node' in selection &&
    (selection as { node?: { type?: { name?: string } } }).node?.type?.name === 'blockRef'
  ) {
    return null;
  }

  const slice = selection.content();
  const content: TipTapNode[] = [];
  let pendingInline: TipTapNode[] = [];

  const flushInline = () => {
    if (pendingInline.length > 0) {
      content.push({ type: 'paragraph', content: pendingInline });
      pendingInline = [];
    }
  };

  slice.content.forEach((pmNode) => {
    const json = pmNode.toJSON() as TipTapNode;
    if (pmNode.isInline || pmNode.isText) {
      pendingInline.push(json);
    } else {
      flushInline();
      content.push(json);
    }
  });
  flushInline();

  if (content.length === 0) return null;

  const nonEmptyNodes: Array<{ node: TipTapNode; txt: string }> = [];
  const blockTexts: string[] = [];
  let headingText: string | undefined;

  for (const node of content) {
    const txt = collectNodePlainText(node, entities, blocks).replace(/\s+/g, ' ').trim();
    const isMediaOrStructural =
      node.type === 'entityImage' || node.type === 'blockRef' || node.type === 'horizontalRule';
    if (!txt && !isMediaOrStructural) {
      continue;
    }
    if (txt) {
      if (blockTexts.length === 0 && node.type === 'heading') {
        headingText = txt;
      }
      blockTexts.push(txt);
    }
    nonEmptyNodes.push({ node, txt });
  }

  const splitItems: SelectionSplitItem[] = [];
  for (let i = 0; i < nonEmptyNodes.length; i++) {
    const { node, txt } = nonEmptyNodes[i];
    if (node.type === 'blockRef' || node.type === 'horizontalRule') {
      splitItems.push({ kind: 'passthrough', node });
      continue;
    }
    if (node.type === 'heading') {
      const next = nonEmptyNodes[i + 1];
      if (next && next.node.type !== 'heading' && next.node.type !== 'blockRef' && next.node.type !== 'horizontalRule') {
        const combinedText = `${txt} ${next.txt}`.trim();
        splitItems.push({
          kind: 'newBlock',
          unit: {
            doc: { type: 'doc', content: [node, next.node] },
            plainText: combinedText,
            headingText: txt || undefined,
          },
        });
        i++;
        continue;
      }
      splitItems.push({
        kind: 'newBlock',
        unit: {
          doc: { type: 'doc', content: [node] },
          plainText: txt,
          headingText: txt || undefined,
        },
      });
      continue;
    }

    splitItems.push({
      kind: 'newBlock',
      unit: {
        doc: { type: 'doc', content: [node] },
        plainText: txt || (node.type === 'entityImage' ? 'Portrait Image' : ''),
      },
    });
  }

  const unitCount = splitItems.filter((item) => item.kind === 'newBlock').length;
  const plainText = blockTexts.join(' ').trim();
  if (unitCount === 0 || !plainText) return null;

  return {
    doc: { type: 'doc', content },
    plainText,
    ...(headingText ? { headingText } : {}),
    splitItems,
    unitCount,
  };
}

export function detectSelectionBlockAction(
  editor: TipTapEditor,
  entities: Map<string, Entity>,
  blocks: Map<string, ContentBlock>,
  allowBlockInsertion: boolean
): SelectionBlockAction | null {
  const { selection } = editor.state;
  if (!allowBlockInsertion || selection.empty) return null;

  const extracted = extractSelectionToTipTapDoc(editor, entities, blocks);
  if (!extracted) return null;

  const existingTitles = Array.from(blocks.values()).map((b) => b.title);
  const suggestedTitle = summarizeUniqueBlockTitle(extracted.plainText, existingTitles, {
    headingText: extracted.headingText,
    maxWords: 3,
  });

  const splitPreviewTitles: string[] = [];
  if (extracted.unitCount >= 2) {
    const used = [...existingTitles];
    for (const item of extracted.splitItems) {
      if (item.kind !== 'newBlock') continue;
      const t = summarizeUniqueBlockTitle(item.unit.plainText, used, {
        headingText: item.unit.headingText,
        maxWords: 3,
      });
      used.push(t);
      splitPreviewTitles.push(t);
    }
  }

  let left = 24;
  let top = 120;
  let placeAbove = true;
  try {
    const startCoords = editor.view.coordsAtPos(selection.from);
    const endCoords = editor.view.coordsAtPos(selection.to);
    const center = (startCoords.left + Math.max(startCoords.left, endCoords.right)) / 2;
    const maxWidth = extracted.unitCount >= 2 ? 360 : 340;
    left = Math.min(window.innerWidth - maxWidth, Math.max(12, center - 80));
    placeAbove = startCoords.top > 56;
    top = placeAbove ? startCoords.top - 8 : endCoords.bottom + 8;
  } catch {
    // ignore fallback coords
  }

  return {
    from: selection.from,
    to: selection.to,
    suggestedTitle,
    unitCount: extracted.unitCount,
    splitPreviewTitles,
    left,
    top,
    placeAbove,
  };
}

interface SelectionBlockPillProps {
  action: SelectionBlockAction;
  busyMode?: 'single' | 'split' | 'footnote' | 'comment' | null;
  onConvertSingle: () => void;
  onConvertSplit: () => void;
  onCreateFootnote?: () => void;
  onCreateComment?: () => void;
  onOpenFormat?: () => void;
  onDismiss: () => void;
}

export function SelectionBlockPill({
  action,
  busyMode,
  onConvertSingle,
  onConvertSplit,
  onCreateFootnote,
  onCreateComment,
  onOpenFormat,
  onDismiss,
}: SelectionBlockPillProps) {
  const isBusy = Boolean(busyMode);

  return (
    <div
      className="selection-block-pill"
      style={{
        left: action.left,
        top: action.top,
        transform: action.placeAbove ? 'translateY(-100%)' : undefined,
      }}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {action.unitCount <= 1 ? (
        <button
          type="button"
          className="selection-block-btn"
          disabled={isBusy}
          onClick={onConvertSingle}
          title={`Turn selected text into Content Block “${action.suggestedTitle}”`}
        >
          <Blocks size={13} />
          <strong>{busyMode === 'single' ? 'Creating…' : 'Block'}</strong>
          <span className="selection-block-preview">“{action.suggestedTitle}”</span>
        </button>
      ) : (
        <>
          <button
            type="button"
            className="selection-block-btn"
            disabled={isBusy}
            onClick={onConvertSplit}
            title={`Split into ${action.unitCount} unique blocks: ${action.splitPreviewTitles
              .slice(0, 5)
              .map((t) => `“${t}”`)
              .join(', ')}${action.splitPreviewTitles.length > 5 ? '…' : ''}`}
          >
            <Blocks size={13} />
            <strong>{busyMode === 'split' ? 'Creating…' : `${action.unitCount} Blocks`}</strong>
          </button>
          <span className="selection-block-sep" />
          <button
            type="button"
            className="selection-block-btn is-secondary"
            disabled={isBusy}
            onClick={onConvertSingle}
            title={`Keep all selected paragraphs in 1 block “${action.suggestedTitle}”`}
          >
            <span>{busyMode === 'single' ? 'Creating…' : '1 Block'}</span>
          </button>
        </>
      )}
      {onCreateFootnote && (
        <>
          <span className="selection-block-sep" />
          <button
            type="button"
            className="selection-block-btn is-footnote"
            disabled={isBusy}
            onClick={onCreateFootnote}
            title="Attach a footnote using the full marked text (keeps text intact)"
          >
            <MessageSquareQuote size={12} />
            <span>{busyMode === 'footnote' ? 'Creating…' : 'Footnote'}</span>
          </button>
        </>
      )}
      {onCreateComment && (
        <>
          <span className="selection-block-sep" />
          <button
            type="button"
            className="selection-block-btn is-comment"
            disabled={isBusy}
            onClick={onCreateComment}
            title="Add private editorial comment / TODO (never exports to print)"
          >
            <MessageSquarePlus size={12} />
            <span>{busyMode === 'comment' ? 'Adding…' : 'Comment'}</span>
          </button>
        </>
      )}
      {onOpenFormat && (
        <>
          <span className="selection-block-sep" />
          <button
            type="button"
            className="selection-block-btn is-format"
            disabled={isBusy}
            onClick={onOpenFormat}
            title="Open floating formatting menu"
          >
            <Type size={12} />
            <span>Format</span>
          </button>
        </>
      )}
      <button
        type="button"
        className="pronoun-assist-close"
        onClick={onDismiss}
        title="Dismiss (Esc)"
        aria-label="Dismiss selection block option"
      >
        <X size={11} />
      </button>
    </div>
  );
}
