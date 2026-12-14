import "server-only";
import { priorityFor, type Priority } from "./priority";
import type { Earlier } from "./pattern-store";
import { clockFor, type Clock } from "./rules";
import { affectedBatches, type AffectedBatch } from "./scope";
import { siteToday } from "./site";
import type { Deviation, Site } from "./site/types";

export type Assessment = { clock: Clock; affected: AffectedBatch[]; priority: Priority };

// Everything the priority rule reads for one deviation, from the site's
// records. Recurrence is the count of earlier similar deviations from
// cause_pattern, the one source every "how many times before" reads.
export function assess(site: Site, deviation: Deviation, earlier: Map<string, Earlier>): Assessment {
  const clock = clockFor(deviation, siteToday());
  const affected = affectedBatches(site, deviation);
  const sharedLot = affected.filter((a) => a.reasons.some((r) => r.startsWith("Same ")));
  const before = earlier.get(deviation.id);
  const priority = priorityFor({
    classification: deviation.classification,
    daysLeft: clock.daysLeft,
    exposedBatches: sharedLot.length,
    releasedExposed: sharedLot.filter((a) => a.batch.status === "Released").length,
    relatedPast: before?.earlier ?? 0,
    earlierFixFailed: before?.cameBackAfterCapa ?? false,
  });
  return { clock, affected, priority };
}

const ORDER = { High: 0, Medium: 1, Low: 2 };

// Yours: a deviation you own, or one waiting for your approval.
export const isMine = (d: Deviation, personId: string) =>
  d.owner === personId || (d.state === "Awaiting QA approval" && d.approver === personId);

// The queue: every open deviation. Yours come first; within each group, by
// priority, then by time left.
export function queueFor(site: Site, earlier: Map<string, Earlier>, personId: string): ({ d: Deviation; mine: boolean } & Assessment)[] {
  return site.deviations
    .filter((d) => d.state !== "Closed")
    .map((d) => ({ d, mine: isMine(d, personId), ...assess(site, d, earlier) }))
    .sort(
      (a, b) =>
        Number(b.mine) - Number(a.mine) || ORDER[a.priority.level] - ORDER[b.priority.level] || a.clock.daysLeft - b.clock.daysLeft || a.d.id.localeCompare(b.d.id),
    );
}
