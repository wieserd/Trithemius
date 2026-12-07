/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { TemplateDetail } from '../types.js';
import { getAppRoot } from '../storage/projectStore.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function toPoints(val: number, unit: 'mm' | 'in'): number {
  return unit === 'in' ? val * 72 : (val * 72) / 25.4;
}

async function resolveNativeHtmlToPdfBinary(): Promise<string> {
  const candidates = [
    path.join(getAppRoot(), 'server', 'bin', 'trithemius-html2pdf'),
    path.resolve(__dirname, '..', '..', 'bin', 'trithemius-html2pdf'),
    path.resolve(__dirname, '..', 'bin', 'trithemius-html2pdf'),
  ];
  for (const c of candidates) {
    try {
      await fs.access(c);
      return c;
    } catch {
      // continue
    }
  }
  throw new Error(
    'Native WebKit PDF helper (server/bin/trithemius-html2pdf) not found. Run macOS bundle build first.'
  );
}

export async function compileHtmlToPdfNative(
  htmlContent: string,
  template?: TemplateDetail,
  templateDir?: string,
  extraAssets?: Array<{ fileName: string; sourcePath: string }>
): Promise<{ pdfBuffer: Buffer; html: string }> {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-webkit-pdf-'));
  try {
    if (templateDir) {
      const entries = await fs.readdir(templateDir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (entry.name === 'template.json' || entry.name === 'main.tex') continue;
        const src = path.join(templateDir, entry.name);
        const dest = path.join(workDir, entry.name);
        if (entry.isDirectory()) {
          await fs.cp(src, dest, { recursive: true });
        } else if (entry.isFile()) {
          await fs.copyFile(src, dest);
        }
      }
    }

    for (const asset of extraAssets ?? []) {
      const safeName = path.basename(asset.fileName);
      if (!safeName) continue;
      await fs.copyFile(asset.sourcePath, path.join(workDir, safeName)).catch(() => {});
    }

    // Use NSPrintInfo margins cleanly without double @page margins in WKWebView printOperation
    const printNormalizedHtml = htmlContent.includes('</head>')
      ? htmlContent.replace('</head>', '<style>@page { margin: 0 !important; }</style>\n</head>')
      : `<style>@page { margin: 0 !important; }</style>\n${htmlContent}`;

    const htmlPath = path.join(workDir, 'book.html');
    const outPdfPath = path.join(workDir, 'book.pdf');
    await fs.writeFile(htmlPath, printNormalizedHtml, 'utf-8');

    const unit: 'mm' | 'in' = template?.page.unit === 'in' ? 'in' : 'mm';
    const bleed = Math.max(0, template?.page.bleed ?? 0);
    const widthPt = toPoints((template?.page.width ?? 152.4) + bleed * 2, unit);
    const heightPt = toPoints((template?.page.height ?? 228.6) + bleed * 2, unit);
    const topPt = toPoints((template?.page.margins.top ?? 18) + bleed, unit);
    const bottomPt = toPoints((template?.page.margins.bottom ?? 20) + bleed, unit);
    const leftPt = toPoints((template?.page.margins.inner ?? 19) + bleed, unit);
    const rightPt = toPoints((template?.page.margins.outer ?? 15) + bleed, unit);

    const bin = await resolveNativeHtmlToPdfBinary();
    await execFileAsync(
      bin,
      [
        htmlPath,
        outPdfPath,
        widthPt.toFixed(2),
        heightPt.toFixed(2),
        topPt.toFixed(2),
        bottomPt.toFixed(2),
        leftPt.toFixed(2),
        rightPt.toFixed(2),
      ],
      { timeout: 35000, maxBuffer: 5 * 1024 * 1024 }
    );

    const pdfBuffer = await fs.readFile(outPdfPath);
    return { pdfBuffer, html: htmlContent };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}
