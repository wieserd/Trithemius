/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import type { Editor as TipTapEditor } from '@tiptap/react';
import type { DictationLanguage, UiLanguage } from '../types';

export type DictationLocale = 'de-DE' | 'en-US' | 'en-GB';

export interface DictationEvent {
  phase: 'started' | 'partial' | 'final' | 'stopped' | 'error' | 'level';
  text?: string;
  error?: string;
  level?: number;
  locale?: string;
  onDevice?: boolean;
  sessionId?: string;
}

export interface DictationSessionHandle {
  stop: () => Promise<void>;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0?: { transcript?: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
  message?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getWebSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function resolveDictationLocale(
  setting: DictationLanguage | undefined,
  uiLanguage: UiLanguage,
  preferredLocale?: DictationLocale
): DictationLocale {
  if (setting === 'de-DE' || setting === 'en-US' || setting === 'en-GB') {
    return setting;
  }
  if (preferredLocale) {
    return preferredLocale;
  }
  if (uiLanguage === 'de') {
    return 'de-DE';
  }
  return 'en-US';
}

export function isDictationSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.trithemiusNative?.startDictation === 'function') {
    return true;
  }
  return Boolean(getWebSpeechRecognitionCtor());
}

export async function startDictationSession(
  opts: { locale: DictationLocale; preferOnDevice?: boolean },
  onEvent: (ev: DictationEvent) => void
): Promise<DictationSessionHandle> {
  const nativeStart = window.trithemiusNative?.startDictation;
  const nativeStop = window.trithemiusNative?.stopDictation;

  if (typeof nativeStart === 'function' && typeof nativeStop === 'function') {
    let closed = false;
    let activeSessionId: string | null = null;

    const listener = (customEv: Event) => {
      if (closed) return;
      const detail = (customEv as CustomEvent<DictationEvent>).detail;
      if (!detail || !detail.phase) return;
      if (detail.phase === 'started' && detail.sessionId && !activeSessionId) {
        activeSessionId = detail.sessionId;
      }
      if (activeSessionId && detail.sessionId && detail.sessionId !== activeSessionId) {
        return;
      }
      onEvent(detail);
      if (detail.phase === 'stopped') {
        cleanup();
      }
    };

    const cleanup = () => {
      if (closed) return;
      closed = true;
      window.removeEventListener('trithemius-dictation', listener);
    };

    window.addEventListener('trithemius-dictation', listener);

    try {
      const res = await nativeStart({
        locale: opts.locale,
        preferOnDevice: opts.preferOnDevice !== false,
      });
      if (!res?.ok) {
        cleanup();
        throw new Error(res?.error || 'Unable to start macOS speech recognition.');
      }
      if (res.sessionId) {
        activeSessionId = res.sessionId;
      }
    } catch (err) {
      cleanup();
      throw err;
    }

    return {
      stop: async () => {
        if (closed) return;
        try {
          await nativeStop();
        } finally {
          window.setTimeout(cleanup, 120);
        }
      },
    };
  }

  const Ctor = getWebSpeechRecognitionCtor();
  if (!Ctor) {
    throw new Error('Speech recognition is not supported in this browser.');
  }

  const rec = new Ctor();
  rec.lang = opts.locale;
  rec.continuous = true;
  rec.interimResults = true;

  let manualStop = false;
  let lastEmittedFinal = '';
  let lastInterim = '';
  let pauseTimer: number | null = null;

  const clearPauseTimer = () => {
    if (pauseTimer !== null) {
      window.clearTimeout(pauseTimer);
      pauseTimer = null;
    }
  };

  const schedulePauseFinalize = () => {
    clearPauseTimer();
    pauseTimer = window.setTimeout(() => {
      pauseTimer = null;
      const pending = lastInterim.trim();
      if (!pending || manualStop) return;
      lastInterim = '';
      lastEmittedFinal = pending;
      onEvent({ phase: 'final', text: pending, locale: opts.locale, onDevice: false });
      try {
        rec.stop();
      } catch {
        // onend will restart while !manualStop
      }
    }, 3000);
  };

  rec.onstart = () => {
    onEvent({ phase: 'started', locale: opts.locale, onDevice: false });
  };

  rec.onresult = (ev) => {
    let interimText = '';
    for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
      const res = ev.results[i];
      const chunk = res[0]?.transcript ?? '';
      if (!chunk) continue;
      if (res.isFinal) {
        clearPauseTimer();
        lastInterim = '';
        const trimmed = chunk.trim();
        if (trimmed && trimmed !== lastEmittedFinal) {
          lastEmittedFinal = trimmed;
          onEvent({ phase: 'final', text: trimmed, locale: opts.locale, onDevice: false });
        }
      } else {
        interimText += chunk;
      }
    }
    const cleanInterim = interimText.trim();
    if (cleanInterim) {
      const changed = cleanInterim !== lastInterim;
      lastInterim = cleanInterim;
      onEvent({ phase: 'partial', text: cleanInterim, locale: opts.locale, onDevice: false });
      if (changed || pauseTimer === null) {
        schedulePauseFinalize();
      }
    }
  };

  rec.onerror = (ev) => {
    clearPauseTimer();
    const code = ev.error || 'unknown';
    if (code === 'aborted' && manualStop) return;
    if (code === 'no-speech' && !manualStop) return;
    onEvent({
      phase: 'error',
      error: ev.message || `Speech recognition error: ${code}`,
    });
  };

  rec.onend = () => {
    clearPauseTimer();
    if (!manualStop) {
      // Auto-restart Web Speech recognition cleanly until stopped
      try {
        rec.start();
        return;
      } catch {
        // fall through to stopped
      }
    }
    onEvent({ phase: 'stopped' });
  };

  rec.start();

  return {
    stop: async () => {
      manualStop = true;
      clearPauseTimer();
      try {
        rec.stop();
      } catch {
        // ignore already-stopped
      }
    },
  };
}

