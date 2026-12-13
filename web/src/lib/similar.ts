import "server-only";
import { db } from "./db";
import { siteTime } from "./format";
import type { Deviation, Site } from "./site/types";

// Earlier deviations that look related to this one, found three ways with
// nothing trained: relational (shared equipment, material lot, operator),
// keyword (Postgres text search) and embedding (vector search). The three
// rankings are combined by rank position, so no weights need tuning. A
// deviation is shown when the records link it and a text search agrees, or
// when it is at the very top of both text searches.

export type SimilarDeviation = {
  deviation: Deviation;
  reasons: string[];
  followedBy: { id: string; days: number; isCurrent: boolean } | null;
};

const DAY = 24 * 60 * 60 * 1000;
const LIST_LENGTH = 10;
// A stem in more than this share of deviations says little about any one.
const COMMON_SHARE = 0.2;
const RANK_CONSTANT = 60;
const TOP_OF_BOTH = 3;
export async function similarPastDeviations(site: Site, deviation: Deviation, limit = 5): Promise<SimilarDeviation[]> {
  const earlier = site.deviations.filter((d) => d.id !== deviation.id && d.raised_at < deviation.raised_at);
  const byId = new Map(earlier.map((d) => [d.id, d]));

  // Relational: what the records themselves link.
  const lotsOf = (batchId: string | null) =>
    new Map(site.batch_usage.filter((u) => u.batch_id === batchId && u.material_lot).map((u) => [u.material_lot!, u.material ?? "material"]));
  const operatorAt = (d: Deviation) =>
    site.batch_usage.find((u) => u.batch_id === d.batch_id && u.step === d.step)?.operator ?? null;
  const lots = lotsOf(deviation.batch_id);
  const operator = operatorAt(deviation);
  const equipmentName = site.equipment.find((e) => e.id === deviation.equipment_id)?.name ?? deviation.equipment_id;
  const relational = new Map<string, { points: number; reasons: string[] }>();
  for (const d of earlier) {
    const reasons: string[] = [];
    let points = 0;
    if (d.equipment_id && d.equipment_id === deviation.equipment_id) {
      reasons.push(`Same equipment: ${equipmentName}`);
      points += 1;
      if (operator && operatorAt(d) === operator) {
        reasons.push(`Same operator: ${site.people.find((p) => p.id === operator)?.name ?? operator}`);
        points += 1;
      }
    }
    for (const [lot, material] of lotsOf(d.batch_id)) {
      if (!lots.has(lot)) continue;
      reasons.push(`Same ${material} lot: ${lot}`);
      points += 2;
    }
    if (points) relational.set(d.id, { points, reasons });
  }

  // Keyword and embedding: both scored in the database. The keyword score
  // adds up the stems the two deviations share, rarer stems counting for more.
  const scored = await db()<{ id: string; similarity: number | null; keyword: number | null; stems: string[] | null }[]>`
    with me as (select embedding, raised_at, description from deviations where id = ${deviation.id}),
    total as (select count(*)::float as n from deviations),
    stats as (
      select word, ndoc from ts_stat('select search from deviations'), total
      where word in (select lexeme from me, unnest(to_tsvector('english', me.description)))
        and ndoc <= total.n * ${COMMON_SHARE} and word ~ '^[a-z]{4,}$'
    )
    select d.id, 1 - (d.embedding <=> me.embedding) as similarity, k.keyword, k.stems
    from deviations d
    cross join me
    cross join lateral (
      select sum(ln((select n from total) / s.ndoc)) as keyword, array_agg(s.word order by s.ndoc) as stems
      from stats s where s.word = any(tsvector_to_array(d.search))
    ) k
    where d.id <> ${deviation.id} and d.raised_at < me.raised_at`;

  const top = <T>(items: T[], score: (t: T) => number, length = LIST_LENGTH) =>
    items.filter((t) => score(t) > 0).sort((a, b) => score(b) - score(a)).slice(0, length);
  const lists = {
    // Every record link counts, however many there are: on one line a recent
    // batch shares several lots and would crowd out an older equipment match.
    relational: top([...relational], ([, r]) => r.points, Infinity).map(([id]) => id),
    keyword: top(scored, (s) => s.keyword ?? 0).map((s) => s.id),
    embedding: top(scored, (s) => s.similarity ?? 0).map((s) => s.id),
  };
  const similarity = new Map(scored.map((s) => [s.id, s.similarity]));

  const combined = new Map<string, { score: number; found: number }>();
  for (const list of Object.values(lists)) {
    list.forEach((id, rank) => {
      const entry = combined.get(id) ?? { score: 0, found: 0 };
      entry.score += 1 / (RANK_CONSTANT + rank + 1);
      entry.found += 1;
      combined.set(id, entry);
    });
  }
  const chosen = [...combined]
    // Shared records plus one text search, or the very top of both text
    // searches. Text alone is otherwise too loose on short descriptions.
    .filter(([id, c]) =>
      lists.relational.includes(id)
        ? c.found >= 2
        : lists.keyword.indexOf(id) > -1 && lists.keyword.indexOf(id) < TOP_OF_BOTH && lists.embedding.indexOf(id) > -1 && lists.embedding.indexOf(id) < TOP_OF_BOTH,
    )
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, limit)
    .map(([id]) => byId.get(id)!)
    .filter(Boolean);

  // Show a shared stem as the word the investigator used, where one fits.
  const ownWords = deviation.description.toLowerCase().match(/[a-z]+/g) ?? [];
  const wordFor = (stem: string) => ownWords.find((w) => w.startsWith(stem.slice(0, Math.max(3, stem.length - 1)))) ?? stem;
  const stemsOf = new Map(scored.map((s) => [s.id, s.stems ?? []]));
  // "Afterwards" counts only followers that are close in meaning as well as
  // linked by records, so an unrelated event on the same machine is not
  // presented as the same problem coming back.
  const strong = chosen.filter((d) => lists.embedding.includes(d.id) && relational.has(d.id));
  const timeline = [...strong, deviation].sort((a, b) => a.raised_at.localeCompare(b.raised_at));
  return chosen.map((d) => {
    const reasons = [...(relational.get(d.id)?.reasons ?? [])];
    if (lists.embedding.includes(d.id)) reasons.push(`Close in meaning (similarity ${(similarity.get(d.id) ?? 0).toFixed(2)})`);
    if (lists.keyword.includes(d.id)) {
      const shared = [...new Set((stemsOf.get(d.id) ?? []).map(wordFor))].slice(0, 5);
      reasons.push(`Shared wording: ${shared.join(", ")}`);
    }
    const next = timeline.find((t) => t.raised_at > d.raised_at);
    const days = next ? Math.round((siteTime(next.raised_at.slice(0, 10)).getTime() - siteTime(d.raised_at.slice(0, 10)).getTime()) / DAY) : 0;
    return {
      deviation: d,
      reasons,
      followedBy: next ? { id: next.id, days, isCurrent: next.id === deviation.id } : null,
    };
  });
}
