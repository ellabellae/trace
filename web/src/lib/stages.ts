// The four stages of a deviation (Raised, Assessed, Investigated, QA
// approved) and how its status is shown. Pure functions, tested with `npm test`.
import type { CauseType } from "./cause.ts";
import type { Deviation } from "./site/types.ts";

export type Status = "Unassigned" | "Investigating" | "Returned by QA" | "Awaiting QA approval" | "Closed";

// The database keeps the older state names. A deviation nobody owns shows as
// Unassigned; "Open" with an owner and "Challenged" both show as Investigating.
// One that QA sent back shows as Returned by QA until the operator resubmits.
export function statusOf(d: Pick<Deviation, "state" | "owner"> & Partial<Pick<Deviation, "steps">>): Status {
  if (d.state === "Closed" || d.state === "Awaiting QA approval") return d.state;
  if (!d.owner) return "Unassigned";
  return returnedByQa(d) ? "Returned by QA" : "Investigating";
}

// True from a return by QA until the investigation is submitted again.
export function returnedByQa(d: Partial<Pick<Deviation, "steps">>): boolean {
  const last = d.steps?.returns?.at(-1);
  return Boolean(last && last.at > (d.steps?.investigated?.at ?? ""));
}

// Split after sentence punctuation followed by a space, so "0.47%" stays whole.
export const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

export type Mark = { by: string | null; at: string | null }; // at is null where the record holds no date

export type StageView = {
  immediateAction: string | null; // already in the record when it was raised
  assessed: (Mark & { flagged: string[]; listed?: string[]; note: string | null }) | null;
  investigated: (Mark & { text: string; cause?: string; correction?: string; causeType?: CauseType }) | null;
  cause: string | null; // as the operator wrote it, or the first sentence of an older investigation
  correction: string | null; // as written, or the rest
  returns: { by: string; at: string; note: string | null; challenges: number[]; questions?: { text: string; label: string; href: string }[] }[];
  approved: Mark | null;
};

type OldStep = { owner?: string | null; status?: string; note?: string | null; at?: string | null };

// Where a deviation stands, from what the app wrote, or, for deviations the
// site recorded before Trace (closed, or already written up and awaiting QA),
// from the sections recorded at the time. Historical
// stages carry no date because the records hold none.
export function stagesFor(d: Deviation): StageView {
  const closed = d.state === "Closed";
  const stored = d.steps ?? {};
  const sections = d.sections ?? {};
  const old = stored as Record<string, OldStep | undefined>; // the five-step shape the app wrote before

  let assessed: StageView["assessed"] = null;
  if (stored.assessed) assessed = { ...stored.assessed, note: null };
  else if (old.other_batches?.status === "Done") assessed = { by: old.other_batches.owner ?? d.owner, at: old.other_batches.at ?? null, flagged: [], note: old.other_batches.note ?? null };
  else if (closed || sections.impact_and_classification) assessed = { by: d.owner, at: null, flagged: [], note: sections.impact_and_classification ?? null };

  let investigated: StageView["investigated"] = null;
  if (stored.investigated) investigated = stored.investigated;
  else if (old.cause?.status === "Done" && old.correction?.status === "Done") {
    investigated = { by: old.correction.owner ?? d.owner, at: old.correction.at ?? null, text: [old.cause.note, old.correction.note].filter(Boolean).join(" ") };
  } else if (sections.root_cause_and_correction) investigated = { by: d.owner, at: null, text: sections.root_cause_and_correction };

  const parts = sentences(investigated?.text ?? "");
  return {
    immediateAction: sections.event_and_containment ?? null,
    assessed,
    investigated,
    cause: investigated?.cause ?? parts[0] ?? null,
    correction: investigated?.cause ? (investigated.correction ?? null) : parts.slice(1).join(" ") || null,
    returns: stored.returns ?? [],
    approved: closed ? { by: stored.approved?.by ?? d.approver, at: stored.approved?.at ?? d.closed_at } : null,
  };
}
