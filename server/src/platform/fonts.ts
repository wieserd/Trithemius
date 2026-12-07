/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { execFile } from 'child_process';
import fs from 'fs/promises';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const RECOMMENDED_SERIF = [
  'Baskerville',
  'Georgia',
  'Palatino',
  'Hoefler Text',
  'Athelas',
  'Iowan Old Style',
  'Charter',
  'Times New Roman',
  'Cochin',
  'Didot',
];

const RECOMMENDED_SANS = [
  'Helvetica Neue',
  'Avenir Next',
  'Gill Sans',
  'Optima',
  'Futura',
  'Arial',
];

const RECOMMENDED_MONO = ['Menlo', 'Courier New', 'American Typewriter'];

let cachedSystemFonts: {
  recommended: { serif: string[]; sans: string[]; mono: string[] };
  system: string[];
} | null = null;

export async function getSystemFonts() {
  if (cachedSystemFonts) return cachedSystemFonts;
  const installed = new Set<string>();
  try {
    const fcListBin = await fs
      .access('/opt/homebrew/bin/fc-list')
      .then(() => '/opt/homebrew/bin/fc-list')
      .catch(() => 'fc-list');
    const { stdout } = await execFileAsync(fcListBin, [':', 'family'], {
      timeout: 5000,
      maxBuffer: 4 * 1024 * 1024,
    });
    for (const line of stdout.split(/\r?\n/)) {
      for (const fam of line.split(',')) {
        const clean = fam.trim();
        if (clean && !clean.startsWith('.') && /^[A-Za-z0-9]/.test(clean)) {
          installed.add(clean);
        }
      }
    }
  } catch {
    // Fallback to curated list below if fc-list unavailable
  }

  const pickInstalled = (list: string[]) => {
    if (installed.size === 0) return list;
    const matched = list.filter((f) => installed.has(f));
    return matched.length > 0 ? matched : list;
  };

  const serif = pickInstalled(RECOMMENDED_SERIF);
  const sans = pickInstalled(RECOMMENDED_SANS);
  const mono = pickInstalled(RECOMMENDED_MONO);
  const recSet = new Set([...serif, ...sans, ...mono]);
  const system = Array.from(installed)
    .filter((f) => !recSet.has(f))
    .sort((a, b) => a.localeCompare(b));

  cachedSystemFonts = { recommended: { serif, sans, mono }, system };
  return cachedSystemFonts;
}
