/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { blocksApi } from './api/blocks';
import { commentsApi } from './api/comments';
import { entitiesApi } from './api/entities';
import { footnotesApi } from './api/footnotes';
import { projectsApi } from './api/projects';
import { publishApi } from './api/publish';
import { snapshotsApi } from './api/snapshots';
import { templatesApi } from './api/templates';

export type { SystemFontsResponse } from './api/http';
export { openDedicatedWindow, triggerBlobDownload } from './api/http';
export { compileWithProjectSettings, tipTapToPreviewText } from './api/publish';

export const api = {
  ...projectsApi,
  ...entitiesApi,
  ...blocksApi,
  ...footnotesApi,
  ...commentsApi,
  ...snapshotsApi,
  ...templatesApi,
  ...publishApi,
};
