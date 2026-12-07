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
import { LatexEngine } from '../types.js';

const execFileAsync = promisify(execFile);

const KNOWN_BIN_DIRS = ['/Library/TeX/texbin', '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];

export async function resolveBinary(name: string): Promise<string> {
  for (const dir of KNOWN_BIN_DIRS) {
    const candidate = path.join(dir, name);
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // continue
    }
  }
  return name;
}

export interface CompilePdfResult {
  pdfBuffer: Buffer;
  log: string;
}

export async function compileLatexToPdf(
  texContent: string,
  engine: LatexEngine,
  templateDir?: string,
  options?: { passes?: 1 | 2; extraAssets?: Array<{ fileName: string; sourcePath: string }> }
): Promise<CompilePdfResult> {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-tex-'));
  try {
    if (templateDir) {
      const entries = await fs.readdir(templateDir, { withFileTypes: true });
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

    for (const asset of options?.extraAssets ?? []) {
      const safeName = path.basename(asset.fileName);
      if (!safeName) continue;
      await fs.copyFile(asset.sourcePath, path.join(workDir, safeName)).catch(() => {});
    }

    const texFile = path.join(workDir, 'main.tex');
    await fs.writeFile(texFile, texContent, 'utf-8');

    const bin = await resolveBinary(engine);
    let combinedLog = '';
    const totalPasses = options?.passes === 1 ? 1 : 2;

    // Two passes so TOC & cross-references resolve cleanly (or 1 pass for fast previews)
    for (let pass = 1; pass <= totalPasses; pass++) {
      try {
        const { stdout, stderr } = await execFileAsync(
          bin,
          ['-interaction=nonstopmode', '-halt-on-error', 'main.tex'],
          { cwd: workDir, timeout: 60000, maxBuffer: 10 * 1024 * 1024 }
        );
        combinedLog += `--- Pass ${pass} ---\n${stdout}\n${stderr}\n`;
      } catch (err: unknown) {
        const e = err as { stdout?: string; stderr?: string; message?: string };
        const logText = `${combinedLog}\n${e.stdout ?? ''}\n${e.stderr ?? ''}`;
        const errLines = logText
          .split('\n')
          .filter((l) => l.startsWith('!') || l.includes('Error') || l.includes('Fatal'))
          .slice(0, 12)
          .join('\n');
        throw new Error(
          `PDF typesetting failed (${engine} pass ${pass}):\n${errLines || e.message || 'Unknown LaTeX error'}`
        );
      }

      if (pass === 1 && totalPasses > 1) {
        const idxPath = path.join(workDir, 'main.idx');
        try {
          await fs.access(idxPath);
          const makeindex = await resolveBinary('makeindex');
          const { stdout, stderr } = await execFileAsync(makeindex, ['main.idx'], {
            cwd: workDir,
            timeout: 20000,
            maxBuffer: 2 * 1024 * 1024,
          });
          combinedLog += `--- makeindex ---\n${stdout}\n${stderr}\n`;
        } catch {
          // No index file or makeindex unavailable; proceed cleanly
        }
      }
    }

    const pdfPath = path.join(workDir, 'main.pdf');
    const pdfBuffer = await fs.readFile(pdfPath);
    return { pdfBuffer, log: combinedLog };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}
