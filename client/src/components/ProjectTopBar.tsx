/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderTree,
  Users,
  Blocks,
  SlidersHorizontal,
  Puzzle,
  PenLine,
  ArrowLeft,
  ChevronDown,
  Layers,
  BookOpenCheck,
  Sparkles,
  Loader2,
  MessageSquareQuote,
  Palette,
} from 'lucide-react';
import { api, compileWithProjectSettings, openDedicatedWindow } from '../api';
import { useI18n } from '../i18n';
import { ExportFormat } from '../types';

type NavKey = 'write' | 'structure' | 'entities' | 'blocks' | 'footnotes' | 'design' | 'export' | 'addons';

interface ProjectTopBarProps {
  projectId: string;
  active: NavKey;
  breadcrumb: React.ReactNode;
  subBarLeft?: React.ReactNode;
  rightExtra?: React.ReactNode;
}

interface MenuItem {
  key: NavKey;
  label: string;
  description: string;
  route: string;
  winName: string;
  icon: React.ReactNode;
}

const FORMAT_LABELS: Record<ExportFormat, string> = {
  pdf: 'PDF (Paperback / Print)',
  epub: 'EPUB (.epub)',
  tex: 'LaTeX (.tex)',
  scriv: 'Manuscript Package (.scriv.zip)',
};

