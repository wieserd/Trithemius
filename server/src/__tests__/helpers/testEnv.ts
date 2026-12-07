/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export async function setupTestEnv() {
  const testRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'trithemius-test-'));
  process.env.TRITHEMIUS_ROOT = testRoot;
  process.env.TRITHEMIUS_PROJECTS_DIR = path.join(testRoot, 'projects');
  process.env.TRITHEMIUS_TEMPLATES_DIR = path.join(testRoot, 'templates');

  return {
    testRoot,
    cleanup: async () => {
      await fs.rm(testRoot, { recursive: true, force: true });
    },
  };
}
