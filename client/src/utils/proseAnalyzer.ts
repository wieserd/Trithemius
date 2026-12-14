/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

export type ProseLang = 'auto' | 'de' | 'en';
export type ResolvedProseLang = 'de' | 'en';
export type ProseIssueCategory =
  | 'filler'
  | 'repetition'
  | 'passive'
  | 'longSentence'
  | 'adverb'
  | 'dialogueTag';

export interface ProseLensConfig {
  filler: boolean;
  repetition: boolean;
  passive: boolean;
  longSentence: boolean;
  adverb: boolean;
  dialogueTag: boolean;
}

export const DEFAULT_PROSE_LENS: ProseLensConfig = {
  filler: false,
  repetition: false,
  passive: false,
  longSentence: false,
  adverb: false,
  dialogueTag: false,
};

export interface ProseIssue {
  id: string;
  category: ProseIssueCategory;
  from: number;
  to: number;
  snippet: string;
  message: string;
}

export interface ProseAnalysisReport {
  language: ResolvedProseLang;
  wordCount: number;
  sentenceCount: number;
  paragraphCount: number;
  avgSentenceLength: number;
  avgSyllablesPerWord: number;
  fleschScore: number;
  secondaryLabel: string;
  secondaryValue: number;
  difficultyLabel: string;
  sentenceBuckets: {
    short: number;
    medium: number;
    long: number;
    veryLong: number;
  };
  sentenceLengths: number[];
  counts: Record<ProseIssueCategory, number>;
  topWords: Array<{ word: string; count: number }>;
  issues: ProseIssue[];
}

const DE_HINT_WORDS = new Set([
  'der', 'die', 'das', 'und', 'ist', 'ich', 'nicht', 'mit', 'ein', 'eine', 'einen',
  'einem', 'einer', 'zu', 'von', 'den', 'dem', 'des', 'war', 'hat', 'als', 'auch',
  'es', 'sich', 'aber', 'auf', 'für', 'dass', 'wie', 'im', 'am', 'noch', 'nur',
]);

const EN_HINT_WORDS = new Set([
  'the', 'and', 'is', 'are', 'was', 'were', 'not', 'with', 'that', 'this', 'from',
  'have', 'has', 'had', 'for', 'you', 'his', 'her', 'they', 'but', 'she', 'will',
  'would', 'could', 'there', 'their', 'what', 'which', 'about', 'into',
]);

const DE_STOPWORDS = new Set([
  ...DE_HINT_WORDS,
  'er', 'sie', 'wir', 'ihr', 'man', 'oder', 'wenn', 'weil', 'doch', 'schon', 'hier',
  'dort', 'dann', 'nach', 'über', 'unter', 'durch', 'gegen', 'ohne', 'sehr', 'mehr',
  'beim', 'vom', 'zum', 'zur', 'sind', 'wird', 'wurde', 'waren', 'sein', 'haben',
  'hatte', 'kann', 'konnte', 'muss', 'musste', 'soll', 'sollte', 'wollte', 'keine',
  'kein', 'mein', 'dein', 'sein', 'ihre', 'seine', 'dieser', 'diese', 'dieses',
]);

const EN_STOPWORDS = new Set([
  ...EN_HINT_WORDS,
  'a', 'an', 'in', 'on', 'at', 'to', 'of', 'by', 'as', 'or', 'if', 'it', 'its',
  'he', 'we', 'my', 'your', 'our', 'been', 'being', 'does', 'did', 'can', 'just',
  'more', 'most', 'some', 'such', 'only', 'than', 'then', 'when', 'where', 'while',
  'into', 'over', 'after', 'before', 'between', 'under', 'also', 'very', 'even',
]);

const DE_FILLERS = [
  'eigentlich',
  'irgendwie',
  'irgendwann',
  'irgendwo',
  'sozusagen',
  'gewissermaßen',
  'selbstverständlich',
  'offensichtlich',
  'offenbar',
  'buchstäblich',
  'tatsächlich',
  'schlichtweg',
  'jedenfalls',
  'immerhin',
  'quasi',
  'praktisch',
  'ziemlich',
  'wirklich',
  'halt',
  'eben',
  'wohl',
  'überhaupt',
];

