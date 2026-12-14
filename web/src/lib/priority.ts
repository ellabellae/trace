// Priority of an open deviation: a visible rule, not a model. The rule is the
// default in docs/plan.md; the reasons are shown beside the result.
import type { Classification } from "./site/types.ts";

export type PriorityLevel = "High" | "Medium" | "Low";

export type PriorityInputs = {
  classification: Classification | null;
  daysLeft: number; // on the 30-day clock
  exposedBatches: number; // other batches sharing a material lot with this one
  releasedExposed: number; // of those, already released
  relatedPast: number; // related past deviations
  earlierFixFailed: boolean; // one of them had a CAPA, and the problem came back
};

export type Priority = { level: PriorityLevel; reasons: string[]; inputs: PriorityInputs };

export const DAYS_SOON = 10;
export const DAYS_URGENT = 5;
export const MANY_RELATED = 3;

export function priorityFor(inputs: PriorityInputs): Priority {
  const { classification, daysLeft, exposedBatches, releasedExposed, relatedPast, earlierFixFailed } = inputs;
  const n = (count: number, one: string, many = one + "s") => `${count} ${count === 1 ? one : many}`;
  // Each input, in words, and whether it is raised.
  const exposure = exposedBatches > 0;
  const recurrence = relatedPast > 0 || earlierFixFailed;
  const time = daysLeft <= DAYS_SOON;
  const reasons = [
    `Severity: ${classification ?? "not yet classified"}`,
    exposure
      ? `${n(exposedBatches, "other batch", "other batches")} ${exposedBatches === 1 ? "shares" : "share"} a material lot${releasedExposed ? `, ${releasedExposed} already released` : ""}`
      : "No other batch shares a material lot",
    recurrence
      ? `${n(relatedPast, "related past deviation")}${earlierFixFailed ? ", and an earlier escalation did not stop it" : ""}`
      : "No related past deviation",
    daysLeft < 0 ? `${n(-daysLeft, "day")} overdue` : `${n(daysLeft, "day")} left of 30`,
  ];

  let level: PriorityLevel = "Medium";
  if (
    classification === "critical" ||
    (classification === "major" && (exposure || recurrence || time)) ||
    relatedPast >= MANY_RELATED ||
    daysLeft <= DAYS_URGENT
  ) {
    level = "High";
  } else if (classification === "minor" && !exposure && !recurrence && !time) {
    level = "Low";
  }
  return { level, reasons, inputs };
}
