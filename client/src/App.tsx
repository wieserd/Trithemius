import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ProjectsPage } from './pages/ProjectsPage';
import { WritePage } from './pages/WritePage';
import { StructurePage } from './pages/StructurePage';
import { EntitiesPage } from './pages/EntitiesPage';
import { BlocksPage } from './pages/BlocksPage';
import { ExportPage } from './pages/ExportPage';
import { AddonsPage } from './pages/AddonsPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<ProjectsPage />} />
        <Route path="/project/:projectId/write" element={<WritePage />} />
        <Route path="/project/:projectId/write/:docId" element={<WritePage />} />
        <Route path="/project/:projectId/structure" element={<StructurePage />} />
        <Route path="/project/:projectId/entities" element={<EntitiesPage />} />
        <Route path="/project/:projectId/blocks" element={<BlocksPage />} />
        <Route path="/project/:projectId/export" element={<ExportPage />} />
        <Route path="/project/:projectId/addons" element={<AddonsPage />} />
      </Routes>
    </BrowserRouter>
  );
}
