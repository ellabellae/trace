// The first two of the QA reviewer's three checks, answered from the records
// and not from the operator's write-up. Also given to the evaluator as context.
import { siteTime } from "./format";
import type { Recurrence } from "./related";
import type { AffectedBatch } from "./scope";
import type { Deviation } from "./site/types";
import { stagesFor } from "./stages";

export type Review = {
  immediateAction: string | null;
  investigation: string | null;
  assessmentSummary: string;
  // Check 1: the batches sharing a lot or equipment, and whether the operator flagged each.
  batches: { id: string; status: string; released: boolean; sharesLot: boolean; reasons: string[]; flagged: boolean }[];
  // Check 2: related past deviations, the cause each time, and whether it came back.
  before: {
    id: string;
    title: string;
    raised: string;
    causeType: string | null;
    cause: string | null;
    correction: string | null;
    capa: string | null;
    cameBack: { id: string; days: number } | null;
  }[];
};

const DAY = 24 * 60 * 60 * 1000;

export function reviewFor(deviation: Deviation, affected: AffectedBatch[], recurrence: Recurrence): Review {
  const stages = stagesFor(deviation);
  const flagged = new Set(stages.assessed?.flagged ?? []);
  const batches = affected.map((a) => ({
    id: a.batch.id,
    status: a.batch.status,
    released: a.batch.status === "Released",
    sharesLot: a.reasons.some((r) => r.startsWith("Same ")),
    reasons: a.reasons,
    flagged: flagged.has(a.batch.id),
  }));
  // Oldest first, so each one can point at whichever came next; the deviation
  // under review ends the chain.
  const chain = [...recurrence.past].reverse();
  const before = chain.map((d, i) => {
    const s = stagesFor(d);
    const next = chain[i + 1] ?? deviation;
    return {
      id: d.id,
      title: d.title ?? d.id,
      raised: d.raised_at.slice(0, 10),
      causeType: d.stated_root_cause_category,
      cause: s.cause,
      correction: s.correction,
      capa: d.capa ? `${d.capa.id}: ${d.capa.action} (effectiveness check: ${d.capa.effectiveness_check?.result ?? "not recorded"}).` : null,
      cameBack: { id: next.id, days: Math.round((siteTime(next.raised_at).getTime() - siteTime(d.raised_at).getTime()) / DAY) },
    };
  });
  const assessmentSummary = !stages.assessed
    ? "The operator has not assessed the other batches."
    : stages.assessed.note
      ? stages.assessed.note
      : flagged.size
        ? `The operator confirmed the ${batches.length} batches listed and flagged ${[...flagged].join(", ")}.`
        : `The operator confirmed the ${batches.length} batches listed and flagged none.`;
  return { immediateAction: stages.immediateAction, investigation: stages.investigated?.text ?? null, assessmentSummary, batches, before: before.reverse() };
}
