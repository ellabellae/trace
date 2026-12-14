"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAction } from "@/lib/action-log";
import { sendChallenges } from "@/lib/challenge-store";
import { db } from "@/lib/db";
import { ensureEvaluation } from "@/lib/evaluator";
import { isCauseType } from "@/lib/cause";
import { assess } from "@/lib/queue";
import { earlierForOpen } from "@/lib/pattern-store";
import { reviewData } from "@/lib/review-data";
import { approvalBlock, canAssign, canWork, roleOf } from "@/lib/rules";
import { PERSON_COOKIE, requireSession, type Session } from "@/lib/session";
import { canTrace, ensureTrace, traceEarlier, traceRecords } from "@/lib/trace";
import { resetDemo } from "@/lib/reset";
import { getSite, mergeStages, openCapa, siteTodayDate, updateDeviation } from "@/lib/site";
import type { Deviation, Site } from "@/lib/site/types";

// --- Sign-in --------------------------------------------------------------

export async function signIn(formData: FormData) {
  const id = String(formData.get("person_id"));
  const person = (await getSite()).people.find((p) => p.id === id);
  if (!person || !roleOf(person)) throw new Error("That person does not use Trace");
  (await cookies()).set(PERSON_COOKIE, id, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 30 });
  redirect("/deviations");
}

export async function signOut() {
  (await cookies()).delete(PERSON_COOKIE);
  redirect("/sign-in");
}

// --- Actions on an investigation -------------------------------------------
// Each one checks again on the server who is signed in and what they may do:
// a server action can be called directly, so a hidden button is not a rule.

async function load(deviationId: string): Promise<{ session: Session; site: Site; deviation: Deviation }> {
  const [session, site] = await Promise.all([requireSession(), getSite()]);
  const deviation = site.deviations.find((d) => d.id === deviationId);
  if (!deviation) throw new Error("No such deviation");
  return { session, site, deviation };
}

async function worker(deviationId: string) {
  const loaded = await load(deviationId);
  if (!canWork(loaded.deviation, loaded.session.person)) throw new Error("Only the owner of this investigation can change it");
  return loaded;
}

function refresh(deviationId: string) {
  revalidatePath(`/deviations/${deviationId}`);
  revalidatePath("/deviations", "layout");
  revalidatePath("/library");
}

export async function assignToMe(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const { session, deviation } = await load(deviationId);
  if (!canAssign(deviation, session.person)) throw new Error("This deviation cannot be assigned to you");
  await updateDeviation(deviationId, { owner: session.person.id, state: "Investigating" });
  await logAction({ seat: session.role, personId: session.person.id, action: "assigned_to_self", deviationId, target: deviationId });
  refresh(deviationId);
}

// The operator's draft, saved as they type. It is not a submission: the state
// does not change and nothing is logged. Returns true once stored.
export async function saveDraft(formData: FormData): Promise<boolean> {
  const deviationId = String(formData.get("deviation_id"));
  const causeType = String(formData.get("cause_type") ?? "");
  await worker(deviationId);
  const draft = {
    cause: String(formData.get("cause") ?? ""),
    correction: String(formData.get("correction") ?? ""),
    causeType: isCauseType(causeType) ? causeType : null,
    at: new Date().toISOString(),
  };
  await mergeStages(deviationId, { draft });
  return true;
}

// Investigated: the operator's cause and correction, with the type of cause.
// Saving it sends the investigation to QA.
export async function saveCause(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const cause = String(formData.get("cause") ?? "").trim();
  const correction = String(formData.get("correction") ?? "").trim();
  const causeType = String(formData.get("cause_type") ?? "");
  if (!cause || !correction || !isCauseType(causeType)) return; // the form requires all three; this guards a direct call
  const text = `${cause}\n${correction}`;
  const { session } = await worker(deviationId);
  const at = new Date().toISOString();
  // assessed: the operator no longer lists other batches; QA sees them in the review. draft: submitted.
  await mergeStages(deviationId, { investigated: { by: session.person.id, at, text, cause, correction, causeType } }, ["assessed", "draft"]);
  await updateDeviation(deviationId, { state: "Awaiting QA approval" });
  await logAction({
    seat: session.role,
    personId: session.person.id,
    action: "investigated",
    deviationId,
    target: deviationId,
    detail: { cause_type: causeType },
  });
  refresh(deviationId);
}

// Edit: the owner takes a submitted investigation back from QA to change it.
// What they wrote stays in the form; submitting sends it to QA again.
export async function editInvestigation(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const { session, deviation } = await load(deviationId);
  if (deviation.state !== "Awaiting QA approval" || deviation.owner !== session.person.id) throw new Error("Only the owner can edit a submitted investigation");
  await updateDeviation(deviationId, { state: "Investigating" });
  await logAction({ seat: session.role, personId: session.person.id, action: "submission_withdrawn", deviationId, target: deviationId });
  refresh(deviationId);
}

async function reviewer(deviationId: string) {
  const loaded = await load(deviationId);
  const block = approvalBlock(loaded.deviation, loaded.session.person);
  if (block) throw new Error(block);
  return loaded;
}

