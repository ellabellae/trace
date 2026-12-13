import "server-only";
import { db } from "./db";

// Precedents: FDA findings close to a piece of text. The search itself is the
// database function precedents_for_text (db/retrieval.sql), the same one the
// scoring script uses. Letters marked held_out are test cases and are never
// searched.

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
};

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
};

const toPrecedent = (r: Row): Precedent => ({
  id: r.id,
  firm: r.firm,
  issueDate: r.issue_date,
  url: r.url,
  rulesCited: r.rules_cited,
  failureType: r.failure_type,
  whatFailed: r.what_failed,
  fdaCriticism: r.fda_criticism,
  quote: r.failure_quote,
});

// The closest findings to the text, by keyword and by meaning, merged by rank
// position. Needs the text's embedding; without one there is no search.
export async function precedentsForText(text: string, limit = 8): Promise<Precedent[] | null> {
  const vector = await embedText(text);
  if (!vector) return null;
  const ranked = await db()<{ finding_id: string }[]>`
    select finding_id from precedents_for_text(${text}, ${JSON.stringify(vector)}::vector, ${limit})`;
  const byId = await precedentsById(ranked.map((r) => r.finding_id));
  return ranked.flatMap((r) => byId.get(r.finding_id) ?? []);
}

// The precedents behind a set of challenges, by finding id.
export async function precedentsById(ids: string[]): Promise<Map<string, Precedent>> {
  if (ids.length === 0) return new Map();
  const rows = await db()<Row[]>`
    select f.id, f.rules_cited, f.failure_type, f.what_failed, f.fda_criticism, f.failure_quote,
           l.firm, l.issue_date::text, l.url
    from findings f join letters l on l.id = f.letter_id
    where f.id = any(${ids}::text[]) and not l.held_out`;
  return new Map(rows.map((r) => [r.id, toPrecedent(r)]));
}

// Turns text into a vector with the same model that embedded the findings:
// Supabase's built-in gte-small, behind an Edge Function. The function was
// created as "bright-task" and shows in the dashboard as "embed".
export async function embedText(text: string): Promise<number[] | null> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key) return null;
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}/functions/v1/bright-task`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ input: [text] }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return null;
    const { embeddings } = (await response.json()) as { embeddings: number[][] };
    return embeddings[0] ?? null;
  } catch {
    return null;
  }
}
