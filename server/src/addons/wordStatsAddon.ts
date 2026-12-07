/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { AddonDefinition } from '../types.js';
import { collectRefsInDoc, countWords } from '../convert/tiptapHtml.js';
import { flattenBinderDocs } from '../storage/projectStore.js';

export const wordStatsAddon: AddonDefinition = {
  manifest: {
    id: 'manuscript-stats',
    name: 'Manuscript Stats & Entity Radar',
    version: '1.0.0',
    description:
      'Computes total resolved word counts, estimated reading time, entity mention counts across sections, and reusable block reuse metrics.',
    capabilities: ['analyze-words', 'entity-mentions', 'block-reuse'],
  },

  async run(ctx) {
    const allDocs = flattenBinderDocs(ctx.project.binder, false);
    const compiledDocs = flattenBinderDocs(ctx.project.binder, true);

    let totalWords = 0;
    let compiledWords = 0;
    const entityMentions = new Map<string, number>();
    const blockUses = new Map<string, number>();
    const perDocument: Array<{ id: string; title: string; words: number; includeInCompile: boolean }> = [];

    for (const node of allDocs) {
      const data = ctx.docs.get(node.id);
      const words = data ? countWords(ctx.resolvePlainText(data.doc)) : 0;
      totalWords += words;
      if (node.includeInCompile) compiledWords += words;

      perDocument.push({
        id: node.id,
        title: node.title,
        words,
        includeInCompile: node.includeInCompile,
      });

      if (data) {
        const refs = collectRefsInDoc(data.doc);
        for (const eid of refs.entityIds) {
          entityMentions.set(eid, (entityMentions.get(eid) ?? 0) + 1);
        }
        for (const bid of refs.blockIds) {
          blockUses.set(bid, (blockUses.get(bid) ?? 0) + 1);
        }
      }
    }

    const readingMinutes = Math.max(1, Math.round(compiledWords / 225));

    return {
      totalDocuments: allDocs.length,
      compiledDocuments: compiledDocs.length,
      totalWords,
      compiledWords,
      estimatedReadingMinutes: readingMinutes,
      entities: ctx.entities.map((e) => ({
        id: e.id,
        name: e.name,
        kind: e.kind,
        mentions: entityMentions.get(e.id) ?? 0,
      })),
      blocks: ctx.blocks.map((b) => ({
        id: b.id,
        title: b.title,
        uses: blockUses.get(b.id) ?? 0,
      })),
      longestDocuments: [...perDocument].sort((a, b) => b.words - a.words).slice(0, 8),
    };
  },
};
