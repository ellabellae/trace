// The right panel: the SOP section that governs the step where the deviation
// occurred, and what to do next on the current step. Rules over the site's
// records and the related past deviations. No AI.
import type { Evidence } from "./gather";
import type { Recurrence } from "./related";
import type { AffectedBatch } from "./scope";
import type { Deviation, Site, Sop, StepKey } from "./site/types";
import { sentences, stepsFor } from "./steps";

export type Governing = { sop: Sop; section: Sop["sections"][number]; stepName: string | null };

const words = (text: string) => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);

// The SOP for the batch record step the deviation was raised at (or, for a
// deviation raised against equipment only, the step that equipment is used
// in), and the section of it that shares most words with the description.
export function governingSection(site: Site, deviation: Deviation, evidence: Evidence): Governing | null {
  const step =
    evidence.step ??
    site.batch_records.flatMap((b) => b.document.steps).find((s) => s.equipment === deviation.equipment_id) ??
    null;
  const sop = site.sops.find((s) => s.id === step?.sop);
  if (!sop || sop.sections.length === 0) return null;
  const described = words(deviation.description);
  const score = (s: Sop["sections"][number]) => [...words(`${s.heading} ${s.text}`)].filter((w) => described.has(w)).length;
  const section = [...sop.sections].sort((a, b) => score(b) - score(a))[0];
  return { sop, section, stepName: step?.name ?? null };
}

export type NextAction = { text: string; from: string }; // from: where the suggestion comes from

const firstSentence = (text: string | null | undefined) => sentences(text ?? "")[0] ?? "";

export function nextActions(
  step: StepKey,
  ctx: { deviation: Deviation; evidence: Evidence; affected: AffectedBatch[]; recurrence: Recurrence; governing: Governing | null; openChallenges: number },
): NextAction[] {
  const { evidence, affected, recurrence, governing } = ctx;
  const past = recurrence.past.map((d) => ({ d, steps: stepsFor(d) }));
  const actions: NextAction[] = [];
  const sop = governing ? `${governing.sop.id} ${governing.section.number}` : null;

  if (step === "contain") {
    if (governing) actions.push({ text: `Check what was done against the SOP: ${governing.section.text}`, from: sop! });
    const before = past.find((p) => p.steps.contain.note);
    if (before) actions.push({ text: `Last time this was contained like this: “${firstSentence(before.steps.contain.note)}”`, from: before.d.id });
  }

  if (step === "cause") {
    for (const gap of evidence.gaps.slice(0, 3)) actions.push({ text: `Look into this before settling on a cause: ${gap.what}`, from: gap.recordNumber });
    if (past.length) {
      const counts = new Map<string, number>();
      for (const p of past) if (p.steps.cause.cause_type) counts.set(p.steps.cause.cause_type, (counts.get(p.steps.cause.cause_type) ?? 0) + 1);
      const summary = [...counts].sort((a, b) => b[1] - a[1]).map(([type, n]) => `${type.toLowerCase()} (${n})`).join(", ");
      if (summary) actions.push({ text: `Related past deviations were closed on: ${summary}. A cause that explains all of them is stronger than a new one for each.`, from: past.map((p) => p.d.id).join(", ") });
      const person = counts.get("Operator error") ?? 0;
      if (person >= 2) actions.push({ text: `It has come back after being closed as operator error ${person} times. Rule out equipment, material and procedure before recording that again.`, from: "Related past deviations" });
    }
  }

  if (step === "other_batches") {
    const lot = affected.filter((a) => a.reasons.some((r) => r.startsWith("Same ")));
    const released = lot.filter((a) => a.batch.status === "Released");
    if (affected.length === 0) actions.push({ text: "No other batch shares a material lot or ran next to this one on the equipment. Record that the check found none.", from: "Batch records" });
    else actions.push({ text: `Record the outcome for each of the ${affected.length} batches listed in this step${released.length ? `; ${released.length} that share a material lot ${released.length === 1 ? "is" : "are"} already released` : ""}.`, from: "Batch records" });
    const before = past.find((p) => /this batch only/i.test(p.steps.other_batches.note ?? ""));
    if (before) actions.push({ text: `Last time the assessment covered one batch only, and the problem came back.`, from: before.d.id });
  }

  if (step === "correction") {
    const before = past.find((p) => p.steps.correction.note);
    if (before) actions.push({ text: `Last time the correction was: “${firstSentence(before.steps.correction.note)}” It came back, so the same correction alone is unlikely to hold.`, from: before.d.id });
    const withCapa = past.find((p) => p.d.capa);
    if (withCapa) actions.push({ text: `${withCapa.d.capa!.id} was opened after ${withCapa.d.id} and the problem came back. Recommend a CAPA and say why the earlier one did not hold.`, from: withCapa.d.capa!.id });
    else if (past.length) actions.push({ text: `This is occurrence ${past.length + 1} and no CAPA has been opened. Consider recommending one.`, from: "Related past deviations" });
  }

  if (step === "qa_approval") {
    if (ctx.openChallenges) actions.push({ text: `Answer the ${ctx.openChallenges === 1 ? "open challenge" : `${ctx.openChallenges} open challenges`} from the Evaluator with evidence or a recorded disagreement.`, from: "Evaluator" });
    else actions.push({ text: "Send the investigation for QA approval. A QA approver who does not own it signs it off.", from: "21 CFR 211.192" });
  }
  return actions;
}
