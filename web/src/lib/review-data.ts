import "server-only";
import { causePattern, sharedRecords } from "./pattern-store";
import type { CausePattern } from "./pattern";
import { reviewFor, type Review } from "./review";
import type { AffectedBatch } from "./scope";
import type { Deviation, Site } from "./site/types";

// The QA reviewer's first two checks. "Occurred before" has one source: the
// earlier deviations in the same recurring-problem group, from cause_pattern
// (db/retrieval.sql). The pattern line, the count and the list all come from
// it, so they agree, and the evaluator is given the same list.
export async function reviewData(site: Site, deviation: Deviation, affected: AffectedBatch[]): Promise<{ review: Review; pattern: CausePattern | null }> {
  const pattern = await causePattern(deviation.id);
  const ids = pattern?.earlier_ids ?? [];
  const past = site.deviations.filter((d) => ids.includes(d.id));
  return { review: reviewFor(deviation, affected, past, await sharedRecords(deviation.id, ids)), pattern };
}
