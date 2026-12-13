import "server-only";
import { priorityFor, type Priority } from "./priority";
import { recurrenceFor, type Link, type Recurrence } from "./related";
import { clockFor, type Clock } from "./rules";
import { affectedBatches, type AffectedBatch } from "./scope";
import { siteToday } from "./site";
import type { Deviation, Site } from "./site/types";

export type Assessment = { clock: Clock; affected: AffectedBatch[]; recurrence: Recurrence; priority: Priority };

// Everything the priority rule reads for one deviation, from the site's
// records and the stored related-deviation links.
export function assess(site: Site, deviation: Deviation, links: Map<string, Link[]>): Assessment {
  const clock = clockFor(deviation, siteToday());
  const affected = affectedBatches(site, deviation);
  const sharedLot = affected.filter((a) => a.reasons.some((r) => r.startsWith("Same ")));
  const recurrence = recurrenceFor(site, deviation, links);
  const priority = priorityFor({
    classification: deviation.classification,
    daysLeft: clock.daysLeft,
    exposedBatches: sharedLot.length,
    releasedExposed: sharedLot.filter((a) => a.batch.status === "Released").length,
    relatedPast: recurrence.past.length,
    earlierFixFailed: recurrence.earlierFixFailed,
  });
  return { clock, affected, recurrence, priority };
}

const ORDER = { High: 0, Medium: 1, Low: 2 };

// Yours: a deviation you own, or one waiting for your approval.
export const isMine = (d: Deviation, personId: string) =>
  d.owner === personId || (d.state === "Awaiting QA approval" && d.approver === personId);

// The queue: every open deviation. Yours come first; within each group, by
// priority, then by time left.
export function queueFor(site: Site, links: Map<string, Link[]>, personId: string): ({ d: Deviation; mine: boolean } & Assessment)[] {
  return site.deviations
    .filter((d) => d.state !== "Closed")
    .map((d) => ({ d, mine: isMine(d, personId), ...assess(site, d, links) }))
    .sort(
      (a, b) =>
        Number(b.mine) - Number(a.mine) || ORDER[a.priority.level] - ORDER[b.priority.level] || a.clock.daysLeft - b.clock.daysLeft || a.d.id.localeCompare(b.d.id),
    );
}
