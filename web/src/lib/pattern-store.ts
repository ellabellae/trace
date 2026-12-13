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
