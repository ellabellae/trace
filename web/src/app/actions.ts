"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { historyFor, logAction } from "@/lib/action-log";
import { capaProblems, recordCapaDecision } from "@/lib/capa";
import { answerChallenge, challengesFor, gateBlock, replaceUnanswered } from "@/lib/challenge-store";
import { evaluate } from "@/lib/evaluator";
import { assess } from "@/lib/queue";
import { allLinks } from "@/lib/related";
import { approvalBlock, canAssign, canDecideCapa, canWork, roleOf } from "@/lib/rules";
import { PERSON_COOKIE, requireSession, type Session } from "@/lib/session";
import { getSite, saveSteps, siteTodayDate, updateDeviation } from "@/lib/site";
import { STEP_KEYS, type Deviation, type Site, type StepKey, type Steps } from "@/lib/site/types";
import { CAUSE_TYPES, investigatorStepsDone, stepsFor } from "@/lib/steps";

// --- Sign-in --------------------------------------------------------------

export async function signIn(formData: FormData) {
  const id = String(formData.get("person_id"));
  const person = (await getSite()).people.find((p) => p.id === id);
  if (!person || !roleOf(person)) throw new Error("That person does not use Trace");
  (await cookies()).set(PERSON_COOKIE, id, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 30 });
  redirect(roleOf(person) === "manager" ? "/capa" : "/deviations");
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

async function runEvaluator(session: Session, site: Site, deviation: Deviation, steps: Steps): Promise<{ error: string | null; note: string | null }> {
  const { recurrence } = assess(site, deviation, await allLinks());
  const run = await evaluate(site, deviation, steps, recurrence.past);
  if (!run.ok) return { error: run.error, note: null };
  await replaceUnanswered(deviation.id, run.challenges);
  await logAction({
    seat: session.role,
    personId: session.person.id,
    action: "evaluator_run",
    deviationId: deviation.id,
    target: deviation.id,
    detail: { precedents: String(run.precedents), challenges: String(run.challenges.length), dropped: String(run.dropped) },
  });
  return {
    error: null,
    note: run.challenges.length ? null : `The Evaluator compared the investigation with ${run.precedents} precedents and none applies.`,
  };
}

export type StepState = { savedAt: string | null; error: string | null; note: string | null };

export async function saveStep(_: StepState, formData: FormData): Promise<StepState> {
  const deviationId = String(formData.get("deviation_id"));
  const step = STEP_KEYS.find((k) => k === formData.get("step") && k !== "qa_approval") as Exclude<StepKey, "qa_approval"> | undefined;
  if (!step) throw new Error("No such step");
  const { session, site, deviation } = await worker(deviationId);
  const note = String(formData.get("note") ?? "").trim() || null;
  const done = formData.get("intent") === "done";
  const fail = (error: string): StepState => ({ savedAt: null, error, note: null });
  if (done && !note) return fail("Write a short note before marking the step done.");

  const steps = stepsFor(deviation);
  const now = new Date().toISOString();
  steps[step] = { owner: session.person.id, status: done ? "Done" : note ? "In progress" : "Not started", note, at: now };
  if (step === "cause") {
    const type = CAUSE_TYPES.find((t) => t === formData.get("cause_type")) ?? null;
    if (done && !type) return fail("Choose the cause type before marking the step done.");
    steps.cause.cause_type = type;
  }
  let capa: { recommended: boolean; reason: string | null } | undefined;
  if (step === "correction") {
    const recommended = formData.get("capa_recommended") === "on";
    const reason = String(formData.get("capa_reason") ?? "").trim() || null;
    if (recommended && !reason) return fail("Give the reason for recommending a CAPA.");
    capa = { recommended, reason: recommended ? reason : null };
  }
  await saveSteps(deviationId, steps, capa);
  if (deviation.state !== "Investigating") await updateDeviation(deviationId, { state: "Investigating" });
  await logAction({ seat: session.role, personId: session.person.id, action: done ? "step_completed" : "step_saved", deviationId, target: step });
  if (capa?.recommended && !deviation.capa_recommended) {
    await logAction({ seat: session.role, personId: session.person.id, action: "capa_recommended", deviationId, target: deviationId, detail: { reason: capa.reason ?? "" } });
    revalidatePath("/capa");
  }

  // Completing "Find the cause" on a High priority deviation runs the Evaluator.
  let evaluator: { error: string | null; note: string | null } = { error: null, note: null };
  if (step === "cause" && done && assess(site, deviation, await allLinks()).priority.level === "High") {
    evaluator = await runEvaluator(session, site, deviation, steps);
    if (evaluator.error) evaluator.error = `The step was saved, but the Evaluator did not run: ${evaluator.error}`;
  }
  refresh(deviationId);
  return { savedAt: now, ...evaluator };
}

