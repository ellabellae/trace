import "server-only";
import { db } from "./db";
import type { CausePattern } from "./pattern";

// From the database function cause_pattern (db/retrieval.sql).
export async function causePattern(deviationId: string): Promise<CausePattern | null> {
  const rows = await db()<CausePattern[]>`
    select earlier, months, top_cause, top_cause_count, causes, with_capa, came_back_after_capa, consider_capa
    from cause_pattern(${deviationId})`;
  return rows[0] ?? null;
}
