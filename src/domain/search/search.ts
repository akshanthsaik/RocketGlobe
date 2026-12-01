import { normalizeSearchText } from "./normalize";

export interface SearchDocument {
  key: string;
  kind: string;
  title: string;
  subtitle?: string;
  /** Extra searchable strings: abbreviations, related names, codes. */
  terms: string[];
  /** Tie-breaker between equal scores; higher sorts first. */
  rank?: number;
}

export interface SearchHit {
  doc: SearchDocument;
  score: number;
}

interface IndexedDocument {
  doc: SearchDocument;
  title: string;
  /** The title and terms with a leading space, so " " + token finds word starts. */
  paddedTitle: string;
  paddedTerms: string;
}

export interface SearchIndex {
  readonly entries: readonly IndexedDocument[];
}

// Spaced so a strong match on one token outweighs weak matches on two.
const SCORE = {
  titleExact: 100,
  titlePrefix: 60,
  titleWordStart: 40,
  titleSubstring: 20,
  termWordStart: 10,
  termSubstring: 5,
} as const;

/** Added when the whole query equals the title, so "falcon 9" puts Falcon 9 first. */
const WHOLE_TITLE_BONUS = SCORE.titleExact;

const collator = new Intl.Collator(undefined, { sensitivity: "base" });

export function buildSearchIndex(docs: SearchDocument[]): SearchIndex {
  return {
    entries: docs.map((doc) => {
      const title = normalizeSearchText(doc.title);
      const terms = doc.terms.map(normalizeSearchText).join(" ");
      return {
        doc,
        title,
        paddedTitle: ` ${title}`,
        paddedTerms: ` ${terms}`,
      };
    }),
  };
}

function scoreToken(entry: IndexedDocument, token: string): number {
  if (entry.title === token) return SCORE.titleExact;
  if (entry.title.startsWith(token)) return SCORE.titlePrefix;
  if (entry.paddedTitle.includes(` ${token}`)) return SCORE.titleWordStart;
  if (entry.title.includes(token)) return SCORE.titleSubstring;
  if (entry.paddedTerms.includes(` ${token}`)) return SCORE.termWordStart;
  if (entry.paddedTerms.includes(token)) return SCORE.termSubstring;
  return 0;
}

const compareHits = (a: SearchHit, b: SearchHit) =>
  b.score - a.score ||
  (b.doc.rank ?? 0) - (a.doc.rank ?? 0) ||
  collator.compare(a.doc.title, b.doc.title);

/** Documents matching every query token, best first. */
export function searchIndex(
  index: SearchIndex,
  query: string,
  limit: number,
): SearchHit[] {
  const normalized = normalizeSearchText(query);
  if (!normalized || limit <= 0) return [];
  const tokens = normalized.split(" ");

  const hits: SearchHit[] = [];
  for (const entry of index.entries) {
    let score = 0;
    for (const token of tokens) {
      const tokenScore = scoreToken(entry, token);
      if (tokenScore === 0) {
        score = 0;
        break;
      }
      score += tokenScore;
    }
    if (score === 0) continue;
    if (tokens.length > 1 && entry.title === normalized) {
      score += WHOLE_TITLE_BONUS;
    }
    hits.push({ doc: entry.doc, score });
  }

  return hits.sort(compareHits).slice(0, limit);
}
