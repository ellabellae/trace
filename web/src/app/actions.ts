"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { gapActions, historyFor, logAction } from "@/lib/action-log";
import { runChallenge } from "@/lib/challenge";
import { answerChallenge, challengesFor, gateBlock, replaceUnanswered } from "@/lib/challenge-store";
import { gatherEvidence } from "@/lib/gather";
import { approvalBlock, canWrite } from "@/lib/rules";
import { currentSeat, SEAT_COOKIE } from "@/lib/seat";
import { getSite, saveSectionText, siteTodayDate, updateDeviation } from "@/lib/site";
import type { SectionKey } from "@/lib/site/types";

export async function switchSeat(formData: FormData) {
  const seat = formData.get("seat") === "qa" ? "qa" : "investigator";
  (await cookies()).set(SEAT_COOKIE, seat, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 30 });
  revalidatePath("/", "layout");
}

// --- Actions on an investigation -----------------------------------------
// Each one re-checks the seat on the server: a server action can be called
// directly, so the page hiding a button is not a permission.


const WRITABLE: SectionKey[] = ["root_cause_and_correction", "capa_decision"];

async function writer(deviationId: string) {
  const [{ seat, person }, site] = await Promise.all([currentSeat(), getSite()]);
  const deviation = site.deviations.find((d) => d.id === deviationId);
  if (!deviation) throw new Error("No such deviation");
  if (!canWrite(deviation, seat, person)) throw new Error("Only the investigator who owns this investigation can change it");
  return { seat, person, site, deviation };
}

export type SaveState = { savedAt: string | null };

export async function saveSection(_: SaveState, formData: FormData): Promise<SaveState> {
  const deviationId = String(formData.get("deviation_id"));
  const section = String(formData.get("section")) as SectionKey;
  const text = String(formData.get("text") ?? "").trim();
  if (!WRITABLE.includes(section)) throw new Error("Trace fills this section");
  const { seat, person, deviation } = await writer(deviationId);
  // Writing is what starts an investigation; there is no separate button.
  const starts = deviation.state === "Open" && text !== "";
  await saveSectionText(deviationId, section, text || null, starts ? "Investigating" : undefined);
  await logAction({ seat, personId: person.id, action: "section_saved", deviationId, target: section });
  revalidatePath(`/deviations/${deviationId}`);
  revalidatePath("/");
  return { savedAt: new Date().toISOString() };
}

async function actOnGap(formData: FormData, action: "request_raised" | "gap_recorded_as_finding") {
  const deviationId = String(formData.get("deviation_id"));
  const gapKey = String(formData.get("gap_key"));
  const { seat, person, site, deviation } = await writer(deviationId);
  const gap = gatherEvidence(site, deviation).gaps.find((g) => g.key === gapKey);
  if (!gap) throw new Error("That record is no longer missing");
  if ((await gapActions(deviationId)).has(gapKey)) return; // already handled
  await logAction({
    seat,
    personId: person.id,
    action,
    deviationId,
    target: gapKey,
    detail: {
      what: gap.what,
      owner: gap.owner ? `${gap.owner.name}, ${gap.owner.role}` : "not identified",
      ...(action === "request_raised" ? { request: String(formData.get("request") ?? gap.request).trim() || gap.request } : {}),
    },
  });
  revalidatePath(`/deviations/${deviationId}`);
}

export async function raiseRequest(formData: FormData) {
  await actOnGap(formData, "request_raised");
}

export async function recordGapAsFinding(formData: FormData) {
  await actOnGap(formData, "gap_recorded_as_finding");
}

// --- Challenge, the gate and QA approval ---------------------------------

export type ChallengeState = { error: string | null; note: string | null };

export async function challengeDraft(_: ChallengeState, formData: FormData): Promise<ChallengeState> {
  const deviationId = String(formData.get("deviation_id"));
  const { seat, person, site, deviation } = await writer(deviationId);
  if (!deviation.sections.root_cause_and_correction) {
    return { error: "Write the root cause and correction first, so there is a draft to challenge.", note: null };
  }
  const run = await runChallenge(site, deviation);
  if (!run.ok) return { error: run.error, note: null };
  await replaceUnanswered(deviationId, run.challenges);
  await updateDeviation(deviationId, { state: "Challenged" });
  await logAction({
    seat,
    personId: person.id,
    action: "challenge_run",
    deviationId,
    target: deviationId,
    detail: { precedents: String(run.precedents), challenges: String(run.challenges.length), dropped: String(run.dropped) },
  });
  revalidatePath(`/deviations/${deviationId}`);
  revalidatePath("/");
  return {
    error: null,
    note: run.challenges.length
      ? null
      : `Trace compared the draft with ${run.precedents} precedents and found nothing to challenge.`,
  };
}

export async function answerChallengeAction(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const id = Number(formData.get("challenge_id"));
  const answer = String(formData.get("answer") ?? "").trim();
  const type = formData.get("answer_type") === "disagreement" ? "disagreement" : "evidence";
  const { seat, person } = await writer(deviationId);
  if (!answer) return; // the form requires text; this guards a direct call
  await answerChallenge(id, deviationId, answer, type);
  await logAction({ seat, personId: person.id, action: `challenge_answered_with_${type}`, deviationId, target: `challenge:${id}`, detail: { answer } });
  revalidatePath(`/deviations/${deviationId}`);
}

export async function submitForApproval(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const { seat, person } = await writer(deviationId);
  const [history, challenges] = await Promise.all([historyFor(deviationId), challengesFor(deviationId)]);
  const block = gateBlock(history.some((h) => h.action === "challenge_run"), challenges);
  if (block) throw new Error(block);
  await updateDeviation(deviationId, { state: "Awaiting QA approval" });
  await logAction({ seat, personId: person.id, action: "submitted_for_qa_approval", deviationId, target: deviationId });
  revalidatePath(`/deviations/${deviationId}`);
  revalidatePath("/");
}

async function approver(deviationId: string) {
  const [{ seat, person }, site] = await Promise.all([currentSeat(), getSite()]);
  const deviation = site.deviations.find((d) => d.id === deviationId);
  if (!deviation) throw new Error("No such deviation");
  const block = seat === "qa" ? approvalBlock(deviation, person) : "Only the QA approver's seat can approve or return an investigation.";
  if (block) throw new Error(block);
  return { seat, person, deviation };
}

export async function approveInvestigation(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const chosen = String(formData.get("classification"));
  const classification = (["minor", "major", "critical"] as const).find((c) => c === chosen);
  if (!classification) throw new Error("Choose a classification");
  const { seat, person } = await approver(deviationId);
  await updateDeviation(deviationId, {
    state: "Closed",
    classification,
    approver: person.id,
    closed_at: siteTodayDate(),
  });
  await logAction({ seat, personId: person.id, action: "investigation_approved", deviationId, target: deviationId, detail: { classification } });
  revalidatePath(`/deviations/${deviationId}`);
  revalidatePath("/");
}

export async function returnInvestigation(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return;
  const { seat, person } = await approver(deviationId);
  await updateDeviation(deviationId, { state: "Investigating" });
  await logAction({ seat, personId: person.id, action: "investigation_returned", deviationId, target: deviationId, detail: { reason } });
  revalidatePath(`/deviations/${deviationId}`);
  revalidatePath("/");
}
