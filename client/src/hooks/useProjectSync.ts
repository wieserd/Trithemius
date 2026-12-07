import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { ContentBlock, Entity, Footnote, FootnoteLocation, ProjectMeta, UsageStat } from '../types';

const CHANNEL_NAME = 'trithemius-sync';

export function broadcastLocalSync(projectId: string, kind: string): void {
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ projectId, kind });
    ch.close();
  } catch {
    // BroadcastChannel unsupported
  }
}

export function useProjectSync(projectId: string | undefined) {
  const [project, setProject] = useState<ProjectMeta | null>(null);
  const [entities, setEntities] = useState<Entity[]>([]);
  const [blocks, setBlocks] = useState<ContentBlock[]>([]);
  const [footnotes, setFootnotes] = useState<Footnote[]>([]);
  const [footnoteLocations, setFootnoteLocations] = useState<FootnoteLocation[]>([]);
  const [entityUsage, setEntityUsage] = useState<Record<string, UsageStat>>({});
  const [blockUsage, setBlockUsage] = useState<Record<string, UsageStat>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    if (!projectId) return;
    try {
      const [pRes, eRes, bRes, fRes] = await Promise.all([
        api.getProject(projectId),
        api.listEntities(projectId),
        api.listBlocks(projectId),
        api.listFootnotes(projectId),
      ]);
      setProject(pRes.project);
      setEntities(eRes.entities);
      setEntityUsage(eRes.usage);
      setBlocks(bRes.blocks);
      setBlockUsage(bRes.usage);
      setFootnotes(fRes.footnotes);
      setFootnoteLocations(fRes.locations);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!projectId) return;

    const es = new EventSource(`/api/projects/${projectId}/events`);
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as { type?: string };
        if (msg.type === 'connected') return;
        refreshAll();
      } catch {
        // ignore
      }
    };

    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (ev) => {
        if (ev.data?.projectId === projectId) {
          refreshAll();
        }
      };
    } catch {
      // ignore
    }

    return () => {
      es.close();
      ch?.close();
    };
  }, [projectId, refreshAll]);

  return {
    project,
    entities,
    blocks,
    footnotes,
    footnoteLocations,
    entityUsage,
    blockUsage,
    loading,
    error,
    refreshAll,
  };
}
