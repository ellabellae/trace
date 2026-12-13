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
