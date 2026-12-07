/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle2, RotateCcw, Trash2, X } from 'lucide-react';
import { api } from '../api';
import { CommentColor, EditorialComment } from '../types';
import { broadcastLocalSync } from '../hooks/useProjectSync';

const COMMENT_COLORS: Array<{ id: CommentColor; label: string; hex: string }> = [
  { id: 'amber', label: 'Amber', hex: '#d97706' },
  { id: 'blue', label: 'Blue', hex: '#2563eb' },
  { id: 'rose', label: 'Rose', hex: '#e11d48' },
  { id: 'green', label: 'Green', hex: '#16a34a' },
];

interface InlineCommentPopoverProps {
  projectId: string;
  comment: EditorialComment;
  anchorRect: { left: number; top: number; bottom: number };
  onSaved: (updated: EditorialComment) => void | Promise<void>;
  onClose: () => void;
  onDelete: () => void | Promise<void>;
}

export function InlineCommentPopover({
  projectId,
  comment,
  anchorRect,
  onSaved,
  onClose,
  onDelete,
}: InlineCommentPopoverProps) {
  const [bodyDraft, setBodyDraft] = useState(comment.body);
  const [colorDraft, setColorDraft] = useState<CommentColor>(comment.color);
  const [resolvedDraft, setResolvedDraft] = useState(comment.resolved);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);

  const persist = useCallback(
    async (
      closeAfter: boolean,
      override?: { body?: string; color?: CommentColor; resolved?: boolean }
    ) => {
      if (savingRef.current) return;
      const nextBody = override?.body ?? bodyDraft;
      const nextColor = override?.color ?? colorDraft;
      const nextResolved = override?.resolved ?? resolvedDraft;

      const changed =
        dirtyRef.current ||
        nextBody !== comment.body ||
        nextColor !== comment.color ||
        nextResolved !== comment.resolved;

      if (!changed) {
        if (closeAfter) onClose();
        return;
      }

      savingRef.current = true;
      setSaving(true);
      setSaveError(null);
      try {
        const res = await api.updateComment(projectId, comment.id, {
          body: nextBody,
          color: nextColor,
          resolved: nextResolved,
        });
        dirtyRef.current = false;
        broadcastLocalSync(projectId, 'comments');
        await onSaved(res.comment);
        if (closeAfter) onClose();
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Failed to save comment');
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [bodyDraft, colorDraft, resolvedDraft, comment, projectId, onSaved, onClose]
  );

  const persistRef = useRef(persist);
  persistRef.current = persist;

  useEffect(() => {
    const id = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 's' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        void persistRef.current(true);
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      void persistRef.current(true);
    };
    document.addEventListener('mousedown', onDocMouseDown, true);
    return () => document.removeEventListener('mousedown', onDocMouseDown, true);
  }, []);

  const left = Math.min(window.innerWidth - 360, Math.max(12, anchorRect.left - 24));
  const placeAbove = anchorRect.bottom + 240 > window.innerHeight && anchorRect.top > 220;
  const top = placeAbove ? anchorRect.top - 8 : anchorRect.bottom + 8;

  const content = (
    <div
      ref={containerRef}
      className="inline-comment-popover"
      style={{
        left,
        top,
        transform: placeAbove ? 'translateY(-100%)' : undefined,
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="inline-footnote-header">
        <span className="comment-badge">Comment</span>
        <div className="comment-color-dots">
          {COMMENT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`comment-color-dot ${colorDraft === c.id ? 'active' : ''}`}
              style={{ backgroundColor: c.hex }}
              title={c.label}
              aria-label={`Comment color ${c.label}`}
              onClick={() => {
                setColorDraft(c.id);
                dirtyRef.current = true;
                void persist(false, { color: c.id });
              }}
            />
          ))}
        </div>

        <div className="inline-block-actions" style={{ marginLeft: 'auto' }}>
          <button
            type="button"
            className={`inline-block-icon-btn ${resolvedDraft ? 'is-save' : ''}`}
            onClick={() => {
              const next = !resolvedDraft;
              setResolvedDraft(next);
              dirtyRef.current = true;
              void persist(false, { resolved: next });
            }}
            title={resolvedDraft ? 'Reopen comment' : 'Mark comment resolved'}
            aria-label={resolvedDraft ? 'Reopen comment' : 'Resolve comment'}
          >
            {resolvedDraft ? <RotateCcw size={12} /> : <CheckCircle2 size={13} />}
          </button>
          <button
            type="button"
            className="inline-block-icon-btn is-save"
            onClick={() => void persist(true)}
            disabled={saving}
            title="Save & close (⌘S or click outside)"
            aria-label="Save comment"
          >
            <Check size={13} />
          </button>
          <button
            type="button"
            className="inline-block-icon-btn block-ref-remove-btn"
            onClick={() => void onDelete()}
            title="Delete comment only (keeps marked manuscript text)"
            aria-label="Delete comment"
          >
            <Trash2 size={12} />
          </button>
          <button
            type="button"
            className="inline-block-icon-btn"
            onClick={onClose}
            title="Close (Esc)"
            aria-label="Close comment popover"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {comment.anchorText && (
        <div className="inline-footnote-anchor-text" title="Marked manuscript passage">
          {comment.anchorText}
        </div>
      )}

      <textarea
        ref={textareaRef}
        className="textarea inline-comment-textarea"
        rows={3}
        value={bodyDraft}
        onChange={(e) => {
          setBodyDraft(e.target.value);
          dirtyRef.current = true;
        }}
        placeholder="Write editorial note or TODO… (private — never exports to print)"
      />

      {saveError && <div className="inline-block-error">{saveError}</div>}
    </div>
  );

  return createPortal(content, document.body);
}
