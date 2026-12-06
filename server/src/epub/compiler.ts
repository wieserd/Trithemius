import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import {
  BinderNode,
  ContentBlock,
  DocumentData,
  Entity,
  ProjectMeta,
  TemplateDetail,
} from '../types.js';
import { buildResolveContext } from '../storage/projectStore.js';
import { tipTapToHtml } from '../convert/tiptapHtml.js';
import { resolveBinary } from '../latex/compiler.js';
import {
  resolveContinuationSeparator,
  resolveNodeRole,
  stripHeadingsFromTipTap,
} from '../latex/sectionRoles.js';

const execFileAsync = promisify(execFile);

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEpubCss(template: TemplateDetail): string {
  const { typography } = template;
  const fontStack = typography.bodyFont
    ? `"${typography.bodyFont.replace(/"/g, '')}", Georgia, serif`
    : 'Georgia, serif';

  return `
body {
  font-family: ${fontStack};
  font-size: ${typography.fontSizePt || 11}pt;
  line-height: ${typography.lineSpacing || 1.35};
  text-align: ${typography.textAlign};
  margin: 0 auto;
}
p {
  margin-top: 0;
  margin-bottom: ${typography.paragraphSpacingEm ?? 0}em;
  text-indent: ${typography.firstLineIndentEm ?? 1.2}em;
}
h1 + p, h2 + p, h3 + p, blockquote + p {
  text-indent: 0;
}
h1, h2, h3 {
  font-family: "${(typography.headingFont || typography.bodyFont || 'Georgia').replace(/"/g, '')}", Georgia, serif;
  page-break-after: avoid;
}
blockquote {
  margin: 1em 1.5em;
  font-style: italic;
}
.scene-break {
  text-align: center;
  margin: 1.4em 0;
  text-indent: 0;
  letter-spacing: 0.2em;
}
.scene-gap {
  height: 1.2em;
}
.page-break {
  page-break-before: always;
  break-before: page;
}
${template.epub.customCss || ''}
`.trim();
}

export async function compileProjectToEpub(
  project: ProjectMeta,
  docs: Map<string, DocumentData>,
  entities: Entity[],
  blocks: ContentBlock[],
  template: TemplateDetail,
  options: { includeToc?: boolean; date?: string } = {}
): Promise<{ epubBuffer: Buffer }> {
  const ctx = buildResolveContext(entities, blocks);
  const parts: string[] = [];
  let hasEmittedContent = false;

  const walk = (nodes: BinderNode[], depth: number) => {
    for (const node of nodes) {
      if (!node.includeInCompile) continue;

      const role = resolveNodeRole(node, depth, template);
      if (node.pageBreakBefore && hasEmittedContent) {
        parts.push('<div class="page-break"></div>');
      }

      switch (role) {
        case 'part':
          parts.push(`<h1 class="part">${escapeHtml(node.title || 'Part')}</h1>`);
          hasEmittedContent = true;
          break;
        case 'chapter':
          parts.push(`<h1>${escapeHtml(node.title || 'Untitled')}</h1>`);
          hasEmittedContent = true;
          break;
        case 'section': {
          const lvl = Math.min(6, Math.max(2, depth + 1));
          parts.push(`<h${lvl}>${escapeHtml(node.title || 'Untitled')}</h${lvl}>`);
          hasEmittedContent = true;
          break;
        }
        case 'frontmatter':
          if (node.title.trim()) {
            parts.push(`<h1 class="unnumbered unlisted">${escapeHtml(node.title)}</h1>`);
            hasEmittedContent = true;
          }
          break;
        case 'continuation': {
          if (hasEmittedContent && !node.pageBreakBefore) {
            const sep = resolveContinuationSeparator(node, template);
            if (sep === 'blank-line') {
              parts.push('<div class="scene-gap"></div>');
            } else if (sep === 'ornament') {
              const ornament = template.chapters.continuationOrnament || '* * *';
              parts.push(`<p class="scene-break">${escapeHtml(ornament)}</p>`);
            }
          }
          break;
        }
      }

      const docData = docs.get(node.id);
      if (docData) {
        const docToRender =
          role === 'continuation' && template.chapters.stripContinuationHeadings !== false
            ? stripHeadingsFromTipTap(docData.doc)
            : docData.doc;
        const html = tipTapToHtml(docToRender, ctx);
        if (html.trim()) {
          parts.push(html);
          hasEmittedContent = true;
        }
      }

      if (node.children && node.children.length > 0) {
        walk(node.children, depth + 1);
      }
    }
  };

  walk(project.binder, 0);

  const htmlDoc = `<!DOCTYPE html>
<html lang="${escapeHtml(template.typography.language || 'en')}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(project.title)}</title>
</head>
<body>
${parts.join('\n\n')}
</body>
</html>`;

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-epub-'));
  try {
    const htmlPath = path.join(workDir, 'book.html');
    const cssPath = path.join(workDir, 'style.css');
    const outPath = path.join(workDir, 'book.epub');

    await fs.writeFile(htmlPath, htmlDoc, 'utf-8');
    await fs.writeFile(cssPath, buildEpubCss(template), 'utf-8');

    const pandoc = await resolveBinary('pandoc');
    const args = [
      '-f',
      'html',
      '-t',
      'epub3',
      `--split-level=${template.epub.chapterSplitLevel === 2 ? 2 : 1}`,
      `--css=${cssPath}`,
      '--metadata',
      `title=${project.title}`,
      '--metadata',
      `author=${project.author || 'Anonymous'}`,
      '--metadata',
      `lang=${template.typography.language || 'en'}`,
      ...(options.date ? ['--metadata', `date=${options.date}`] : []),
      ...(options.includeToc ? ['--toc', `--toc-depth=${template.chapters.tocDepth ?? 2}`] : []),
      '-o',
      outPath,
      htmlPath,
    ];

    await execFileAsync(pandoc, args, { maxBuffer: 20 * 1024 * 1024 });
    const epubBuffer = await fs.readFile(outPath);
    return { epubBuffer };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}
