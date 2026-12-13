import "server-only";
import { db } from "./db";
import { siteTime } from "./format";
import type { Deviation, Site } from "./site/types";

// Related deviations. The search is the database function related_deviations
// (db/retrieval.sql): by records, by keyword and by meaning, merged by rank
// position. The app adds one thing: which results count as "the same problem
// again", for the recurrence count and the CAPA tab's groups.

export type Link = {
  id: string;
  records_rank: number | null;
  keyword_rank: number | null;
  meaning_rank: number | null;
  reasons: string[];
};

// A strong link: all three searches put it in their own top five. The cut is
// a judgement, not validated against the site's answer key, which the app
// may not read.
export const STRONG_RANK = 5;
export const isStrong = (l: Link) =>
  [l.records_rank, l.keyword_rank, l.meaning_rank].every((r) => r !== null && r <= STRONG_RANK);

// The stored copy of every deviation's ten closest (db/schema_app.sql), kept
// in memory for a few minutes.
const KEEP_MS = 10 * 60 * 1000;
const cache = globalThis as unknown as { traceLinks?: { at: number; data: Promise<Map<string, Link[]>> } };

export async function allLinks(): Promise<Map<string, Link[]>> {
  if (!cache.traceLinks || Date.now() - cache.traceLinks.at > KEEP_MS) {
    const data = db()<(Link & { deviation_id: string })[]>`
      select deviation_id, related_id as id, records_rank, keyword_rank, meaning_rank, reasons from related_links`.then((rows) => {
      const map = new Map<string, Link[]>();
      for (const r of rows) map.set(r.deviation_id, [...(map.get(r.deviation_id) ?? []), r]);
      return map;
    });
    cache.traceLinks = { at: Date.now(), data };
    data.catch(() => (cache.traceLinks = undefined));
  }
  return cache.traceLinks.data;
}

export type Recurrence = { past: Deviation[]; earlierFixFailed: boolean };

// Earlier deviations strongly linked to this one, newest first, and whether
// one of them already had a CAPA: if so, that fix did not stop the problem.
export function recurrenceFor(site: Site, deviation: Deviation, links: Map<string, Link[]>): Recurrence {
  const byId = new Map(site.deviations.map((d) => [d.id, d]));
  const past = (links.get(deviation.id) ?? [])
    .filter(isStrong)
    .flatMap((l) => byId.get(l.id) ?? [])
    .filter((d) => d.raised_at < deviation.raised_at)
    .sort((a, b) => b.raised_at.localeCompare(a.raised_at));
  return { past, earlierFixFailed: past.some((d) => d.capa && d.capa.opened_on < deviation.raised_at.slice(0, 10)) };
}

export type Related = {
  deviation: Deviation;
  strong: boolean;
  reasons: string[]; // the few most telling
  cameBack: { id: string; days: number } | null; // the next related deviation after this one
};

// "See other deviations": the function's own top results for one deviation,
// earlier ones only.
export async function relatedFor(site: Site, deviation: Deviation, limit = 5): Promise<Related[]> {
  const rows = await db()<Link[]>`
    select id, records_rank, keyword_rank, meaning_rank, reasons from related_deviations(${deviation.id}, ${limit})`;
  const byId = new Map(site.deviations.map((d) => [d.id, d]));
  const found = rows.flatMap((l) => {
    const d = byId.get(l.id);
    return d ? [{ link: l, deviation: d }] : [];
  });
  // The chain in time, over strong links only: each one, then whichever came
  // next, ending with the deviation being worked. A weaker match is shown but
  // not counted as the same problem coming back.
  const chain = [...found.filter((f) => isStrong(f.link)).map((f) => f.deviation), deviation].sort((a, b) => a.raised_at.localeCompare(b.raised_at));
  const DAY = 24 * 60 * 60 * 1000;
  return found.map(({ link, deviation: d }) => {
    const next = isStrong(link) ? chain[chain.indexOf(d) + 1] : undefined;
    return {
      deviation: d,
      strong: isStrong(link),
      reasons: tellingReasons(link.reasons),
      cameBack: next ? { id: next.id, days: Math.round((siteTime(next.raised_at).getTime() - siteTime(d.raised_at).getTime()) / DAY) } : null,
    };
  });
}

// The function lists every shared record, rarest first, then the meaning and
// keyword lines. Keep the three rarest shared records and both text lines,
// and drop its "n of 150 deviations" tail.
function tellingReasons(reasons: string[]): string[] {
  const text = reasons.filter((r) => r.startsWith("Similar description") || r.startsWith("Shared words"));
  const records = reasons.filter((r) => !text.includes(r)).slice(0, 3);
  return [...records, ...text].map((r) => r.replace(/ — \d+ of \d+ deviations$/, ""));
}

// Groups of deviations that look like one recurring problem: connected by
// strong links that hold in both directions.
export function recurringGroups(site: Site, links: Map<string, Link[]>): Deviation[][] {
  const strong = new Map<string, Set<string>>();
  for (const [id, list] of links) strong.set(id, new Set(list.filter(isStrong).map((l) => l.id)));
  const neighbours = (id: string) => [...(strong.get(id) ?? [])].filter((other) => strong.get(other)?.has(id));
  const byId = new Map(site.deviations.map((d) => [d.id, d]));
  const seen = new Set<string>();
  const groups: Deviation[][] = [];
  for (const start of site.deviations) {
    if (seen.has(start.id)) continue;
    const members: string[] = [];
    const stack = [start.id];
    seen.add(start.id);
    while (stack.length) {
      const id = stack.pop()!;
      members.push(id);
      for (const n of neighbours(id)) {
        if (seen.has(n)) continue;
        seen.add(n);
        stack.push(n);
      }
    }
    if (members.length > 1) {
      groups.push(members.flatMap((id) => byId.get(id) ?? []).sort((a, b) => a.raised_at.localeCompare(b.raised_at)));
    }
  }
  return groups;
}
