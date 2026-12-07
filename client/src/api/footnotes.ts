import { Footnote, FootnoteLocation, TipTapNode } from '../types';
import { apiJson } from './http';

export const footnotesApi = {
  listFootnotes: (id: string) =>
    apiJson<{ footnotes: Footnote[]; locations: FootnoteLocation[] }>(
      `/api/projects/${id}/footnotes`
    ),
  createFootnote: (id: string, body: { anchorText?: string; doc?: TipTapNode }) =>
    apiJson<{ footnote: Footnote }>(`/api/projects/${id}/footnotes`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateFootnote: (id: string, footnoteId: string, body: { anchorText?: string; doc?: TipTapNode }) =>
    apiJson<{ footnote: Footnote }>(`/api/projects/${id}/footnotes/${footnoteId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteFootnote: (id: string, footnoteId: string) =>
    apiJson<{
      ok: boolean;
      removedMarkers?: number;
      updatedDocIds?: string[];
      updatedBlockIds?: string[];
    }>(`/api/projects/${id}/footnotes/${footnoteId}`, { method: 'DELETE' }),
};