const EN_FILLERS = [
  'kind of',
  'sort of',
  'actually',
  'basically',
  'literally',
  'virtually',
  'really',
  'very',
  'quite',
  'rather',
  'somewhat',
  'simply',
  'perhaps',
  'maybe',
  'totally',
  'completely',
  'absolutely',
  'definitely',
  'certainly',
  'obviously',
  'clearly',
  'essentially',
  'practically',
  'just',
];

const DE_ADVERBS = [
  'plötzlich',
  'sofort',
  'unglaublich',
  'wahnsinnig',
  'unheimlich',
  'äußerst',
  'ausgesprochen',
  'völlig',
  'langsam',
  'schnell',
  'leise',
  'laut',
  'nervös',
  'heftig',
  'sanft',
  'vorsichtig',
  'hastig',
  'wütend',
];

const EN_ADVERB_EXCEPTIONS = new Set([
  'only', 'family', 'early', 'friendly', 'likely', 'unlikely', 'lonely', 'lovely',
  'holy', 'ugly', 'reply', 'apply', 'supply', 'belly', 'jelly', 'ally', 'lily',
  'daily', 'weekly', 'monthly', 'yearly', 'italy', 'july', 'emily', 'sally', 'kelly',
  'rally', 'tally', 'bully', 'fully', 'monopoly', 'anomaly', 'homily', 'multiply',
]);

const DE_DIALOGUE_TAGS = [
  'fügte hinzu',
  'antwortete',
  'flüsterte',
  'murmelte',
  'erwiderte',
  'entgegnete',
  'erklärte',
  'bemerkte',
  'stöhnte',
  'seufzte',
  'brummte',
  'sagte',
  'fragte',
  'schrie',
  'meinte',
  'rief',
];

const EN_DIALOGUE_TAGS = [
  'whispered',
  'murmured',
  'exclaimed',
  'answered',
  'explained',
  'muttered',
  'replied',
  'shouted',
  'snapped',
  'groaned',
  'yelled',
  'sighed',
  'asked',
  'added',
  'noted',
  'said',
];

const EN_PASSIVE_PARTICIPLES =
  '[\\p{L}]{3,}ed|written|spoken|taken|given|made|done|seen|known|shown|told|found|kept|held|sent|built|left|brought|thought|bought|caught|taught|chosen|broken|driven|eaten|fallen|forgotten|forgiven|frozen|gotten|hidden|ridden|risen|shaken|stolen|sworn|torn|thrown|worn|woken|drawn|grown|blown|flown|heard|felt|lost|paid|read|said|sold|slept|spent|stood|understood|won';

const B_START = '(?<![\\p{L}\\p{N}_])';
const B_END = '(?![\\p{L}\\p{N}_])';

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectProseLanguage(text: string): ResolvedProseLang {
  let deScore = (text.match(/[äöüßÄÖÜ]/g)?.length ?? 0) * 3;
  let enScore = 0;
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  for (let i = 0; i < Math.min(words.length, 400); i++) {
    const w = words[i];
    if (DE_HINT_WORDS.has(w)) deScore++;
    if (EN_HINT_WORDS.has(w)) enScore++;
  }
  return deScore > enScore ? 'de' : 'en';
}

export function countSyllables(rawWord: string, lang: ResolvedProseLang): number {
  const clean = rawWord.toLowerCase().replace(/[^\p{L}]/gu, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;

  if (lang === 'de') {
    const groups = clean.match(/(?:äu|au|ei|eu|ie|ai|oi|[aeiouyäöü])+/gu);
    return Math.max(1, groups ? groups.length : 1);
  }

  let trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/u, '');
  trimmed = trimmed.replace(/^y/u, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/gu);
  return Math.max(1, matches ? matches.length : 1);
}

interface SentenceSpan {
  from: number;
  to: number;
  text: string;
  wordCount: number;
}

