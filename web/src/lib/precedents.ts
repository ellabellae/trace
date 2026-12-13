import "server-only";
import { db } from "./db";

// Precedents: FDA findings relevant to a deviation or a draft investigation.
// Found two ways, keyword search and embedding search, and combined by rank
// position. Letters marked held_out are test cases and are never searched.

export type Precedent = {
  id: string;
  firm: string;
  issueDate: string | null;
  url: string;
  rulesCited: string[];
  failureType: string | null;
  whatFailed: string;
  fdaCriticism: string | null;
  quote: string; // word for word from the letter
  quoteParts: { text: string; hit: boolean }[]; // the same quote, split to highlight matches
  matchedWords: string[]; // the investigator's own words that the finding shares
  similarity: number | null; // closeness in meaning, when embedding search found it
};

const OPEN = "[[[";
const CLOSE = "]]]";
// A word in more than this share of findings says little about any one.
const COMMON_SHARE = 0.15;
const MIN_SHARED_WORDS = 2;
const LIST_LENGTH = 20;
const RANK_CONSTANT = 60;
// Words common in any deviation write-up that carry no meaning for a match.
const GENERIC = new Set(["like", "look", "looks", "found", "above", "below", "during", "after", "before", "against", "dark", "batch", "raised"]);

function splitHighlights(marked: string, original: string): { text: string; hit: boolean }[] {
  // The quote must stay verbatim. If highlighting changed anything, drop it.
  if (marked.split(OPEN).join("").split(CLOSE).join("") !== original) return [{ text: original, hit: false }];
  const parts: { text: string; hit: boolean }[] = [];
  for (const chunk of marked.split(OPEN)) {
    const [a, b] = chunk.includes(CLOSE) ? chunk.split(CLOSE) : [null, chunk];
    if (a) parts.push({ text: a, hit: true });
    if (b) parts.push({ text: b, hit: false });
  }
  return parts;
}

// How many findings a search covers: everything outside the held-out letters.
export async function searchableLibrary(): Promise<{ findings: number; letters: number }> {
  const [row] = await db()<{ findings: number; letters: number }[]>`
    select count(*)::int as findings, count(distinct l.id)::int as letters
    from findings f join letters l on l.id = f.letter_id
    where not l.held_out`;
  return row;
}

type Row = {
  id: string;
  firm: string;
  issue_date: string | null;
  url: string;
  rules_cited: string[];
  failure_type: string | null;
  what_failed: string;
  fda_criticism: string | null;
  failure_quote: string;
  stems?: string[];
  marked?: string;
  similarity?: number;
};

async function keywordSearch(text: string): Promise<{ rows: Row[]; wordForStem: Map<string, string> }> {
  const sql = db();
  const wordForStem = new Map<string, string>();
  const words = [...new Set(text.toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? [])].filter((w) => !GENERIC.has(w));
  if (words.length === 0) return { rows: [], wordForStem };

  // Postgres reduces each word to its stem, the same way it indexed the
  // findings. Keep the investigator's word for each stem to show it back.
  const stems = await sql<{ word: string; stem: string | null }[]>`
    select w as word, (tsvector_to_array(to_tsvector('english', w)))[1] as stem
    from unnest(${words}::text[]) as w`;
  for (const { word, stem } of stems) if (stem && !wordForStem.has(stem)) wordForStem.set(stem, word);
  if (wordForStem.size === 0) return { rows: [], wordForStem };

  // Score each finding by the stems it shares, rarer stems counting for
  // more (the log of how unusual the stem is across all findings).
  const rows = await sql<Row[]>`
    with total as (select count(*)::float as n from findings),
    stats as (
      select word, ndoc from ts_stat('select search from findings'), total
      where word = any(${[...wordForStem.keys()]}::text[]) and ndoc <= total.n * ${COMMON_SHARE}
    )
    select f.id, f.rules_cited, f.failure_type, f.what_failed, f.fda_criticism, f.failure_quote,
           l.firm, l.issue_date::text, l.url, m.stems,
           ts_headline('english', f.failure_quote,
             array_to_string(array(select quote_literal(s) from unnest(m.stems) s), ' | ')::tsquery,
             ${`HighlightAll=true, StartSel=${OPEN}, StopSel=${CLOSE}`}) as marked
    from findings f
    join letters l on l.id = f.letter_id
    cross join lateral (
      select array_agg(s.word order by s.ndoc) as stems,
             sum(ln((select n from total) / s.ndoc)) as score
      from stats s
      where s.word = any(tsvector_to_array(f.search))
    ) m
    where not l.held_out and cardinality(m.stems) >= ${MIN_SHARED_WORDS}
    order by m.score desc, f.id
    limit ${LIST_LENGTH}`;
  return { rows, wordForStem };
}

