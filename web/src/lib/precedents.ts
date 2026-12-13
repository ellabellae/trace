import "server-only";
import { db } from "./db";

// Precedents: FDA findings relevant to a deviation. Keyword search only for
// now; embedding search joins it when the vectors are loaded. Letters marked
// held_out are test cases and are never searched.

export type Precedent = {
  id: string;
  firm: string;
  issueDate: Date | null;
  url: string;
  rulesCited: string[];
  failureType: string | null;
  whatFailed: string;
  fdaCriticism: string | null;
  quote: string; // word for word from the letter
  quoteParts: { text: string; hit: boolean }[]; // the same quote, split to highlight matches
  matchedWords: string[]; // the investigator's own words that the finding shares
  method: "keyword";
};

const OPEN = "[[[";
const CLOSE = "]]]";
// A word in more than this share of findings says little about any one.
const COMMON_SHARE = 0.15;
const MIN_SHARED_WORDS = 2;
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

export async function findPrecedents(text: string, limit = 8): Promise<Precedent[]> {
  const sql = db();
  const words = [...new Set(text.toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? [])].filter((w) => !GENERIC.has(w));
  if (words.length === 0) return [];

  // Postgres reduces each word to its stem, the same way it indexed the
  // findings. Keep the investigator's word for each stem to show it back.
  const stems = await sql<{ word: string; stem: string | null }[]>`
    select w as word, (tsvector_to_array(to_tsvector('english', w)))[1] as stem
    from unnest(${words}::text[]) as w`;
  const wordForStem = new Map<string, string>();
  for (const { word, stem } of stems) if (stem && !wordForStem.has(stem)) wordForStem.set(stem, word);
  if (wordForStem.size === 0) return [];

  // Score each finding by the stems it shares, rarer stems counting for
  // more (the log of how unusual the stem is across all findings).
  const rows = await sql`
    with total as (select count(*)::float as n from findings),
    stats as (
      select word, ndoc from ts_stat('select search from findings'), total
      where word = any(${[...wordForStem.keys()]}::text[]) and ndoc <= total.n * ${COMMON_SHARE}
    )
    select f.id, f.rules_cited, f.failure_type, f.what_failed, f.fda_criticism, f.failure_quote,
           l.firm, l.issue_date, l.url, m.stems, m.score,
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
    limit ${limit}`;

  return rows.map((r) => ({
    id: r.id,
    firm: r.firm,
    issueDate: r.issue_date,
    url: r.url,
    rulesCited: r.rules_cited,
    failureType: r.failure_type,
    whatFailed: r.what_failed,
    fdaCriticism: r.fda_criticism,
    quote: r.failure_quote,
    quoteParts: splitHighlights(r.marked, r.failure_quote),
    matchedWords: (r.stems as string[]).map((s) => wordForStem.get(s) ?? s),
    method: "keyword",
  }));
}