function splitSentences(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  if (!text.trim()) return spans;

  const abbrRe = /(?:z\.B\.|d\.h\.|u\.a\.|bzw\.|ca\.|Dr\.|Mr\.|Mrs\.|Ms\.|e\.g\.|i\.e\.|etc\.)$/i;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '.' || ch === '!' || ch === '?') {
      while (i + 1 < text.length && (text[i + 1] === '.' || text[i + 1] === '!' || text[i + 1] === '?')) {
        i++;
      }
      const nextCh = text[i + 1];
      const atBoundary = nextCh === undefined || /\s|["”»'’)]/.test(nextCh);
      if (!atBoundary) continue;
      const chunk = text.slice(start, i + 1);
      if (ch === '.' && abbrRe.test(chunk.trim())) continue;
      const trimmed = chunk.trim();
      if (trimmed) {
        const leadingWs = chunk.search(/\S/);
        const from = start + Math.max(0, leadingWs);
        const to = from + trimmed.length;
        const wc = trimmed.match(/\p{L}+/gu)?.length ?? 0;
        spans.push({ from, to, text: trimmed, wordCount: wc });
      }
      start = i + 1;
    } else if (ch === '\n') {
      const chunk = text.slice(start, i);
      const trimmed = chunk.trim();
      if (trimmed) {
        const leadingWs = chunk.search(/\S/);
        const from = start + Math.max(0, leadingWs);
        const to = from + trimmed.length;
        const wc = trimmed.match(/\p{L}+/gu)?.length ?? 0;
        spans.push({ from, to, text: trimmed, wordCount: wc });
      }
      start = i + 1;
    }
  }
  const tail = text.slice(start);
  const trimmedTail = tail.trim();
  if (trimmedTail) {
    const leadingWs = tail.search(/\S/);
    const from = start + Math.max(0, leadingWs);
    const to = from + trimmedTail.length;
    const wc = trimmedTail.match(/\p{L}+/gu)?.length ?? 0;
    spans.push({ from, to, text: trimmedTail, wordCount: wc });
  }
  return spans;
}

function collectPatternIssues(
  text: string,
  pattern: string,
  category: ProseIssueCategory,
  messageBuilder: (match: string) => string
): ProseIssue[] {
  const re = new RegExp(pattern, 'giu');
  const out: ProseIssue[] = [];
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex = m.index + 1;
      continue;
    }
    out.push({
      id: `${category}-${idx++}-${m.index}`,
      category,
      from: m.index,
      to: m.index + m[0].length,
      snippet: m[0],
      message: messageBuilder(m[0]),
    });
  }
  return out;
}

function collectRepetitionIssues(
  text: string,
  lang: ResolvedProseLang,
  windowWords = 35
): ProseIssue[] {
  const stopwords = lang === 'de' ? DE_STOPWORDS : EN_STOPWORDS;
  const wordRe = /\p{L}{4,}/gu;
  const occurrences: Array<{ word: string; norm: string; from: number; to: number; wordIdx: number }> = [];
  let m: RegExpExecArray | null;
  let allWordCount = 0;
  let lastEnd = 0;

  while ((m = wordRe.exec(text)) !== null) {
    const between = text.slice(lastEnd, m.index).match(/\p{L}+/gu)?.length ?? 0;
    allWordCount += between;
    lastEnd = m.index + m[0].length;
    const norm = m[0].toLowerCase();
    if (!stopwords.has(norm)) {
      occurrences.push({
        word: m[0],
        norm,
        from: m.index,
        to: m.index + m[0].length,
        wordIdx: allWordCount,
      });
    }
    allWordCount++;
  }

  const lastSeen = new Map<string, number>();
  const issues: ProseIssue[] = [];
  let idx = 0;
  for (const occ of occurrences) {
    const prevIdx = lastSeen.get(occ.norm);
    if (prevIdx !== undefined && occ.wordIdx - prevIdx <= windowWords) {
      issues.push({
        id: `rep-${idx++}-${occ.from}`,
        category: 'repetition',
        from: occ.from,
        to: occ.to,
        snippet: occ.word,
        message: `Repeated "${occ.word}" within ${occ.wordIdx - prevIdx} words`,
      });
    }
    lastSeen.set(occ.norm, occ.wordIdx);
  }
  return issues;
}

