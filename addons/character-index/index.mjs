/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

function collectEntityIds(node, out = []) {
  if (!node) return out;
  if (node.type === 'entityRef' && node.attrs && node.attrs.entityId) {
    out.push(String(node.attrs.entityId));
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      collectEntityIds(child, out);
    }
  }
  return out;
}

function flattenBinder(nodes, trail = [], out = []) {
  for (const node of nodes || []) {
    const nextTrail = [...trail, node.title];
    if (node.type === 'doc') {
      out.push({ id: node.id, title: node.title, path: nextTrail.join(' > '), includeInCompile: node.includeInCompile });
    }
    if (Array.isArray(node.children)) {
      flattenBinder(node.children, nextTrail, out);
    }
  }
  return out;
}

function escapeLatexSimple(str) {
  return String(str)
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([{}&%$#_])/g, '\\$1');
}

export default {
  async run(ctx) {
    const sections = flattenBinder(ctx.project.binder);
    const entityMap = new Map(ctx.entities.map((e) => [e.id, e]));
    const indexMap = new Map();

    for (const sec of sections) {
      const data = ctx.docs.get(sec.id);
      if (!data) continue;
      const refs = collectEntityIds(data.doc);
      for (const eid of refs) {
        const ent = entityMap.get(eid);
        if (!ent) continue;
        if (!indexMap.has(eid)) {
          indexMap.set(eid, {
            id: ent.id,
            name: ent.name,
            kind: ent.kind,
            sections: [],
            totalMentions: 0,
          });
        }
        const entry = indexMap.get(eid);
        entry.totalMentions++;
        if (!entry.sections.includes(sec.path)) {
          entry.sections.push(sec.path);
        }
      }
    }

    const entries = Array.from(indexMap.values()).sort((a, b) => a.name.localeCompare(b.name));
    const plainTextIndex = entries
      .map((e) => `${e.name} (${e.kind}) — ${e.sections.join('; ')}`)
      .join('\n');

    const latexSnippet = entries.length
      ? [
          '\\section*{Index of Names \\& Concepts}',
          '\\begin{itemize}',
          ...entries.map(
            (e) => `  \\item \\textbf{${escapeLatexSimple(e.name)}} (${escapeLatexSimple(e.kind)}): ${escapeLatexSimple(e.sections.join(', '))}`
          ),
          '\\end{itemize}',
        ].join('\n')
      : '% No entity references found in compiled sections.';

    return {
      indexedEntityCount: entries.length,
      entries,
      plainTextIndex,
      latexSnippet,
    };
  },
};
