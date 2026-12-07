/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { Response } from 'express';
import { SyncEvent } from './types.js';

const subscribers = new Map<string, Set<Response>>();

export function subscribeProjectEvents(projectId: string, res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let set = subscribers.get(projectId);
  if (!set) {
    set = new Set();
    subscribers.set(projectId, set);
  }
  set.add(res);

  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 20000);

  res.on('close', () => {
    clearInterval(keepAlive);
    set?.delete(res);
    if (set && set.size === 0) {
      subscribers.delete(projectId);
    }
  });
}

export function broadcastProjectEvent(
  projectId: string,
  type: SyncEvent['type'],
  targetId?: string
): void {
  const set = subscribers.get(projectId);
  if (!set || set.size === 0) return;

  const payload: SyncEvent = {
    type,
    targetId,
    timestamp: new Date().toISOString(),
  };
  const line = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) {
    try {
      res.write(line);
    } catch {
      set.delete(res);
    }
  }
}
