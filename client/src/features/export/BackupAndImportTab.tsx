/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BookCopy, ChevronDown, Download, Trash2, Upload } from 'lucide-react';
import { api } from '../../api';
import { ImportReport, PublishingTemplate, TemplateDetail } from '../../types';

interface BackupAndImportTabProps {
  projectId: string;
  selectedTplId: string;
  tplDraft: PublishingTemplate | null;
  setTplDraft: (v: PublishingTemplate) => void;
  tplDetail: TemplateDetail | null;
  showAdvanced: boolean;
  setShowAdvanced: React.Dispatch<React.SetStateAction<boolean>>;
  scrivOutDir: string;
  setScrivOutDir: (v: string) => void;
  importPathsText: string;
  setImportPathsText: (v: string) => void;
  setImportFilesList: (v: File[]) => void;
  importReport: ImportReport | null;
  setImportReport: (v: ImportReport | null) => void;
  onImportTemplateJson: (file: File | undefined) => Promise<void>;
  onImportTemplateZip: (file: File | undefined) => Promise<void>;
  onImportIntoCurrent: (e: React.FormEvent) => Promise<void>;
  onMessage: (msg: string) => void;
}

export function BackupAndImportTab({
  projectId,
  selectedTplId,
  tplDraft,
  setTplDraft,
  tplDetail,
  showAdvanced,
  setShowAdvanced,
  scrivOutDir,
  setScrivOutDir,
  importPathsText,
  setImportPathsText,
  setImportFilesList,
  importReport,
  setImportReport,
  onImportTemplateJson,
  onImportTemplateZip,
  onImportIntoCurrent,
  onMessage,
}: BackupAndImportTabProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {tplDraft && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Template JSON / ZIP Portability &amp; Advanced Preamble</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a
              className="btn btn-sm"
              href={`/api/templates/${encodeURIComponent(selectedTplId)}/export-json?projectId=${encodeURIComponent(projectId)}`}
            >
              <Download size={13} /> Export JSON
            </a>
            <a
              className="btn btn-sm"
              href={`/api/templates/${encodeURIComponent(selectedTplId)}/export?projectId=${encodeURIComponent(projectId)}`}
            >
              <Download size={13} /> Export Full ZIP
            </a>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={13} /> Import JSON
              <input
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => void onImportTemplateJson(e.target.files?.[0])}
              />
            </label>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={13} /> Import ZIP
              <input
                type="file"
                accept=".zip"
                style={{ display: 'none' }}
                onChange={(e) => void onImportTemplateZip(e.target.files?.[0])}
              />
            </label>
          </div>

          <div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <ChevronDown size={13} /> {showAdvanced ? 'Hide Advanced LaTeX / EPUB' : 'Show Advanced LaTeX / EPUB'}
            </button>

            {showAdvanced && (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="entity-popover-label">LaTeX Engine</label>
                    <select
                      className="select"
                      value={tplDraft.advanced.engine}
                      onChange={(e) =>
                        setTplDraft({
                          ...tplDraft,
                          advanced: {
                            ...tplDraft.advanced,
                            engine: e.target.value as 'xelatex' | 'lualatex' | 'pdflatex',
                          },
                        })
                      }
                    >
                      <option value="xelatex">xelatex</option>
                      <option value="lualatex">lualatex</option>
                      <option value="pdflatex">pdflatex</option>
                    </select>
                  </div>
                  <div>
                    <label className="entity-popover-label">EPUB Chapter Split Level</label>
                    <select
                      className="select"
                      value={tplDraft.epub.chapterSplitLevel}
                      onChange={(e) =>
                        setTplDraft({
                          ...tplDraft,
                          epub: { ...tplDraft.epub, chapterSplitLevel: Number(e.target.value) as 1 | 2 },
                        })
                      }
                    >
                      <option value={1}>Split at Level 1 (Chapters)</option>
                      <option value={2}>Split at Level 2 (Sections)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="entity-popover-label">Custom LaTeX Preamble</label>
                  <textarea
                    className="textarea code-editor-area"
                    rows={4}
                    value={tplDraft.advanced.customLatexPreamble}
                    onChange={(e) =>
                      setTplDraft({
                        ...tplDraft,
                        advanced: { ...tplDraft.advanced, customLatexPreamble: e.target.value },
                      })
                    }
                  />
                </div>
                <div>
                  <label className="entity-popover-label">Custom EPUB-only CSS</label>
                  <textarea
                    className="textarea code-editor-area"
                    rows={4}
                    value={tplDraft.epub.customCss}
                    onChange={(e) =>
                      setTplDraft({
                        ...tplDraft,
                        epub: { ...tplDraft.epub, customCss: e.target.value },
                      })
                    }
                  />
                </div>
                {tplDetail && (
                  <div>
                    <label className="entity-popover-label">Generated LaTeX Preamble Preview</label>
                    <textarea
                      className="textarea code-editor-area"
                      rows={8}
                      readOnly
                      value={tplDetail.mainTex}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <BookCopy size={16} /> Write .scriv Package Folder to Disk
        </h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <input
            className="input"
            style={{ width: 380 }}
            placeholder="Target folder on disk"
            value={scrivOutDir}
            onChange={(e) => setScrivOutDir(e.target.value)}
          />
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (!scrivOutDir.trim()) return;
              const r = await api.exportScrivToDir(projectId, scrivOutDir.trim());
              onMessage(`Saved .scriv package (${r.fileCount} RTF files) to ${r.scrivDir}`);
            }}
          >
            Write .scriv Folder
          </button>
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Upload size={16} /> Import Documents Into Project (.scriv, .txt, .md, .tex, .docx, .odt, .epub)
        </h3>
        <form onSubmit={onImportIntoCurrent} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <textarea
            className="textarea"
            rows={3}
            placeholder="Paste local file or folder paths (one per line)…"
            value={importPathsText}
            onChange={(e) => setImportPathsText(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <input type="file" multiple onChange={(e) => setImportFilesList(Array.from(e.target.files ?? []))} />
            <button type="submit" className="btn btn-accent btn-sm">
              Import Into Project
            </button>
          </div>
        </form>

        {importReport && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 13 }}>
            <span style={{ color: 'var(--ok)', fontWeight: 600 }}>
              Imported {importReport.importedDocs} doc(s), {importReport.wordCount} words.
            </span>
            {importReport.importToken && importReport.sourcePaths.length > 0 && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={async () => {
                  if (
                    !confirm(
                      `Are you sure you want to move ${importReport.sourcePaths.length} original file(s) on disk to Trash?`
                    )
                  ) {
                    return;
                  }
                  const res = await api.trashImportedOriginals(importReport.importToken!, importReport.sourcePaths);
                  onMessage(`Moved ${res.trashed.length} original file(s) safely to Trash.`);
                  setImportReport({ ...importReport, sourcePaths: [], importToken: undefined });
                }}
              >
                <Trash2 size={13} /> Move Originals to Trash
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
