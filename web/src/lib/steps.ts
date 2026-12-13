// The five steps of working a deviation, and how a deviation's status is
// shown. Pure functions, tested with `npm test`.
import type { Deviation, Step, StepKey, Steps } from "./site/types.ts";
import { STEP_KEYS } from "./site/types.ts";

export const STEP_TITLE: Record<StepKey, string> = {
  contain: "Contain",
  cause: "Find the cause",
  other_batches: "Check other batches",
  correction: "Correction",
  qa_approval: "QA approval",
};

export const STEP_HELP: Record<StepKey, string> = {
  contain: "What was done to the affected batch or equipment straight away.",
  cause: "The root cause, and the evidence for it.",
  other_batches: "The outcome for each batch that shares a lot or equipment. Required by 21 CFR 211.192.",
  correction: "The fix for this instance.",
  qa_approval: "A named sign-off by a QA approver who is not the owner. Required by 21 CFR 211.192.",
};

// The site records a cause category on each closed deviation. The CAPA tab
// reads "Operator error" as a person cause.
export const CAUSE_TYPES = ["Operator error", "Equipment", "Material", "Procedure", "Environment", "Unknown"] as const;

export type Status = "Unassigned" | "Investigating" | "Awaiting QA approval" | "Closed";

// The database keeps the older state names. A deviation nobody owns shows as
// Unassigned; "Open" with an owner and "Challenged" both show as Investigating.
export function statusOf(d: Pick<Deviation, "state" | "owner">): Status {
  if (d.state === "Closed" || d.state === "Awaiting QA approval") return d.state;
  return d.owner ? "Investigating" : "Unassigned";
}

// Split after sentence punctuation followed by a space, so "0.47%" stays whole.
export const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" ") || null;

// The steps as stored, or, where the deviation predates the steps, read out
// of the five sections the site wrote: the first sentence of "root cause and
// correction" is the cause and the rest is the correction.
export function stepsFor(d: Deviation): Steps {
  const closed = d.state === "Closed";
  const s = d.sections ?? {};
  const rootCause = sentences(s.root_cause_and_correction ?? "");
  const fromSections: Record<StepKey, string | null> = {
    contain: s.event_and_containment ?? null,
    cause: join(rootCause[0], s.occurred_before),
    other_batches: s.impact_and_classification ?? null,
    correction: join(rootCause.slice(1).join(" "), s.capa_decision),
    qa_approval: null,
  };
  const derived = (key: StepKey): Step => {
    if (key === "qa_approval") {
      return { owner: closed ? d.approver : null, status: closed ? "Done" : d.state === "Awaiting QA approval" ? "In progress" : "Not started", note: null, at: d.closed_at };
    }
    const note = fromSections[key];
    return {
      owner: d.owner,
      status: closed ? "Done" : note ? "In progress" : "Not started",
      note,
      at: closed ? d.closed_at : null,
      ...(key === "cause" ? { cause_type: d.stated_root_cause_category } : {}),
    };
  };
  return Object.fromEntries(STEP_KEYS.map((k) => [k, d.steps?.[k] ?? derived(k)])) as Steps;
}

// The first step that is not done: where the investigation stands.
export function currentStep(steps: Steps): StepKey {
  return STEP_KEYS.find((k) => steps[k].status !== "Done") ?? "qa_approval";
}

export const investigatorStepsDone = (steps: Steps) =>
  (["contain", "cause", "other_batches", "correction"] as const).every((k) => steps[k].status === "Done");
