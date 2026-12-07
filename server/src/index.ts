/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import path from 'path';
import { fileURLToPath } from 'url';
import { loadExternalAddons } from './addons/registry.js';
import { createApp } from './app.js';
import { ensureStarterTemplates } from './latex/templates.js';
import { getAppRoot } from './storage/projectStore.js';

export { createApp } from './app.js';

const isDirectMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectMain) {
  if (process.env.TRITHEMIUS_EXIT_ON_STDIN_CLOSE === '1') {
    process.stdin.resume();
    process.stdin.on('end', () => process.exit(0));
  }
  const port = Number(process.env.PORT || 4174);
  Promise.all([ensureStarterTemplates(), loadExternalAddons()])
    .then(() => {
      const app = createApp();
      app.listen(port, () => {
        console.log(`Trithemius server running at http://localhost:${port} (root: ${getAppRoot()})`);
      });
    })
    .catch((err) => {
      console.error('Failed to start Trithemius server:', err);
      process.exit(1);
    });
}
