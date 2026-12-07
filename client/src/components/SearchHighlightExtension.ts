/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface SearchHighlightState {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
  activeIndex: number;
}

export interface SearchRange {
  from: number;
  to: number;
  text: string;
}

export interface EditorSearchController {
  docId: string;
  getSelectedText: () => string;
  setHighlight: (opts: {
    query: string;
    matchCase: boolean;
    wholeWord: boolean;
    regex: boolean;
    activeIndex: number;
    scrollIntoView?: boolean;
  }) => { matchCount: number; error: string | null };
  replaceAt: (
    opts: {
      query: string;
      matchCase: boolean;
      wholeWord: boolean;
      regex: boolean;
    },
    activeIndex: number,
    replacement: string
  ) => { nextCount: number; nextIndex: number };
  replaceAll: (
    opts: {
      query: string;
      matchCase: boolean;
      wholeWord: boolean;
      regex: boolean;
    },
    replacement: string
  ) => number;
}

export const searchHighlightPluginKey = new PluginKey<SearchHighlightState>('searchHighlight');

const EMPTY_SEARCH_STATE: SearchHighlightState = {
  query: '',
  matchCase: false,
  wholeWord: false,
  regex: false,
  activeIndex: -1,
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function compileClientSearchRegex(opts: {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
}): { re: RegExp | null; error: string | null } {
  if (!opts.query) return { re: null, error: null };
  const flags = `g${opts.matchCase ? '' : 'i'}u`;
  if (opts.regex) {
    try {
      return { re: new RegExp(opts.query, flags), error: null };
    } catch (err) {
      return {
        re: null,
        error: err instanceof Error ? err.message : 'Invalid regular expression',
      };
    }
  }
  const escaped = escapeRegExp(opts.query);
  const pattern = opts.wholeWord
    ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`
    : escaped;
  return { re: new RegExp(pattern, flags), error: null };
}

export function findMatchRangesInPmDoc(
  doc: PMNode,
  opts: { query: string; matchCase: boolean; wholeWord: boolean; regex: boolean }
): { ranges: SearchRange[]; error: string | null } {
  const { re, error } = compileClientSearchRegex(opts);
  if (error || !re) return { ranges: [], error };

  const ranges: SearchRange[] = [];

  doc.descendants((node, pos) => {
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
      const localRe = new RegExp(re.source, re.flags);
      let m: RegExpExecArray | null;
      while ((m = localRe.exec(run.text)) !== null) {
        if (m[0].length === 0) {
          localRe.lastIndex = m.index + 1;
          continue;
        }
        const from = offsetToPmPos(run.segs, m.index);
        const to = offsetToPmPos(run.segs, m.index + m[0].length);
        ranges.push({ from, to, text: m[0] });
      }
    }

    return false;
  });

  return { ranges, error: null };
}

export const SearchHighlightExtension = Extension.create({
  name: 'searchHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<SearchHighlightState>({
        key: searchHighlightPluginKey,
        state: {
          init: () => EMPTY_SEARCH_STATE,
          apply(tr, value) {
            const meta = tr.getMeta(searchHighlightPluginKey) as Partial<SearchHighlightState> | undefined;
            if (meta) {
              return {
                query: meta.query ?? value.query,
                matchCase: meta.matchCase ?? value.matchCase,
                wholeWord: meta.wholeWord ?? value.wholeWord,
                regex: meta.regex ?? value.regex,
                activeIndex: meta.activeIndex ?? value.activeIndex,
              };
            }
            return value;
          },
        },
        props: {
          decorations(state) {
            const pluginState = searchHighlightPluginKey.getState(state);
            if (!pluginState || !pluginState.query) return DecorationSet.empty;
            const { ranges } = findMatchRangesInPmDoc(state.doc, pluginState);
            if (ranges.length === 0) return DecorationSet.empty;

            const decorations = ranges.map((r, idx) =>
              Decoration.inline(r.from, r.to, {
                class: idx === pluginState.activeIndex ? 'search-hit search-hit-active' : 'search-hit',
              })
            );
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
