/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { BinderNode, BookZone, ProjectMeta } from '../types.js';

export function walkBinder(
  nodes: BinderNode[],
  fn: (node: BinderNode, parentList: BinderNode[], index: number, depth: number) => boolean | void,
  depth = 0
): boolean {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (fn(node, nodes, i, depth) === true) return true;
    if (node.children && node.children.length > 0) {
      if (walkBinder(node.children, fn, depth + 1)) return true;
    }
  }
  return false;
}

export function findNode(nodes: BinderNode[], nodeId: string): BinderNode | null {
  let found: BinderNode | null = null;
  walkBinder(nodes, (node) => {
    if (node.id === nodeId) {
      found = node;
      return true;
    }
  });
  return found;
}

export function flattenBinderDocs(nodes: BinderNode[], onlyIncluded = false): BinderNode[] {
  const out: BinderNode[] = [];
  for (const node of nodes) {
    if (onlyIncluded && !node.includeInCompile) continue;
    if (node.type === 'doc') out.push(node);
    if (node.children) out.push(...flattenBinderDocs(node.children, onlyIncluded));
  }
  return out;
}

export function getZoneList(project: ProjectMeta, zone: BookZone): BinderNode[] {
  if (zone === 'front') {
    if (!project.frontMatter) project.frontMatter = [];
    return project.frontMatter;
  }
  if (zone === 'back') {
    if (!project.backMatter) project.backMatter = [];
    return project.backMatter;
  }
  return project.binder;
}

export function allZoneTrees(project: ProjectMeta): Array<{ zone: BookZone; nodes: BinderNode[] }> {
  return [
    { zone: 'front', nodes: project.frontMatter ?? [] },
    { zone: 'body', nodes: project.binder },
    { zone: 'back', nodes: project.backMatter ?? [] },
  ];
}

export function findNodeAcrossZones(
  project: ProjectMeta,
  nodeId: string
): { node: BinderNode; zone: BookZone } | null {
  for (const { zone, nodes } of allZoneTrees(project)) {
    const found = findNode(nodes, nodeId);
    if (found) return { node: found, zone };
  }
  return null;
}

export function flattenAllZoneDocs(project: ProjectMeta, onlyIncluded = false): BinderNode[] {
  return [
    ...flattenBinderDocs(project.frontMatter ?? [], onlyIncluded),
    ...flattenBinderDocs(project.binder, onlyIncluded),
    ...flattenBinderDocs(project.backMatter ?? [], onlyIncluded),
  ];
}