function detectAllIssues(
  text: string,
  lang: ResolvedProseLang,
  enabled: ProseLensConfig,
  sentenceSpans?: SentenceSpan[]
): ProseIssue[] {
  const issues: ProseIssue[] = [];

  if (enabled.filler) {
    const list = (lang === 'de' ? DE_FILLERS : EN_FILLERS).map(escapeRe).join('|');
    issues.push(
      ...collectPatternIssues(
        text,
        `${B_START}(?:${list})${B_END}`,
        'filler',
        (m) => `Possible filler word: "${m}"`
      )
    );
  }

  if (enabled.repetition) {
    issues.push(...collectRepetitionIssues(text, lang));
  }

  if (enabled.passive) {
    const passivePattern =
      lang === 'de'
        ? `${B_START}(?:wird|werden|werde|werdest|werdet|wurde|wurden|wurdest|wurdet)(?:\\s+[^\\n.!?]+?){0,5}\\s+(?:ge\\p{L}{2,}(?:t|en)|\\p{L}{3,}iert|worden)${B_END}`
        : `${B_START}(?:am|is|are|was|were|be|been|being)(?:\\s+(?:not|never|also|just|often|usually|always|already|being))?(?:\\s+[\\p{L}-]+){0,2}\\s+(?:${EN_PASSIVE_PARTICIPLES})${B_END}`;
    issues.push(
      ...collectPatternIssues(
        text,
        passivePattern,
        'passive',
        (m) => `Passive construction: "${m}"`
      )
    );
  }

  if (enabled.longSentence) {
    const spans = sentenceSpans ?? splitSentences(text);
    let idx = 0;
    for (const s of spans) {
      if (s.wordCount > 26) {
        issues.push({
          id: `long-${idx++}-${s.from}`,
          category: 'longSentence',
          from: s.from,
          to: s.to,
          snippet: s.text.length > 68 ? `${s.text.slice(0, 65)}…` : s.text,
          message:
            s.wordCount > 35
              ? `Very long sentence (${s.wordCount} words)`
              : `Long sentence (${s.wordCount} words)`,
        });
      }
    }
  }

  if (enabled.adverb) {
    if (lang === 'de') {
      const list = DE_ADVERBS.map(escapeRe).join('|');
      issues.push(
        ...collectPatternIssues(
          text,
          `${B_START}(?:${list})${B_END}`,
          'adverb',
          (m) => `Adverb / intensifier: "${m}"`
        )
      );
    } else {
      const raw = collectPatternIssues(
        text,
        `${B_START}\\p{L}{3,}ly${B_END}`,
        'adverb',
        (m) => `Adverb (-ly): "${m}"`
      );
      issues.push(...raw.filter((it) => !EN_ADVERB_EXCEPTIONS.has(it.snippet.toLowerCase())));
    }
  }

  if (enabled.dialogueTag) {
    const list = (lang === 'de' ? DE_DIALOGUE_TAGS : EN_DIALOGUE_TAGS).map(escapeRe).join('|');
    issues.push(
      ...collectPatternIssues(
        text,
        `${B_START}(?:${list})${B_END}`,
        'dialogueTag',
        (m) => `Dialogue tag: "${m}"`
      )
    );
  }

  return issues.sort((a, b) => a.from - b.from);
}

export function findProseIssuesInParagraph(
  text: string,
  lang: ResolvedProseLang,
  lens: ProseLensConfig
): ProseIssue[] {
  if (!text.trim()) return [];
  if (
    !lens.filler &&
    !lens.repetition &&
    !lens.passive &&
    !lens.longSentence &&
    !lens.adverb &&
    !lens.dialogueTag
  ) {
    return [];
  }
  return detectAllIssues(text, lang, lens);
}

const ALL_ENABLED: ProseLensConfig = {
  filler: true,
  repetition: true,
  passive: true,
  longSentence: true,
  adverb: true,
  dialogueTag: true,
};

