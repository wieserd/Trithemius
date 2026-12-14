/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import React, { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppSettingsProvider, useI18n } from './i18n';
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

function WebStartupSplash() {
  const isNative = Boolean(window.trithemiusNative?.isNativeMacApp);
  const { loaded } = useI18n();
  const [visible, setVisible] = useState(!isNative);
  const [fading, setFading] = useState(false);
  const [progress, setProgress] = useState(20);
  const [status, setStatus] = useState('Starting studio…');
  const mountedAtRef = useRef(Date.now());

  useEffect(() => {
    if (isNative) return;
    const t1 = window.setTimeout(() => {
      setProgress((p) => (p < 55 ? 55 : p));
      setStatus('Loading settings…');
    }, 220);
    const t2 = window.setTimeout(() => {
      setProgress((p) => (p < 82 ? 82 : p));
      setStatus('Preparing workspace…');
    }, 520);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isNative]);

  useEffect(() => {
    if (isNative || !loaded) return;
    setProgress(100);
    setStatus('Ready');
    const elapsed = Date.now() - mountedAtRef.current;
    const wait = Math.max(0, 1000 - elapsed);
    const fadeTimer = window.setTimeout(() => setFading(true), wait);
    const removeTimer = window.setTimeout(() => setVisible(false), wait + 280);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(removeTimer);
    };
  }, [isNative, loaded]);

  if (!visible) return null;

  return (
    <div className={`web-startup-splash ${fading ? 'is-fading' : ''}`} role="status" aria-live="polite">
      <div className="web-startup-card">
        <img src="/favicon.png" alt="Trithemius" className="web-startup-icon" />
        <div className="web-startup-title">Trithemius</div>
        <div className="web-startup-sub">Calm Writing Studio</div>
        <div className="web-startup-track">
          <div className="web-startup-fill" style={{ width: `${progress}%` }} />
        </div>
        <div className="web-startup-status">{status}</div>
      </div>
    </div>
  );
}

export function App() {
  return (
    <AppSettingsProvider>
      <WebStartupSplash />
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