export function ProjectTopBar({
  projectId,
  active,
  breadcrumb,
  subBarLeft,
  rightExtra,
}: ProjectTopBarProps) {
  const { t } = useI18n();
  const [openMenu, setOpenMenu] = useState<'studio' | 'publish' | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [compileMsg, setCompileMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [compileSummary, setCompileSummary] = useState('Export using saved settings');
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // Refresh the active Compile subtitle whenever the Publish menu opens
  useEffect(() => {
    if (openMenu !== 'publish') return;
    api.getProject(projectId).then(({ project }) => {
      const fmt: ExportFormat = project.settings.exportFormat ?? 'pdf';
      const tpl = project.settings.defaultTemplateId || 'kdp-paperback-6x9';
      setCompileSummary(
        fmt === 'scriv' ? `Export as ${FORMAT_LABELS[fmt]}` : `Export as ${FORMAT_LABELS[fmt]} · ${tpl}`
      );
    }).catch(() => {});
  }, [openMenu, projectId]);

  const navigateTarget = (item: Pick<MenuItem, 'key' | 'route' | 'winName'>, shiftKey: boolean) => {
    setOpenMenu(null);
    if (shiftKey || active === item.key) {
      window.location.href = item.route;
    } else {
      openDedicatedWindow(item.route, `trithemius-${item.winName}-${projectId}`);
    }
  };

  const handleCompile = async () => {
    setOpenMenu(null);
    setCompileMsg(null);
    setCompiling(true);
    try {
      const { project } = await api.getProject(projectId);
      const res = await compileWithProjectSettings(project);
      setCompileMsg({ text: `Compiled ${res.label}` });
      setTimeout(() => setCompileMsg(null), 5000);
    } catch (err) {
      setCompileMsg({
        text: err instanceof Error ? err.message : String(err),
        isError: true,
      });
    } finally {
      setCompiling(false);
    }
  };

  const studioItems: MenuItem[] = [
    {
      key: 'structure',
      label: t('nav.structure'),
      description: t('nav.structureDesc'),
      route: `/project/${projectId}/structure`,
      winName: 'structure',
      icon: <FolderTree size={15} />,
    },
    {
      key: 'entities',
      label: t('nav.entities'),
      description: t('nav.entitiesDesc'),
      route: `/project/${projectId}/entities`,
      winName: 'entities',
      icon: <Users size={15} />,
    },
    {
      key: 'blocks',
      label: t('nav.blocks'),
      description: t('nav.blocksDesc'),
      route: `/project/${projectId}/blocks`,
      winName: 'blocks',
      icon: <Blocks size={15} />,
    },
    {
      key: 'footnotes',
      label: 'Footnotes',
      description: 'Inspect manuscript footnotes & numbering',
      route: `/project/${projectId}/footnotes`,
      winName: 'footnotes',
      icon: <MessageSquareQuote size={15} />,
    },
  ];

  const studioActive = studioItems.some((i) => i.key === active);
  const publishActive = active === 'design' || active === 'export' || active === 'addons';

  return (
    <header className="topbar-wrap">
      <div className="topbar-row">
        <div className="topbar-left" ref={navRef}>
          <Link to="/" className="btn btn-ghost btn-sm" title="All Projects">
            <ArrowLeft size={14} /> {t('nav.projects')}
          </Link>

          <button
            type="button"
            className={`btn btn-sm ${active === 'write' ? 'btn-primary' : ''}`}
            title="Open Writer (Shift+Click to switch in this window)"
            onClick={(e) =>
              navigateTarget(
                { key: 'write', route: `/project/${projectId}/write`, winName: 'write' },
                e.shiftKey
              )
            }
          >
            <PenLine size={13} /> {t('nav.write')}
          </button>

          {/* Studio Dropdown */}
          <div className="nav-dropdown">
            <button
              type="button"
              className={`btn btn-sm ${studioActive ? 'btn-primary' : ''}`}
              onClick={() => setOpenMenu((cur) => (cur === 'studio' ? null : 'studio'))}
            >
              <Layers size={13} />
              {t('nav.studio')}
              <ChevronDown size={13} />
            </button>

            {openMenu === 'studio' && (
              <div className="nav-dropdown-menu">
                {studioItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`nav-dropdown-item ${active === item.key ? 'active' : ''}`}
                    onClick={(e) => navigateTarget(item, e.shiftKey)}
                    title="Click to open in new window (Shift+Click to switch here)"
                  >
                    <span className="nav-dropdown-icon">{item.icon}</span>
                    <span className="nav-dropdown-text">
                      <strong>{item.label}</strong>
                      <span>{item.description}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Publish Dropdown: Compile (action) + Export Settings + Addons */}
          <div className="nav-dropdown">
            <button
              type="button"
              className={`btn btn-sm ${publishActive ? 'btn-primary' : ''}`}
              onClick={() => setOpenMenu((cur) => (cur === 'publish' ? null : 'publish'))}
              disabled={compiling}
            >
              {compiling ? <Loader2 size={13} /> : <BookOpenCheck size={13} />}
              {compiling ? 'Compiling…' : t('nav.publish')}
              <ChevronDown size={13} />
            </button>

            {openMenu === 'publish' && (
              <div className="nav-dropdown-menu">
                <button
                  type="button"
                  className="nav-dropdown-item"
                  onClick={handleCompile}
                >
                  <span className="nav-dropdown-icon" style={{ color: 'var(--accent)' }}>
                    <Sparkles size={15} />
                  </span>
                  <span className="nav-dropdown-text">
                    <strong>{t('nav.compile')}</strong>
                    <span>{compileSummary}</span>
                  </span>
                </button>

                <div style={{ height: 1, background: 'var(--border)', margin: '4px 6px' }} />

                <button
                  type="button"
                  className={`nav-dropdown-item ${active === 'design' ? 'active' : ''}`}
                  onClick={(e) =>
                    navigateTarget(
                      { key: 'design', route: `/project/${projectId}/design`, winName: 'design' },
                      e.shiftKey
                    )
                  }
                  title="Interactive Book Design Studio (typography, headings, quotes, colors & HTML/CSS)"
                >
                  <span className="nav-dropdown-icon">
                    <Palette size={15} />
                  </span>
                  <span className="nav-dropdown-text">
                    <strong>{t('nav.designStudio')}</strong>
                    <span>{t('nav.designStudioDesc')}</span>
                  </span>
                </button>

                <button
                  type="button"
                  className={`nav-dropdown-item ${active === 'export' ? 'active' : ''}`}
                  onClick={(e) =>
                    navigateTarget(
                      { key: 'export', route: `/project/${projectId}/export`, winName: 'export' },
                      e.shiftKey
                    )
                  }
                  title="Configure output format, page dimensions, metadata & import"
                >
                  <span className="nav-dropdown-icon">
                    <SlidersHorizontal size={15} />
                  </span>
                  <span className="nav-dropdown-text">
                    <strong>{t('nav.exportSetup')}</strong>
                    <span>{t('nav.exportSetupDesc')}</span>
                  </span>
                </button>

                <button
                  type="button"
                  className={`nav-dropdown-item ${active === 'addons' ? 'active' : ''}`}
                  onClick={(e) =>
                    navigateTarget(
                      { key: 'addons', route: `/project/${projectId}/addons`, winName: 'addons' },
                      e.shiftKey
                    )
                  }
                >
                  <span className="nav-dropdown-icon">
                    <Puzzle size={15} />
                  </span>
                  <span className="nav-dropdown-text">
                    <strong>{t('nav.addons')}</strong>
                    <span>{t('nav.addonsDesc')}</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="topbar-right">{rightExtra}</div>
      </div>

      {compileMsg && (
        <div
          style={{
            padding: '6px 18px',
            fontSize: 12.5,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: compileMsg.isError ? 'var(--danger-soft)' : '#f2faf4',
            color: compileMsg.isError ? 'var(--danger)' : 'var(--ok)',
            borderTop: '1px solid var(--border)',
          }}
        >
          <span>{compileMsg.text}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCompileMsg(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="breadcrumb-bar">
        {subBarLeft}
        <div className="breadcrumb">{breadcrumb}</div>
      </div>
    </header>
  );
}
