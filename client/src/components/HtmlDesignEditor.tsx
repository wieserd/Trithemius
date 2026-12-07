/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useState } from 'react';
import { Code2, Download, ExternalLink, Sparkles, Upload } from 'lucide-react';
import { PublishingTemplate, RenderMode } from '../types';

interface HtmlDesignEditorProps {
  projectId: string;
  template: PublishingTemplate;
  assets: string[];
  onChange: (next: PublishingTemplate) => void;
  onUploadDesign: (file: File, target: 'update' | 'new') => Promise<void>;
  onPreviewHtml: () => Promise<void>;
}

export function HtmlDesignEditor({
  template,
  assets,
  onChange,
  onUploadDesign,
  onPreviewHtml,
}: HtmlDesignEditorProps) {
  const [codeTab, setCodeTab] = useState<'css' | 'html'>('css');
  const [uploadTarget, setUploadTarget] = useState<'update' | 'new'>('new');
  const [dragOver, setDragOver] = useState(false);

  const renderMode: RenderMode = template.renderMode === 'html' ? 'html' : 'latex';

  const handleFileList = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    await onUploadDesign(f, uploadTarget);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Engine selector */}
      <div className="design-section-card">
        <div className="design-section-title">
          <Sparkles size={13} /> PDF Print Rendering Engine
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div className="segmented-control">
            <button
              type="button"
              className={`seg-btn ${renderMode === 'latex' ? 'active' : ''}`}
              onClick={() => onChange({ ...template, renderMode: 'latex' })}
            >
              XeLaTeX (Classic Book Typesetting)
            </button>
            <button
              type="button"
              className={`seg-btn ${renderMode === 'html' ? 'active' : ''}`}
              onClick={() => onChange({ ...template, renderMode: 'html' })}
            >
              HTML / CSS Print (Chrome Paged Media)
            </button>
          </div>

          <button type="button" className="btn btn-sm" onClick={() => void onPreviewHtml()}>
            <ExternalLink size={13} /> Open Rendered HTML in Browser
          </button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
          {renderMode === 'html'
            ? 'Your custom HTML/CSS + Book Design variables are rendered via Chrome Paged Media directly to PDF & EPUB, and live-previewed as 2-page spreads.'
            : 'All visual Book Design settings are compiled into XeLaTeX. Switch to HTML / CSS Print here (or upload a .html/.css/.zip design below) to use HTML/CSS layouts.'}
        </div>
      </div>

      {/* Upload Design Zone */}
      <div
        className={`html-upload-zone ${dragOver ? 'is-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handleFileList(e.dataTransfer.files);
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong style={{ fontSize: 14 }}>Upload Custom Book Design (.html, .css, or .zip)</strong>
          <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            Drop a standalone <code>.html</code>, a <code>.css</code> stylesheet, or a <code>.zip</code> bundle (HTML + CSS + local fonts/images).
          </span>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
          <select
            className="select"
            style={{ width: 'auto' }}
            value={uploadTarget}
            onChange={(e) => setUploadTarget(e.target.value as 'update' | 'new')}
          >
            <option value="new">Import as New Design Theme</option>
            <option value="update">Apply to "{template.name}"</option>
          </select>

          <label className="btn btn-accent btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={13} /> Choose Design File…
            <input
              type="file"
              accept=".html,.htm,.css,.zip"
              style={{ display: 'none' }}
              onChange={(e) => void handleFileList(e.target.files)}
            />
          </label>

          <a className="btn btn-sm" href="/api/templates/starter-html-design">
            <Download size={13} /> Download Starter Template (.html)
          </a>
        </div>
      </div>

      {/* Live HTML/CSS Code Editor */}
      <div className="design-section-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div className="design-section-title" style={{ marginBottom: 0 }}>
            <Code2 size={13} /> Live HTML / CSS Design Editor (Auto-updates Preview)
          </div>
          <div className="segmented-control">
            <button
              type="button"
              className={`seg-btn ${codeTab === 'css' ? 'active' : ''}`}
              onClick={() => setCodeTab('css')}
            >
              Custom CSS
            </button>
            <button
              type="button"
              className={`seg-btn ${codeTab === 'html' ? 'active' : ''}`}
              onClick={() => setCodeTab('html')}
            >
              Custom HTML Shell
            </button>
          </div>
        </div>

        {codeTab === 'css' ? (
          <div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 6 }}>
              Overrides &amp; extends the base Paged-Media styles (also applied to EPUB). Uses CSS variables like{' '}
              <code>--book-heading-font</code>, <code>--book-accent-color</code>, <code>--book-text-color</code>.
            </div>
            <textarea
              className="textarea code-editor-area"
              rows={13}
              value={template.customHtml?.css ?? ''}
              onChange={(e) =>
                onChange({
                  ...template,
                  renderMode: 'html',
                  customHtml: { ...(template.customHtml ?? {}), css: e.target.value },
                })
              }
              placeholder={`.book-title-page h1.book-title {\n  letter-spacing: 0.04em;\n}\n.chapter-header {\n  border-bottom: 1pt solid var(--book-accent-color);\n}`}
            />
          </div>
        ) : (
          <div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 6 }}>
              Optional HTML wrapper. Leave blank to use Trithemius&apos;s semantic book HTML automatically, or paste a custom HTML shell with{' '}
              <code>{'{{title_page}}'}</code>, <code>{'{{copyright_page}}'}</code>, <code>{'{{toc}}'}</code>,{' '}
              <code>{'{{body}}'}</code>, <code>{'{{cast_list}}'}</code>, <code>{'{{glossary}}'}</code>.
            </div>
            <textarea
              className="textarea code-editor-area"
              rows={13}
              value={template.customHtml?.html ?? ''}
              onChange={(e) =>
                onChange({
                  ...template,
                  renderMode: 'html',
                  customHtml: { ...(template.customHtml ?? {}), html: e.target.value },
                })
              }
              placeholder="Leave empty for default semantic book HTML, or click 'Download Starter Template (.html)' to customize the full shell."
            />
          </div>
        )}

        <div className="html-ref-bar">
          <strong>Slots:</strong> <code>{'{{title}}'}</code> <code>{'{{subtitle}}'}</code> <code>{'{{author}}'}</code>{' '}
          <code>{'{{publisher}}'}</code> <code>{'{{date}}'}</code> <code>{'{{title_image}}'}</code>{' '}
          <code>{'{{title_page}}'}</code> <code>{'{{copyright_page}}'}</code> <code>{'{{toc}}'}</code>{' '}
          <code>{'{{body}}'}</code>
        </div>

        {assets.length > 0 && (
          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            <strong>Bundled template assets ({assets.length}):</strong> {assets.join(', ')}
          </div>
        )}
      </div>
    </div>
  );
}
