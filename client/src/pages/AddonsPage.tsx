/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ChevronRight, Play, Puzzle, RefreshCw, FolderOpen } from 'lucide-react';
import { api } from '../api';
import { AddonLoadError, AddonManifest } from '../types';
import { useProjectSync } from '../hooks/useProjectSync';
import { ProjectTopBar } from '../components/ProjectTopBar';

export function AddonsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { project, loading, error } = useProjectSync(projectId);
  const [addons, setAddons] = useState<AddonManifest[]>([]);
  const [errors, setErrors] = useState<AddonLoadError[]>([]);
  const [addonsDir, setAddonsDir] = useState('');
  const [reloading, setReloading] = useState(false);
  const [results, setResults] = useState<Record<string, Record<string, unknown>>>({});

  useEffect(() => {
    if (!projectId) return;
    api.listAddons(projectId).then((res) => {
      setAddons(res.addons);
      setErrors(res.errors ?? []);
      setAddonsDir(res.addonsDir ?? '');
    });
  }, [projectId]);

  const handleReload = async () => {
    setReloading(true);
    try {
      const res = await api.reloadAddons();
      setAddons(res.addons);
      setErrors(res.errors ?? []);
      setAddonsDir(res.addonsDir ?? '');
    } finally {
      setReloading(false);
    }
  };

  if (loading) return <div style={{ padding: 40, color: 'var(--ink-muted)' }}>Loading addons…</div>;
  if (error || !project) return <div style={{ padding: 40, color: 'var(--danger)' }}>{error || 'Project not found'}</div>;

  return (
    <div className="app-shell">
      <ProjectTopBar
        projectId={project.id}
        active="addons"
        breadcrumb={
          <>
            <span>{project.title}</span>
            <ChevronRight size={13} />
            <strong>Addons & Extensions</strong>
          </>
        }
      />

      <main style={{ padding: 20, maxWidth: 960, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Open Drop-In Addon Architecture</h3>
            <div style={{ display: 'flex', gap: 8 }}>
              {window.trithemiusNative?.revealFolder && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => window.trithemiusNative?.revealFolder?.('addons')}
                >
                  <FolderOpen size={13} /> Open Addons Folder
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={handleReload} disabled={reloading}>
                <RefreshCw size={13} /> {reloading ? 'Reloading…' : 'Reload Addons'}
              </button>
            </div>
          </div>

          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-muted)', lineHeight: 1.6 }}>
            Both the browser UI and the macOS app load drop-in addons from{' '}
            <code>{addonsDir || 'addons/'}</code>. Create a subfolder with <code>addon.json</code> (
            <code>{'{ id, name, version, description, entry }'}</code>) and an ESM module (<code>index.mjs</code>) exporting{' '}
            <code>{'{ run(ctx), onProjectOpen?, onDocumentSave?, onBeforeExport? }'}</code>, then click{' '}
            <strong>Reload Addons</strong> — no rebuild needed.
          </p>
        </div>

        {errors.length > 0 && (
          <div className="card" style={{ borderColor: '#ebc9c9', background: 'var(--danger-soft)', color: 'var(--danger)' }}>
            <strong>Addon Load Warnings</strong>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13 }}>
              {errors.map((e, i) => (
                <li key={i}>
                  <code>{e.folder}</code>: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {addons.map((a) => (
          <div key={a.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 16, flexWrap: 'wrap' }}>
                  <Puzzle size={16} /> {a.name}
                  <span className="badge">v{a.version}</span>
                  <span
                    className="badge"
                    style={
                      a.source === 'external'
                        ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
                        : undefined
                    }
                  >
                    {a.source === 'external' ? 'External (Drop-in)' : 'Built-in'}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 4 }}>{a.description}</div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  const res = await api.runAddon(project.id, a.id);
                  setResults((prev) => ({ ...prev, [a.id]: res.result }));
                }}
              >
                <Play size={13} /> Run Addon
              </button>
            </div>

            {results[a.id] && (
              <pre
                style={{
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: 12,
                  fontSize: 12.5,
                  overflowX: 'auto',
                  margin: 0,
                }}
              >
                {JSON.stringify(results[a.id], null, 2)}
              </pre>
            )}
          </div>
        ))}
      </main>
    </div>
  );
}