// From Trace: a deviation of the same kind that was filed on its own joins
// this deviation's problem group. The group it had before is kept on this
// deviation, so the demo reset can put it back.
export async function addToGroup(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const otherId = String(formData.get("other_id"));
  const { session, site, deviation } = await worker(deviationId);
  const other = site.deviations.find((d) => d.id === otherId);
  if (!other || !deviation.problem_group || !(deviation.steps?.trace?.filed_separately ?? []).includes(otherId)) throw new Error("Trace did not offer that deviation");
  if (other.problem_group === deviation.problem_group) return;
  const sql = db();
  const grouped = [...(deviation.steps?.grouped ?? []), { id: otherId, from: other.problem_group ?? null }];
  await sql.begin(async (tx) => {
    await tx`update deviations set problem_group = ${deviation.problem_group!} where id = ${otherId}`;
    await tx`update deviations set steps = coalesce(steps, '{}'::jsonb) || ${tx.json({ grouped })} where id = ${deviationId}`;
  });
  await logAction({ seat: session.role, personId: session.person.id, action: "added_to_group", deviationId, target: otherId, detail: { group: deviation.problem_group } });
  refresh(deviationId);
}

// The reviewer's one call: approve, return, or approve and escalate.
export async function decideInvestigation(formData: FormData) {
  const decision = String(formData.get("decision"));
  if (decision === "return") return returnInvestigation(formData);
  if (decision !== "approve" && decision !== "escalate") return; // the form requires a choice
  const deviationId = String(formData.get("deviation_id"));
  const { session, deviation } = await reviewer(deviationId);
  if (decision === "escalate") {
    // Escalating opens a CAPA for the wider fix. The investigation itself is
    // approved: the CAPA carries what is left to do.
    const action = String(formData.get("reason") ?? "").trim();
    if (!action) return; // the form requires it
    if (deviation.capa) throw new Error("This deviation is already escalated");
    const capaId = await openCapa(deviationId, { action, opened_on: siteTodayDate(), effectiveness_check: null, opened_by: session.person.id });
    if (!capaId) throw new Error("This deviation is already escalated");
    await logAction({ seat: session.role, personId: session.person.id, action: "capa_opened", deviationId, target: capaId, detail: { action } });
  }
  await mergeStages(deviationId, { approved: { by: session.person.id, at: new Date().toISOString() } });
  await updateDeviation(deviationId, { state: "Closed", approver: session.person.id, closed_at: siteTodayDate() });
  await logAction({ seat: session.role, personId: session.person.id, action: "investigation_approved", deviationId, target: deviationId });
  refresh(deviationId);
  redirect(`/library/${deviationId}`);
}

// The FDA check. It never runs by itself: only when the QA reviewer presses
// "Check FDA findings". The result is kept on the deviation, so opening it
// again does not re-run. Returns an error message, or null.
export async function checkFdaFindings(_previous: string | null, formData: FormData): Promise<string | null> {
  const deviationId = String(formData.get("deviation_id"));
  const { site, deviation } = await reviewer(deviationId);
  const { review } = await reviewData(site, deviation, assess(site, deviation, await earlierForOpen()).affected);
  const error = await ensureEvaluation(site, deviation, review);
  if (!error) refresh(deviationId);
  return error;
}

// Trace: reads the site's records for what the earlier occurrences share. It
// changes nothing in the investigation, so anyone signed in can run it on an
// open deviation; it runs once and the result is kept. The run is three
// calls, so the screen can tick each step when its own work has returned.
async function traceable(deviationId: string) {
  const loaded = await load(deviationId);
  if (loaded.deviation.state === "Closed") throw new Error("This deviation is closed");
  return loaded;
}

// Step 1: the earlier related deviations. Returns how many.
export async function traceStepEarlier(deviationId: string): Promise<number> {
  await traceable(deviationId);
  return traceEarlier(deviationId);
}

// Step 2: the records the model will be given (trace_context). Returns what was read.
export async function traceStepRecords(deviationId: string): Promise<{ batches: number; work_orders: number }> {
  await traceable(deviationId);
  if (!(await canTrace(deviationId))) throw new Error("This deviation has not occurred often enough to trace");
  const { batches, work_orders } = await traceRecords(deviationId);
  return { batches, work_orders };
}

// Step 3: Claude reads them; the result is saved. Returns an error message, or null.
export async function traceStepAsk(deviationId: string): Promise<string | null> {
  const { session } = await traceable(deviationId);
  const error = await ensureTrace(deviationId, { id: session.person.id, role: session.role });
  if (!error) refresh(deviationId);
  return error;
}

// Return: the findings the reviewer ticked go back to the operator, with a note if any.
// The FDA check's result stays on the deviation either way.
async function returnInvestigation(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const note = String(formData.get("reason") ?? "").trim() || null;
  const ticked = formData.getAll("challenge").map(Number).filter(Number.isInteger);
  if (!note && ticked.length === 0) return; // nothing to send back
  const { session, deviation } = await reviewer(deviationId);
  const sent = await sendChallenges(deviationId, ticked);
  const returns = [...(deviation.steps?.returns ?? []), { by: session.person.id, at: new Date().toISOString(), note, challenges: sent }];
  await mergeStages(deviationId, { returns });
  await updateDeviation(deviationId, { state: "Investigating" });
  await logAction({
    seat: session.role,
    personId: session.person.id,
    action: "investigation_returned",
    deviationId,
    target: deviationId,
    detail: { challenges: sent.join(", "), ...(note ? { reason: note } : {}) },
  });
  refresh(deviationId);
}

// The "Reset demo" button in the header: every open deviation back to its
// starting point (lib/reset.ts). Anyone signed in can press it; it is a demo.
export async function resetDemoAction() {
  await requireSession();
  await resetDemo();
  revalidatePath("/", "layout");
  redirect("/deviations");
}
