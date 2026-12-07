/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

const EN_STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'that', 'this', 'these', 'those', 'it', 'its',
  'as', 'into', 'about', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
  'should', 'can', 'may', 'might', 'we', 'they', 'you', 'i', 'he', 'she', 'his', 'her', 'their',
  'our', 'my', 'not', 'no', 'so', 'if', 'then', 'than', 'when', 'where', 'while', 'which', 'who',
  'what', 'how', 'there', 'here', 'very', 'just', 'also', 'only', 'more', 'most', 'some', 'any',
  'all', 'each', 'such', 'over', 'under', 'between', 'through', 'after', 'before', 'during',
  'without',
]);

const DE_STOPWORDS = new Set([
  'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines',
  'und', 'oder', 'aber', 'doch', 'denn', 'weil', 'dass', 'da', 'in', 'im', 'an', 'am', 'auf',
  'aus', 'bei', 'beim', 'mit', 'nach', 'seit', 'von', 'vom', 'vor', 'zu', 'zum', 'zur', 'über',
  'unter', 'für', 'durch', 'gegen', 'ohne', 'um', 'ist', 'sind', 'war', 'waren', 'sein', 'wird',
  'werden', 'wurde', 'wurden', 'hat', 'haben', 'hatte', 'hatten', 'kann', 'können', 'muss',
  'müssen', 'soll', 'sollen', 'will', 'wollen', 'nicht', 'kein', 'keine', 'keinen', 'ich', 'du',
  'er', 'sie', 'es', 'wir', 'ihr', 'sich', 'mein', 'dein', 'sein', 'unser', 'euer', 'man', 'wie',
  'was', 'wer', 'wo', 'wann', 'wenn', 'als', 'ob', 'auch', 'noch', 'schon', 'nur', 'sehr',
  'mehr', 'hier', 'dort', 'dies', 'diese', 'dieser', 'dieses', 'jener', 'jene', 'jenes', 'alle',
  'alles', 'viele', 'einige', 'etwas', 'nichts', 'immer', 'wieder', 'dann', 'mal', 'eben', 'halt',
  'ins', 'ans', 'aufs', 'fürs', 'durchs', 'übers',
]);

function cleanTokens(text: string): Array<{ word: string; index: number }> {
  const results: Array<{ word: string; index: number }> = [];
  const regex = /\p{L}[\p{L}\p{N}'’-]*/gu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    results.push({ word: match[0], index: match.index });
  }
  return results;
}

function titleCaseWord(word: string): string {
  if (!word) return '';
  return word[0].toLocaleUpperCase() + word.slice(1);
}

interface CandidateStat {
  key: string;
  display: string;
  firstIndex: number;
  count: number;
  inFirstSentence: boolean;
  isMidSentenceCap: boolean;
  length: number;
}

function scoreAndSelectWords(text: string, maxWords: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return 'Untitled Block';

  const tokenMatches = cleanTokens(normalized);
  if (tokenMatches.length === 0) return 'Untitled Block';
  if (tokenMatches.length <= maxWords) {
    return tokenMatches.map((t) => titleCaseWord(t.word)).join(' ');
  }

  const sepIdx = normalized.search(/[.!?\n]/);
  const firstSentenceEnd = sepIdx >= 0 ? sepIdx : normalized.length;

  const stats = new Map<string, CandidateStat>();

  for (let i = 0; i < tokenMatches.length; i++) {
    const { word, index } = tokenMatches[i];
    const lower = word.toLocaleLowerCase();
    if (word.length <= 1 || EN_STOPWORDS.has(lower) || DE_STOPWORDS.has(lower)) {
      continue;
    }

    const prevTokenEnd = i > 0 ? tokenMatches[i - 1].index + tokenMatches[i - 1].word.length : 0;
    const gap = normalized.slice(prevTokenEnd, index);
    const startsSentence = i === 0 || /[.!?\n]/.test(gap);
    const isMidSentenceCap = !startsSentence && word[0] === word[0].toLocaleUpperCase() && word[0] !== word[0].toLocaleLowerCase();
    const inFirstSentence = index < firstSentenceEnd;

    const existing = stats.get(lower);
    if (existing) {
      existing.count++;
      existing.inFirstSentence = existing.inFirstSentence || inFirstSentence;
      existing.isMidSentenceCap = existing.isMidSentenceCap || isMidSentenceCap;
    } else {
      stats.set(lower, {
        key: lower,
        display: word,
        firstIndex: index,
        count: 1,
        inFirstSentence,
        isMidSentenceCap,
        length: word.length,
      });
    }
  }

  const candidates = Array.from(stats.values());
  if (candidates.length === 0) {
    return tokenMatches
      .slice(0, maxWords)
      .map((t) => titleCaseWord(t.word))
      .join(' ');
  }

  const scoreOf = (c: CandidateStat): number =>
    c.count * 2.0 +
    (c.inFirstSentence ? 1.5 : 0) +
    (c.isMidSentenceCap ? 1.0 : 0) +
    Math.min(1.2, Math.max(0, (c.length - 4) * 0.12));

  candidates.sort((a, b) => {
    const diff = scoreOf(b) - scoreOf(a);
    if (Math.abs(diff) > 1e-6) return diff;
    return a.firstIndex - b.firstIndex;
  });

  const chosen = candidates.slice(0, maxWords).sort((a, b) => a.firstIndex - b.firstIndex);
  return chosen.map((c) => titleCaseWord(c.display)).join(' ');
}

export function summarizeBlockTitle(
  rawText: string,
  opts?: { headingText?: string; maxWords?: number }
): string {
  const maxWords = Math.max(1, opts?.maxWords ?? 3);
  const heading = opts?.headingText?.replace(/\s+/g, ' ').trim();
  if (heading) {
    const headingTokens = cleanTokens(heading);
    if (headingTokens.length > 0) {
      if (headingTokens.length <= maxWords) {
        return headingTokens.map((t) => titleCaseWord(t.word)).join(' ');
      }
      return scoreAndSelectWords(heading, maxWords);
    }
  }
  return scoreAndSelectWords(rawText, maxWords);
}

export function makeUniqueBlockTitle(
  baseTitle: string,
  existingTitles: Iterable<string>,
  maxWords = 3
): string {
  const limit = Math.max(1, maxWords);
  const used = new Set<string>();
  for (const title of existingTitles) {
    const norm = title.replace(/\s+/g, ' ').trim().toLocaleLowerCase();
    if (norm) used.add(norm);
  }

  const normalizedBase = baseTitle.replace(/\s+/g, ' ').trim() || 'Untitled Block';
  const words = normalizedBase.split(/\s+/).filter(Boolean).slice(0, limit);
  const initial = words.join(' ') || 'Untitled Block';
  if (!used.has(initial.toLocaleLowerCase())) {
    return initial;
  }

  for (let n = 2; ; n++) {
    let candidate: string;
    if (limit <= 1) {
      candidate = `${words[0]} ${n}`;
    } else if (words.length >= limit) {
      const prefix = words.slice(0, limit - 1);
      candidate = `${prefix.join(' ')} ${n}`;
    } else {
      candidate = `${words.join(' ')} ${n}`;
    }
    if (!used.has(candidate.toLocaleLowerCase())) {
      return candidate;
    }
  }
}

export function summarizeUniqueBlockTitle(
  rawText: string,
  existingTitles: Iterable<string>,
  opts?: { headingText?: string; maxWords?: number }
): string {
  const maxWords = Math.max(1, opts?.maxWords ?? 3);
  const base = summarizeBlockTitle(rawText, { ...opts, maxWords });
  return makeUniqueBlockTitle(base, existingTitles, maxWords);
}
