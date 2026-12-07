/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

export interface DiffSpan {
  type: 'equal' | 'add' | 'remove';
  text: string;
}

export interface DiffSummary {
  spans: DiffSpan[];
  addedWords: number;
  removedWords: number;
}

const MAX_LCS_TOKENS = 1800;

function tokenizeWordsAndSpaces(text: string): string[] {
  return text.match(/\S+|\s+/g) ?? [];
}

function mergeAdjacentSpans(spans: DiffSpan[]): DiffSpan[] {
  const out: DiffSpan[] = [];
  for (const s of spans) {
    if (!s.text) continue;
    const prev = out[out.length - 1];
    if (prev && prev.type === s.type) {
      prev.text += s.text;
    } else {
      out.push({ ...s });
    }
  }
  return out;
}

function countNonWhitespaceTokens(tokens: string[]): number {
  let n = 0;
  for (const t of tokens) {
    if (/\S/.test(t)) n++;
  }
  return n;
}

function diffTokensLcs(oldTokens: string[], newTokens: string[]): DiffSpan[] {
  const m = oldTokens.length;
  const n = newTokens.length;

  // Fallback to paragraph/chunk diff if huge chapter exceeds DP budget
  if (m * n > MAX_LCS_TOKENS * MAX_LCS_TOKENS) {
    const out: DiffSpan[] = [];
    if (m > 0) out.push({ type: 'remove', text: oldTokens.join('') });
    if (n > 0) out.push({ type: 'add', text: newTokens.join('') });
    return out;
  }

  // Standard Myers-style / DP table in flat Int32Array
  const cols = n + 1;
  const dp = new Int32Array((m + 1) * cols);

  for (let i = m - 1; i >= 0; i--) {
    const rowOff = i * cols;
    const nextRowOff = (i + 1) * cols;
    const a = oldTokens[i];
    for (let j = n - 1; j >= 0; j--) {
      if (a === newTokens[j]) {
        dp[rowOff + j] = 1 + dp[nextRowOff + j + 1];
      } else {
        const down = dp[nextRowOff + j];
        const right = dp[rowOff + j + 1];
        dp[rowOff + j] = down >= right ? down : right;
      }
    }
  }

  const spans: DiffSpan[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldTokens[i] === newTokens[j]) {
      spans.push({ type: 'equal', text: oldTokens[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + j + 1]) {
      spans.push({ type: 'remove', text: oldTokens[i] });
      i++;
    } else {
      spans.push({ type: 'add', text: newTokens[j] });
      j++;
    }
  }
  while (i < m) spans.push({ type: 'remove', text: oldTokens[i++] });
  while (j < n) spans.push({ type: 'add', text: newTokens[j++] });

  return mergeAdjacentSpans(spans);
}

/**
 * Computes a fast line-trimmed + word-level LCS diff between an older snapshot plain text
 * and the current document plain text.
 */
export function computeDocDiff(oldText: string, newText: string): DiffSummary {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');

  let prefixLines = 0;
  while (
    prefixLines < oldLines.length &&
    prefixLines < newLines.length &&
    oldLines[prefixLines] === newLines[prefixLines]
  ) {
    prefixLines++;
  }

  let suffixLines = 0;
  while (
    suffixLines < oldLines.length - prefixLines &&
    suffixLines < newLines.length - prefixLines &&
    oldLines[oldLines.length - 1 - suffixLines] === newLines[newLines.length - 1 - suffixLines]
  ) {
    suffixLines++;
  }

  const prefixText =
    prefixLines > 0
      ? oldLines.slice(0, prefixLines).join('\n') +
        (prefixLines < oldLines.length || prefixLines < newLines.length ? '\n' : '')
      : '';
  const suffixText =
    suffixLines > 0
      ? (oldLines.length - prefixLines - suffixLines > 0 ||
        newLines.length - prefixLines - suffixLines > 0
          ? '\n'
          : '') + oldLines.slice(oldLines.length - suffixLines).join('\n')
      : '';

  const midOld = oldLines.slice(prefixLines, oldLines.length - suffixLines).join('\n');
  const midNew = newLines.slice(prefixLines, newLines.length - suffixLines).join('\n');

  const midOldTokens = tokenizeWordsAndSpaces(midOld);
  const midNewTokens = tokenizeWordsAndSpaces(midNew);
  const midSpans = diffTokensLcs(midOldTokens, midNewTokens);

  const combined: DiffSpan[] = mergeAdjacentSpans([
    ...(prefixText ? [{ type: 'equal' as const, text: prefixText }] : []),
    ...midSpans,
    ...(suffixText ? [{ type: 'equal' as const, text: suffixText }] : []),
  ]);

  let addedWords = 0;
  let removedWords = 0;
  for (const s of combined) {
    const wc = countNonWhitespaceTokens(tokenizeWordsAndSpaces(s.text));
    if (s.type === 'add') addedWords += wc;
    if (s.type === 'remove') removedWords += wc;
  }

  return { spans: combined, addedWords, removedWords };
}
