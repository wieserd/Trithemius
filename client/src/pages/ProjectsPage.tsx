/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Plus, Upload, Trash2, FolderInput, CheckCircle2, Settings } from 'lucide-react';
import { api, openDedicatedWindow } from '../api';
import { ImportReport, ProjectSummary } from '../types';
import { ImportToast } from '../components/ImportToast';
import { NativeDragDetail, hasExternalFiles } from '../utils/binderTree';
import { useI18n } from '../i18n';

export function ProjectsPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newAuthor, setNewAuthor] = useState('');

  const [showImport, setShowImport] = useState(false);
  const [importPathText, setImportPathText] = useState('');
  const [importProjectTitle, setImportProjectTitle] = useState('');
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [dropToastReport, setDropToastReport] = useState<ImportReport | null>(null);
  const [dropProjectId, setDropProjectId] = useState<string | null>(null);
  const [trashResult, setTrashResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listProjects();
      setProjects(res.projects);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDropIntoProject = useCallback(
    async (targetProjectId: string | undefined, opts: { files?: File[]; paths?: string[] }) => {
      setError(null);
      try {
        let res;
        if (opts.paths && opts.paths.length > 0) {
          res = await api.importPaths({ paths: opts.paths, targetProjectId });
        } else if (opts.files && opts.files.length > 0) {
          res = await api.importFiles(opts.files, { targetProjectId });
        } else {
          return;
        }
        setDropToastReport(res.report);
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [load]
  );

  // Native macOS WKWebView drops onto Project cards
  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeDragDetail>).detail;
      if (!detail) return;
      if (detail.phase === 'leave') {
        setDropProjectId(null);
        return;
      }
      const x = detail.x ?? 0;
      const y = detail.y ?? 0;
      const cardEl = document
        .elementsFromPoint(x, y)
        .find((el) => el instanceof HTMLElement && el.dataset.dropProjectId) as HTMLElement | undefined;

      if (detail.phase === 'over') {
        setDropProjectId(cardEl?.dataset.dropProjectId ?? null);
      } else if (detail.phase === 'drop') {
        setDropProjectId(null);
        const paths = detail.paths ?? [];
        if (paths.length > 0) {
          handleDropIntoProject(cardEl?.dataset.dropProjectId, { paths });
        }
      }
    };

    window.addEventListener('trithemius-native-drag', handler);
    return () => window.removeEventListener('trithemius-native-drag', handler);
  }, [handleDropIntoProject]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const { project } = await api.createProject({ title: newTitle, author: newAuthor });
    navigate(`/project/${project.id}/write`);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setReport(null);
    setTrashResult(null);
    setImporting(true);
    try {
      if (uploadFiles.length > 0) {
        const res = await api.importFiles(uploadFiles, { projectTitle: importProjectTitle || undefined });
        setReport(res.report);
      } else if (importPathText.trim()) {
        const paths = importPathText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        const res = await api.importPaths({ paths, projectTitle: importProjectTitle || undefined });
        setReport(res.report);
      } else {
        setError('Please select files or enter a local file / .scriv path.');
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  const handleTrashOriginals = async () => {
    if (!report?.importToken || report.sourcePaths.length === 0) return;
    if (!confirm(`Are you sure you want to move ${report.sourcePaths.length} original item(s) to Trash?`)) {
      return;
    }
    const res = await api.trashImportedOriginals(report.importToken, report.sourcePaths);
    setTrashResult(`Moved ${res.trashed.length} original item(s) safely to Trash.`);
    setReport({ ...report, sourcePaths: [], importToken: undefined });
  };

  const handleDeleteProject = async (id: string, title: string) => {
    if (!confirm(`Are you sure you want to delete project "${title}" from Trithemius?`)) return;
    await api.deleteProject(id);
    await load();
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <BookOpen size={18} />
          <strong style={{ fontSize: 15 }}>Trithemius</strong>
          <span className="badge">Calm Writing Studio</span>
        </div>
        <div className="topbar-right">
          <button
            type="button"
            className="btn"
            onClick={() => openDedicatedWindow('/settings', 'trithemius-app-settings', 680, 600)}
          >
            <Settings size={14} /> {t('projects.appSettings')}
          </button>
          <button type="button" className="btn" onClick={() => setShowImport((v) => !v)}>
            <Upload size={14} /> {t('projects.importFiles')} (.scriv / Word / .tex / .md / .txt)
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setShowNew((v) => !v)}>
            <Plus size={14} /> {t('projects.newProject')}
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 960, width: '100%', margin: '32px auto', padding: '0 20px', display: 'flex', flexDirection: 'column', gap: 22 }}>
        {showNew && (
          <form className="card" onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Create New Project</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <input
                autoFocus
                className="input"
                placeholder="Project title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <input
                className="input"
                placeholder="Author (optional)"
                value={newAuthor}
                onChange={(e) => setNewAuthor(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowNew(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Create & Open Writer
              </button>
            </div>
          </form>
        )}

        {showImport && (
          <form className="card" onSubmit={handleImport} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <FolderInput size={17} /> Universal Importer
              </h3>
              <span className="badge">Supports .scriv, .docx, .tex, .rtf, .md, .txt</span>
            </div>

            <input
              className="input"
              placeholder="New project title (optional — defaults to filename)"
              value={importProjectTitle}
              onChange={(e) => setImportProjectTitle(e.target.value)}
            />

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                  Option A — Local path(s), e.g. a <code>.scriv</code> bundle or multiple files (one per line):
                </label>
                {window.trithemiusNative?.isNativeMacApp && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      const picked = await window.trithemiusNative?.pickPaths({ allowDirectories: true, multiple: true });
                      if (picked && picked.length > 0) {
                        setImportPathText((prev) => [prev.trim(), ...picked].filter(Boolean).join('\n'));
                      }
                    }}
                  >
                    Browse Mac (.scriv / Files)…
                  </button>
                )}
              </div>
              <textarea
                className="textarea"
                rows={3}
                placeholder="/path/to/MyBook.scriv"
                value={importPathText}
                onChange={(e) => setImportPathText(e.target.value)}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-muted)', marginBottom: 6 }}>
                Option B — Upload files (.docx, .tex, .rtf, .md, .txt, or zipped .scriv.zip):
              </label>
              <input
                type="file"
                multiple
                onChange={(e) => setUploadFiles(Array.from(e.target.files ?? []))}
              />
            </div>

            {error && <div style={{ color: 'var(--danger)', fontSize: 13 }}>{error}</div>}

            {report && (
              <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: 'var(--ok)' }}>
                  <CheckCircle2 size={16} />
                  Imported {report.importedDocs} document(s) and {report.importedFolders} folder(s) ({report.wordCount.toLocaleString()} words)
                </div>
                {report.warnings.length > 0 && (
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    Warnings: {report.warnings.join('; ')}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate(`/project/${report.projectId}/write`)}
                  >
                    Open Imported Project
                  </button>
                  {report.importToken && report.sourcePaths.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={handleTrashOriginals}
                    >
                      <Trash2 size={13} /> Move Originals to Trash ({report.sourcePaths.length})
                    </button>
                  )}
                </div>
              </div>
            )}

            {trashResult && <div style={{ color: 'var(--ok)', fontSize: 13 }}>{trashResult}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setShowImport(false)}>
                Close
              </button>
              <button type="submit" className="btn btn-accent" disabled={importing}>
                {importing ? 'Importing…' : 'Run Import'}
              </button>
            </div>
          </form>
        )}

        <div>
          <h2 style={{ fontSize: 18, margin: '0 0 14px', fontWeight: 600 }}>{t('projects.yourProjects')}</h2>
          {loading ? (
            <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>Loading projects…</div>
          ) : projects.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--ink-muted)' }}>
              <p style={{ marginTop: 0 }}>{t('projects.empty')}</p>
              <button type="button" className="btn btn-primary" onClick={() => setShowNew(true)}>
                <Plus size={14} /> {t('projects.newProject')}
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
              {projects.map((p) => (
                <div
                  key={p.id}
                  data-drop-project-id={p.id}
                  className={`card project-card ${dropProjectId === p.id ? 'is-drop-target' : ''}`}
                  onDragOver={(e) => {
                    if (!hasExternalFiles(e.dataTransfer)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    setDropProjectId(p.id);
                  }}
                  onDragLeave={() => {
                    if (dropProjectId === p.id) setDropProjectId(null);
                  }}
                  onDrop={(e) => {
                    if (!hasExternalFiles(e.dataTransfer)) return;
                    e.preventDefault();
                    setDropProjectId(null);
                    const files = Array.from(e.dataTransfer.files);
                    if (files.length > 0) handleDropIntoProject(p.id, { files });
                  }}
                  style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}
                >
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>{p.title}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                      {p.docCount} sections · {p.wordCount.toLocaleString()} words
                      {p.author ? ` · ${p.author}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => navigate(`/project/${p.id}/write`)}
                    >
                      Open Writer
                    </button>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => navigate(`/project/${p.id}/structure`)}
                      >
                        Structure
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        title="Delete project"
                        onClick={() => handleDeleteProject(p.id, p.title)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {dropToastReport && (
        <ImportToast
          report={dropToastReport}
          onUpdated={load}
          onOpenProject={(projId) => navigate(`/project/${projId}/write`)}
          onDismiss={() => setDropToastReport(null)}
        />
      )}
    </div>
  );
}
