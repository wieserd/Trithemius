/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { MutableRefObject } from 'react';

export type ResolvedSmartTypographyPreset = 'en' | 'de' | 'guillemets-fr' | 'guillemets-de';

export interface SmartTypographyOptions {
  enabledRef: MutableRefObject<boolean>;
  presetRef: MutableRefObject<ResolvedSmartTypographyPreset>;
}

const smartTypographyPluginKey = new PluginKey('smartTypography');

function isOpeningPosition(textBefore: string): boolean {
  return textBefore.length === 0 || /[\s([{–—\u00A0]$/.test(textBefore);
}

export const SmartTypographyExtension = Extension.create<SmartTypographyOptions>({
  name: 'smartTypography',

  addOptions() {
    return {
      enabledRef: { current: true },
      presetRef: { current: 'en' },
    };
  },

  addProseMirrorPlugins() {
    const { enabledRef, presetRef } = this.options;

    return [
      new Plugin({
        key: smartTypographyPluginKey,
        props: {
          handleTextInput(view, from, to, text) {
            if (!enabledRef.current || view.composing) return false;
            if (text.length !== 1) return false;

            const { state } = view;
            const $from = state.doc.resolve(from);
            if ($from.parent.type.name === 'codeBlock') return false;

            const codeMark = state.schema.marks.code;
            const activeMarks = state.storedMarks || $from.marks();
            if (codeMark && codeMark.isInSet(activeMarks)) return false;

            const textBefore = $from.parent.textBetween(
              Math.max(0, $from.parentOffset - 3),
              $from.parentOffset,
              '\uFFFC',
              '\uFFFC'
            );
            const preset = presetRef.current;

            // Ellipsis: ... -> …
            if (text === '.' && from === to && textBefore.endsWith('..')) {
              const tr = state.tr.insertText('…', from - 2, to);
              view.dispatch(tr);
              return true;
            }

            // Dashes: -- / ---
            if (text === '-' && from === to) {
              if (preset === 'de' || preset === 'guillemets-de') {
                if (textBefore.endsWith('–')) {
                  const tr = state.tr.insertText('—', from - 1, to);
                  view.dispatch(tr);
                  return true;
                }
                if (textBefore.endsWith('-')) {
                  const tr = state.tr.insertText('–', from - 1, to);
                  view.dispatch(tr);
                  return true;
                }
              } else if (textBefore.endsWith('-')) {
                const tr = state.tr.insertText('—', from - 1, to);
                view.dispatch(tr);
                return true;
              }
            }

            // Double quotes
            if (text === '"') {
              const open = isOpeningPosition(textBefore);
              let replacement = open ? '“' : '”';
              if (preset === 'de') replacement = open ? '„' : '“';
              else if (preset === 'guillemets-fr') replacement = open ? '«' : '»';
              else if (preset === 'guillemets-de') replacement = open ? '»' : '«';

              const tr = state.tr.insertText(replacement, from, to);
              view.dispatch(tr);
              return true;
            }

            // Single quotes / apostrophe
            if (text === "'") {
              const open = isOpeningPosition(textBefore);
              let replacement = open ? '‘' : '’';
              if (preset === 'de' || preset === 'guillemets-de') {
                replacement = open ? '‚' : '‘';
              }
              const tr = state.tr.insertText(replacement, from, to);
              view.dispatch(tr);
              return true;
            }

            return false;
          },
        },
      }),
    ];
  },
});