export type EvaluatorState = { error: string | null; note: string | null };

export async function evaluateInvestigation(_: EvaluatorState, formData: FormData): Promise<EvaluatorState> {
  const deviationId = String(formData.get("deviation_id"));
  const { session, site, deviation } = await worker(deviationId);
  const steps = stepsFor(deviation);
  if (steps.cause.status !== "Done") return { error: "Complete “Find the cause” first, so there is something to evaluate.", note: null };
  const result = await runEvaluator(session, site, deviation, steps);
  refresh(deviationId);
  return result;
}

export async function answerChallengeAction(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const id = Number(formData.get("challenge_id"));
  const answer = String(formData.get("answer") ?? "").trim();
  const type = formData.get("answer_type") === "disagreement" ? "disagreement" : "evidence";
  const { session } = await worker(deviationId);
  if (!answer) return; // the form requires text; this guards a direct call
  await answerChallenge(id, deviationId, answer, type);
  await logAction({ seat: session.role, personId: session.person.id, action: `challenge_answered_with_${type}`, deviationId, target: `challenge:${id}`, detail: { answer } });
  refresh(deviationId);
}

export async function sendForApproval(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const { session, site, deviation } = await worker(deviationId);
  const steps = stepsFor(deviation);
  if (!investigatorStepsDone(steps)) throw new Error("Steps 1 to 4 must be done first");
  const [history, challenges, links] = await Promise.all([historyFor(deviationId), challengesFor(deviationId), allLinks()]);
  const high = assess(site, deviation, links).priority.level === "High";
  const block = gateBlock(high, history.some((h) => h.action === "evaluator_run"), challenges);
  if (block) throw new Error(block);
  steps.qa_approval = { owner: null, status: "In progress", note: null, at: new Date().toISOString() };
  await saveSteps(deviationId, steps);
  await updateDeviation(deviationId, { state: "Awaiting QA approval" });
  await logAction({ seat: session.role, personId: session.person.id, action: "sent_for_qa_approval", deviationId, target: deviationId });
  refresh(deviationId);
}

async function approver(deviationId: string) {
  const loaded = await load(deviationId);
  const block = approvalBlock(loaded.deviation, loaded.session.person);
  if (block) throw new Error(block);
  return loaded;
}

export async function approveInvestigation(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const note = String(formData.get("note") ?? "").trim() || null;
  const { session, deviation } = await approver(deviationId);
  const steps = stepsFor(deviation);
  steps.qa_approval = { owner: session.person.id, status: "Done", note, at: new Date().toISOString() };
  await saveSteps(deviationId, steps);
  await updateDeviation(deviationId, { state: "Closed", approver: session.person.id, closed_at: siteTodayDate() });
  await logAction({ seat: session.role, personId: session.person.id, action: "investigation_approved", deviationId, target: deviationId, detail: note ? { note } : {} });
  refresh(deviationId);
  redirect(`/library/${deviationId}`);
}

export async function returnInvestigation(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return;
  const { session, deviation } = await approver(deviationId);
  const steps = stepsFor(deviation);
  steps.qa_approval = { owner: session.person.id, status: "Not started", note: `Returned: ${reason}`, at: new Date().toISOString() };
  await saveSteps(deviationId, steps);
  await updateDeviation(deviationId, { state: "Investigating" });
  await logAction({ seat: session.role, personId: session.person.id, action: "investigation_returned", deviationId, target: deviationId, detail: { reason } });
  refresh(deviationId);
}

// --- CAPA management --------------------------------------------------------

export async function decideCapa(formData: FormData) {
  const problem = String(formData.get("problem"));
  const decision = formData.get("decision") === "opened" ? "opened" : "declined";
  const reason = String(formData.get("reason") ?? "").trim() || null;
  const [session, site] = await Promise.all([requireSession(), getSite()]);
  if (!canDecideCapa(session.person)) throw new Error("Only a manager can open or decline a CAPA");
  if (decision === "declined" && !reason) return; // the form requires it
  const known = (await capaProblems(site)).find((p) => p.key === problem);
  if (!known) throw new Error("No such problem");
  await recordCapaDecision(problem, decision, reason, session.person.id);
  await logAction({
    seat: session.role,
    personId: session.person.id,
    action: decision === "opened" ? "capa_opened" : "capa_declined",
    deviationId: null,
    target: problem,
    detail: reason ? { reason } : {},
  });
  revalidatePath("/capa");
  revalidatePath("/library");
}