export function analyzeProse(text: string, preferredLang: ProseLang = 'auto'): ProseAnalysisReport {
  const language: ResolvedProseLang =
    preferredLang === 'auto' ? detectProseLanguage(text) : preferredLang;

  const words = text.match(/\p{L}+/gu) ?? [];
  const wordCount = words.length;
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const sentenceSpans = splitSentences(text);
  const sentenceLengths = sentenceSpans.map((s) => s.wordCount).filter((n) => n > 0);
  const sentenceCount = sentenceLengths.length;

  let totalSyllables = 0;
  let threePlusSyll = 0;
  let oneSyll = 0;
  let sixPlusChars = 0;

  const stopwords = language === 'de' ? DE_STOPWORDS : EN_STOPWORDS;
  const freq = new Map<string, number>();

  for (const w of words) {
    const sy = countSyllables(w, language);
    totalSyllables += sy;
    if (sy >= 3) threePlusSyll++;
    if (sy === 1) oneSyll++;
    if (w.length >= 6) sixPlusChars++;

    const low = w.toLowerCase();
    if (low.length >= 4 && !stopwords.has(low)) {
      freq.set(low, (freq.get(low) ?? 0) + 1);
    }
  }

  const avgSentenceLength =
    sentenceCount > 0 ? Number((wordCount / sentenceCount).toFixed(1)) : 0;
  const avgSyllablesPerWord =
    wordCount > 0 ? Number((totalSyllables / wordCount).toFixed(2)) : 0;

  let fleschScore = 0;
  let secondaryValue = 0;
  let secondaryLabel = language === 'de' ? 'Wiener Sachtext (WSTF)' : 'Flesch-Kincaid Grade';

  if (wordCount > 0 && sentenceCount > 0) {
    if (language === 'de') {
      const rawFlesch = 180 - wordCount / sentenceCount - 58.5 * (totalSyllables / wordCount);
      fleschScore = Math.max(0, Math.min(100, Math.round(rawFlesch)));
      const ms = (threePlusSyll / wordCount) * 100;
      const sl = wordCount / sentenceCount;
      const iw = (sixPlusChars / wordCount) * 100;
      const es = (oneSyll / wordCount) * 100;
      secondaryValue = Number(
        Math.max(1, 0.1935 * ms + 0.1672 * sl + 0.1297 * iw - 0.0327 * es - 0.875).toFixed(1)
      );
    } else {
      const rawFlesch =
        206.835 - 1.015 * (wordCount / sentenceCount) - 84.6 * (totalSyllables / wordCount);
      fleschScore = Math.max(0, Math.min(100, Math.round(rawFlesch)));
      secondaryValue = Number(
        Math.max(
          0,
          0.39 * (wordCount / sentenceCount) + 11.8 * (totalSyllables / wordCount) - 15.59
        ).toFixed(1)
      );
    }
  }

  const difficultyLabel =
    wordCount === 0
      ? 'No text'
      : fleschScore >= 70
      ? 'Very Clear'
      : fleschScore >= 55
      ? 'Fluid Fiction'
      : fleschScore >= 40
      ? 'Standard'
      : fleschScore >= 25
      ? 'Dense Prose'
      : 'Complex / Academic';

  const sentenceBuckets = { short: 0, medium: 0, long: 0, veryLong: 0 };
  for (const len of sentenceLengths) {
    if (len <= 10) sentenceBuckets.short++;
    else if (len <= 20) sentenceBuckets.medium++;
    else if (len <= 26) sentenceBuckets.long++;
    else sentenceBuckets.veryLong++;
  }

  const issues = detectAllIssues(text, language, ALL_ENABLED, sentenceSpans);
  const counts: Record<ProseIssueCategory, number> = {
    filler: 0,
    repetition: 0,
    passive: 0,
    longSentence: 0,
    adverb: 0,
    dialogueTag: 0,
  };
  for (const iss of issues) {
    counts[iss.category]++;
  }

  const topWords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 15)
    .map(([word, count]) => ({ word, count }));

  return {
    language,
    wordCount,
    sentenceCount,
    paragraphCount: paragraphs.length,
    avgSentenceLength,
    avgSyllablesPerWord,
    fleschScore,
    secondaryLabel,
    secondaryValue,
    difficultyLabel,
    sentenceBuckets,
    sentenceLengths: sentenceLengths.slice(0, 60),
    counts,
    topWords,
    issues,
  };
}
