import "server-only";
import { db } from "./db";
import type { CausePattern } from "./pattern";

// From the database function cause_pattern (db/retrieval.sql).
export async function causePattern(deviationId: string): Promise<CausePattern | null> {
  const rows = await db()<CausePattern[]>`
    select earlier, months, top_cause, top_cause_count, causes, with_capa, came_back_after_capa, consider_capa, earlier_ids
    from cause_pattern(${deviationId})`;
  return rows[0] ?? null;
}

// The records each of those deviations shares with this one, rarest first
// (related_by_records in db/retrieval.sql).
export async function sharedRecords(deviationId: string, ids: string[]): Promise<Map<string, string[]>> {
  if (ids.length === 0) return new Map();
  const rows = await db()<{ id: string; reasons: string[] }[]>`
    select id, reasons from related_by_records(${deviationId}, 150, true) where id = any(${ids})`;
  return new Map(rows.map((r) => [r.id, r.reasons]));
}

// The earlier similar deviations of every open deviation, for the priority
// rule: the same count the pattern line shows, so the two never disagree.
export type Earlier = { earlier: number; cameBackAfterCapa: boolean };
export async function earlierForOpen(): Promise<Map<string, Earlier>> {
  const rows = await db()<{ id: string; earlier: number; came_back_after_capa: boolean }[]>`
    select d.id, p.earlier, p.came_back_after_capa
    from deviations d cross join lateral cause_pattern(d.id) p
    where d.state <> 'Closed'`;
  return new Map(rows.map((r) => [r.id, { earlier: r.earlier, cameBackAfterCapa: r.came_back_after_capa }]));
}

// What a recurring deviation shares with every earlier occurrence, rarest
// first (common_factors in db/retrieval.sql). No rows for most deviations.
export type CommonFactor = { kind: string; label: string; deviations_with: number; total_deviations: number; group_size: number };
export async function commonFactors(deviationId: string): Promise<CommonFactor[]> {
  return db()<CommonFactor[]>`
    select kind, label, deviations_with::int, total_deviations::int, group_size::int from common_factors(${deviationId})`;
}