export class LiveDictationCursor {
  private range: { from: number; to: number } | null = null;
  private hadLeadingSpace = false;

  hasActiveRange(): boolean {
    return this.range !== null;
  }

  mapThroughTransaction(tr: { mapping: { map: (pos: number, assoc?: number) => number } }): void {
    if (!this.range) return;
    const from = tr.mapping.map(this.range.from, 1);
    const to = tr.mapping.map(this.range.to, -1);
    if (to < from) {
      this.range = null;
      this.hadLeadingSpace = false;
    } else {
      this.range = { from, to };
    }
  }

  updatePartial(editor: TipTapEditor, rawText: string): void {
    if (editor.isDestroyed) return;
    const cleaned = rawText.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;

    const docSize = editor.state.doc.content.size;
    let from: number;
    let to: number;

    if (!this.range) {
      from = editor.state.selection.from;
      to = editor.state.selection.to;
      const { $from } = editor.state.selection;
      const parentTextBefore = $from.parent.isTextblock
        ? $from.parent.textBetween(0, $from.parentOffset, '\uFFFC', '\uFFFC')
        : '';
      const lastChar = parentTextBefore.slice(-1);
      this.hadLeadingSpace = parentTextBefore.length > 0 && !/[\s(\[„“«»"']/.test(lastChar);
    } else {
      from = Math.max(0, Math.min(this.range.from, docSize));
      to = Math.max(from, Math.min(this.range.to, docSize));
    }

    const needsSpace = this.hadLeadingSpace && !/^[.,;:!?)\]"”»…]/.test(cleaned.slice(0, 1));
    const textToInsert = needsSpace ? ` ${cleaned}` : cleaned;

    const tr = editor.state.tr
      .insertText(textToInsert, from, to)
      .setMeta('addToHistory', false)
      .setMeta('trithemiusDictationPartial', true);
    editor.view.dispatch(tr);
    this.range = { from, to: from + textToInsert.length };
  }

  commitFinal(editor: TipTapEditor, rawText: string): void {
    if (editor.isDestroyed) {
      this.reset();
      return;
    }
    if (this.range) {
      const docSize = editor.state.doc.content.size;
      const from = Math.max(0, Math.min(this.range.from, docSize));
      const to = Math.max(from, Math.min(this.range.to, docSize));
      if (to > from) {
        const delTr = editor.state.tr
          .delete(from, to)
          .setMeta('addToHistory', false)
          .setMeta('trithemiusDictationPartial', true);
        editor.view.dispatch(delTr);
      }
      editor.commands.setTextSelection(from);
      this.reset();
    }
    insertDictatedTextIntoEditor(editor, rawText);
  }

  reset(): void {
    this.range = null;
    this.hadLeadingSpace = false;
  }
}

export function insertDictatedTextIntoEditor(editor: TipTapEditor, rawText: string): void {
  const cleaned = rawText.replace(/[ \t]+/g, ' ').trim();
  if (!cleaned || editor.isDestroyed) return;

  const paragraphs = cleaned
    .split(/\r?\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return;

  const { selection } = editor.state;
  const { $from } = selection;
  const parentTextBefore = $from.parent.isTextblock
    ? $from.parent.textBetween(0, $from.parentOffset, '\uFFFC', '\uFFFC')
    : '';
  const lastChar = parentTextBefore.slice(-1);
  const firstChar = paragraphs[0].slice(0, 1);

  const needsLeadingSpace =
    parentTextBefore.length > 0 &&
    !/[\s(\[„“«»"']/.test(lastChar) &&
    !/^[.,;:!?)\]"”»…]/.test(firstChar);

  const firstParagraphText = needsLeadingSpace ? ` ${paragraphs[0]}` : paragraphs[0];

  if (paragraphs.length === 1) {
    editor.chain().focus().insertContent(firstParagraphText).run();
    return;
  }

  const content: Array<{ type: 'paragraph'; content: Array<{ type: 'text'; text: string }> }> = paragraphs.map(
    (p, idx) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: idx === 0 ? firstParagraphText : p }],
    })
  );
  editor.chain().focus().insertContent(content).run();
}
