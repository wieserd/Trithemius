/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppSettingsProvider } from './i18n';
import { ProjectsPage } from './pages/ProjectsPage';
import { WritePage } from './pages/WritePage';
import { StructurePage } from './pages/StructurePage';
import { EntitiesPage } from './pages/EntitiesPage';
import { BlocksPage } from './pages/BlocksPage';
import { FootnotesPage } from './pages/FootnotesPage';
import { ExportPage } from './pages/ExportPage';
import { DesignStudioPage } from './pages/DesignStudioPage';
import { AddonsPage } from './pages/AddonsPage';
import { AppSettingsPage } from './pages/AppSettingsPage';

export function App() {
  return (
    <AppSettingsProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<ProjectsPage />} />
          <Route path="/settings" element={<AppSettingsPage />} />
          <Route path="/project/:projectId/write" element={<WritePage />} />
          <Route path="/project/:projectId/write/:docId" element={<WritePage />} />
          <Route path="/project/:projectId/structure" element={<StructurePage />} />
          <Route path="/project/:projectId/entities" element={<EntitiesPage />} />
          <Route path="/project/:projectId/blocks" element={<BlocksPage />} />
          <Route path="/project/:projectId/footnotes" element={<FootnotesPage />} />
          <Route path="/project/:projectId/design" element={<DesignStudioPage />} />
          <Route path="/project/:projectId/export" element={<ExportPage />} />
          <Route path="/project/:projectId/addons" element={<AddonsPage />} />
        </Routes>
      </BrowserRouter>
    </AppSettingsProvider>
  );
}