// Embedding search, from either a stored deviation's vector or a fresh one.
async function embeddingSearch(source: { deviationId: string } | { vector: number[] }): Promise<Row[]> {
  const sql = db();
  const vector =
    "vector" in source
      ? sql`${JSON.stringify(source.vector)}::vector`
      : sql`(select embedding from deviations where id = ${source.deviationId})`;
  return sql<Row[]>`
    select f.id, f.rules_cited, f.failure_type, f.what_failed, f.fda_criticism, f.failure_quote,
           l.firm, l.issue_date::text, l.url, 1 - (f.embedding <=> ${vector}) as similarity
    from findings f
    join letters l on l.id = f.letter_id
    where not l.held_out and f.embedding is not null and ${vector} is not null
    order by f.embedding <=> ${vector}
    limit ${LIST_LENGTH}`;
}

export async function findPrecedents(
  query: { text: string; deviationId?: string; vector?: number[] },
  limit = 8,
): Promise<Precedent[]> {
  const meaning = query.vector ? { vector: query.vector } : query.deviationId ? { deviationId: query.deviationId } : null;
  const [keyword, embedding] = await Promise.all([
    keywordSearch(query.text),
    meaning ? embeddingSearch(meaning) : Promise.resolve([] as Row[]),
  ]);

  const merged = new Map<string, { row: Row; score: number }>();
  for (const list of [keyword.rows, embedding]) {
    list.forEach((row, rank) => {
      const entry = merged.get(row.id) ?? { row: {} as Row, score: 0 };
      entry.row = { ...entry.row, ...row };
      entry.score += 1 / (RANK_CONSTANT + rank + 1);
      merged.set(row.id, entry);
    });
  }

  return [...merged.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ row }) => toPrecedent(row, keyword.wordForStem));
}

function toPrecedent(r: Row, wordForStem: Map<string, string>): Precedent {
  return {
      id: r.id,
      firm: r.firm,
      issueDate: r.issue_date,
      url: r.url,
      rulesCited: r.rules_cited,
      failureType: r.failure_type,
      whatFailed: r.what_failed,
      fdaCriticism: r.fda_criticism,
      quote: r.failure_quote,
      quoteParts: r.marked ? splitHighlights(r.marked, r.failure_quote) : [{ text: r.failure_quote, hit: false }],
      matchedWords: (r.stems ?? []).map((s) => wordForStem.get(s) ?? s),
      similarity: r.similarity ?? null,
  };
}

// The precedents behind a set of challenges, by finding id.
export async function precedentsById(ids: string[]): Promise<Map<string, Precedent>> {
  if (ids.length === 0) return new Map();
  const rows = await db()<Row[]>`
    select f.id, f.rules_cited, f.failure_type, f.what_failed, f.fda_criticism, f.failure_quote,
           l.firm, l.issue_date::text, l.url
    from findings f join letters l on l.id = f.letter_id
    where f.id = any(${ids}::text[]) and not l.held_out`;
  return new Map(rows.map((r) => [r.id, toPrecedent(r, new Map())]));
}

// Turns text into a vector with the same model that embedded the findings
// (Supabase's built-in gte-small, behind the "embed" Edge Function).
export async function embedText(text: string): Promise<number[] | null> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key) return null;
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}/functions/v1/embed`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ input: text }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return null;
    const { embeddings } = (await response.json()) as { embeddings: number[][] };
    return embeddings[0] ?? null;
  } catch {
    return null; // keyword search still works without it
  }
}
