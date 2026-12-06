import { blocksApi } from './api/blocks';
import { entitiesApi } from './api/entities';
import { projectsApi } from './api/projects';
import { publishApi } from './api/publish';
import { templatesApi } from './api/templates';

export type { SystemFontsResponse } from './api/http';
export { openDedicatedWindow, triggerBlobDownload } from './api/http';
export { compileWithProjectSettings, tipTapToPreviewText } from './api/publish';

export const api = {
  ...projectsApi,
  ...entitiesApi,
  ...blocksApi,
  ...templatesApi,
  ...publishApi,
};
