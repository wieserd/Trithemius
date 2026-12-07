/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

export type { HtmlPrintOptions } from './types.js';
export { getStarterHtmlDesignTemplate } from './starterDesign.js';
export { buildBookPrintCss } from './printCss.js';
export { buildTitleAndCopyrightHtml, serializeProjectToPrintHtml } from './htmlSerializer.js';
export { compileHtmlToPdfNative } from './pdfRenderer.js';
