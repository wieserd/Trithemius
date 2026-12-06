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
