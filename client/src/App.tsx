/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import React from 'react';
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

interface AppErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          className="card"
          style={{ maxWidth: 560, margin: '64px auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <h2 style={{ margin: 0, fontSize: 18 }}>Something went wrong</h2>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)' }}>
            {this.state.error.message || 'An unexpected rendering error occurred.'}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
            <a className="btn" href="/">
              Back to Projects
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <AppSettingsProvider>
      <BrowserRouter>
        <AppErrorBoundary>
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
        </AppErrorBoundary>
      </BrowserRouter>
    </AppSettingsProvider>
  );
}
