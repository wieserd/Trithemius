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
  options?: { passes?: 1 | 2 }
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
    }

    const pdfPath = path.join(workDir, 'main.pdf');
    const pdfBuffer = await fs.readFile(pdfPath);
    return { pdfBuffer, log: combinedLog };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true });
  }
}
