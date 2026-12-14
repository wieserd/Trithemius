/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  DEFAULT_PROSE_LENS,
  ProseLensConfig,
  ResolvedProseLang,
  findProseIssuesInParagraph,
} from '../utils/proseAnalyzer';

export interface ProseLensPluginState {
  enabled: boolean;
  lang: ResolvedProseLang;
  lens: ProseLensConfig;
}

export const proseLensPluginKey = new PluginKey<ProseLensPluginState>('proseLens');

const INITIAL_LENS_STATE: ProseLensPluginState = {
  enabled: false,
  lang: 'en',
  lens: DEFAULT_PROSE_LENS,
};

function hasActiveLens(lens: ProseLensConfig): boolean {
  return (
    lens.filler ||
    lens.repetition ||
    lens.passive ||
    lens.longSentence ||
    lens.adverb ||
    lens.dialogueTag
  );
}

export const ProseLensExtension = Extension.create({
  name: 'proseLens',

  addProseMirrorPlugins() {
    return [
      new Plugin<ProseLensPluginState>({
        key: proseLensPluginKey,
        state: {
          init: () => INITIAL_LENS_STATE,
          apply(tr, value) {
            const meta = tr.getMeta(proseLensPluginKey) as Partial<ProseLensPluginState> | undefined;
            if (meta) {
              return {
                enabled: meta.enabled ?? value.enabled,
                lang: meta.lang ?? value.lang,
                lens: meta.lens ?? value.lens,
              };
            }
            return value;
          },
        },
        props: {
          decorations(state) {
            const pluginState = proseLensPluginKey.getState(state);
            if (!pluginState || !pluginState.enabled || !hasActiveLens(pluginState.lens)) {
              return DecorationSet.empty;
            }

            const decorations: Decoration[] = [];

            state.doc.descendants((node, pos) => {
              if (!node.isTextblock) return true;

              const runs: Array<{
                text: string;
                segs: Array<{ pmStart: number; runStart: number; runEnd: number }>;
              }> = [];
              let curText = '';
              let curSegs: Array<{ pmStart: number; runStart: number; runEnd: number }> = [];
              let childOffset = 0;

              for (let i = 0; i < node.childCount; i++) {
                const child = node.child(i);
                const childPmStart = pos + 1 + childOffset;
                if (child.isText && child.text) {
                  const runStart = curText.length;
                  const runEnd = runStart + child.text.length;
                  curSegs.push({ pmStart: childPmStart, runStart, runEnd });
                  curText += child.text;
                } else if (curSegs.length > 0) {
                  runs.push({ text: curText, segs: curSegs });
                  curText = '';
                  curSegs = [];
                }
                childOffset += child.nodeSize;
              }
              if (curSegs.length > 0) {
                runs.push({ text: curText, segs: curSegs });
              }

              const offsetToPmPos = (
                segs: Array<{ pmStart: number; runStart: number; runEnd: number }>,
                offset: number
              ): number => {
                for (const seg of segs) {
                  if (offset >= seg.runStart && offset <= seg.runEnd) {
                    return seg.pmStart + (offset - seg.runStart);
                  }
                }
                const last = segs[segs.length - 1];
                return last ? last.pmStart + (last.runEnd - last.runStart) : pos + 1;
              };

              for (const run of runs) {
                const issues = findProseIssuesInParagraph(
                  run.text,
                  pluginState.lang,
                  pluginState.lens
                );
                for (const iss of issues) {
                  const from = offsetToPmPos(run.segs, iss.from);
                  const to = offsetToPmPos(run.segs, iss.to);
                  if (to > from) {
                    decorations.push(
                      Decoration.inline(from, to, {
                        class: `prose-lens-mark prose-lens-${iss.category}`,
                        title: iss.message,
                      })
                    );
                  }
                }
              }

              return false;
            });

            return decorations.length > 0
              ? DecorationSet.create(state.doc, decorations)
              : DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
