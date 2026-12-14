// The first two of the QA reviewer's three checks, answered from the records
// and not from the operator's write-up. Also given to the evaluator as context.
import { batchesForCause, causeLabel, needsOtherBatches, type CauseType } from "./cause";
import { siteTime } from "./format";
import { linkedBy } from "./linked";
import type { AffectedBatch } from "./scope";
import type { Deviation } from "./site/types";
import { stagesFor } from "./stages";

export type Review = {
  immediateAction: string | null;
  investigation: string | null;
  assessmentSummary: string;
  // Check 1: the batches sharing a lot or equipment, and whether the operator flagged each.
  // listed: whether the operator's cause type brought the batch up for them to flag.
  causeType: CauseType | null;
  batches: { id: string; status: string; released: boolean; sharesLot: boolean; reasons: string[]; listed: boolean; flagged: boolean; assessed: boolean }[];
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
    linkedBy: string[]; // the strongest records it shares with this deviation
  }[];
};

const DAY = 24 * 60 * 60 * 1000;

// past: the earlier deviations counted as the same recurring problem, the
// same ones the pattern line counts (lib/review-data.ts). shared: the records
// each shares with this one.
export function reviewFor(deviation: Deviation, affected: AffectedBatch[], past: Deviation[], shared: Map<string, string[]> = new Map()): Review {
  const stages = stagesFor(deviation);
  const flagged = new Set(stages.assessed?.flagged ?? []);
  const causeType = stages.investigated?.causeType ?? null;
  const listed = new Set(stages.assessed?.listed ?? batchesForCause(affected, causeType).map((a) => a.batch.id));
  // Assessed: the operator was shown the batch and confirmed the list, or the
  // write-up names it (an investigation recorded before Trace has no list).
  const written = `${stages.assessed?.note ?? ""} ${stages.investigated?.text ?? ""}`;
  const batches = affected.map((a) => ({
    id: a.batch.id,
    status: a.batch.status,
    released: a.batch.status === "Released",
    sharesLot: a.reasons.some((r) => r.startsWith("Same ")),
    reasons: a.reasons,
    listed: listed.has(a.batch.id),
    flagged: flagged.has(a.batch.id),
    assessed: (Boolean(stages.assessed?.listed) && listed.has(a.batch.id)) || flagged.has(a.batch.id) || written.includes(a.batch.id),
  }));
  // Oldest first, so each one can point at whichever came next; the deviation
  // under review ends the chain.
  const chain = [...past].sort((a, b) => a.raised_at.localeCompare(b.raised_at));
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
      linkedBy: linkedBy(shared.get(d.id) ?? []),
      capa: d.capa ? `${d.capa.id}: ${d.capa.action} (effectiveness check: ${d.capa.effectiveness_check?.result ?? "not recorded"}).` : null,
      cameBack: { id: next.id, days: Math.round((siteTime(next.raised_at).getTime() - siteTime(d.raised_at).getTime()) / DAY) },
    };
  });
  const assessmentSummary = stages.assessed?.note
    ? stages.assessed.note
    : !stages.assessed
      ? "The operator has not assessed the other batches."
      : causeType && !needsOtherBatches(causeType)
        ? `The operator recorded the cause type as ${causeLabel(causeType).toLowerCase()}, so Trace did not ask them about other batches.`
        : `${causeType ? `The operator recorded the cause type as ${causeLabel(causeType).toLowerCase()}. ` : ""}Trace listed ${listed.size} of the ${batches.length} batches for them; they flagged ${flagged.size ? [...flagged].join(", ") : "none"}.`;
  return { immediateAction: stages.immediateAction, investigation: stages.investigated?.text ?? null, assessmentSummary, causeType, batches, before: before.reverse() };
}
