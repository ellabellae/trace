"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAction } from "@/lib/action-log";
import { replaceOpen, sendChallenges } from "@/lib/challenge-store";
import { ensureEvaluation } from "@/lib/evaluator";
import { batchesForCause, isCauseType, needsOtherBatches } from "@/lib/cause";
import { assess } from "@/lib/queue";
import { allLinks } from "@/lib/related";
import { reviewData } from "@/lib/review-data";
import { approvalBlock, canAssign, canWork, roleOf } from "@/lib/rules";
import { PERSON_COOKIE, requireSession, type Session } from "@/lib/session";
import { getSite, openCapa, saveStages, siteTodayDate, updateDeviation } from "@/lib/site";
import type { Deviation, Site, Stages } from "@/lib/site/types";
import { returnedByQa } from "@/lib/stages";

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

// Investigated: the operator's cause and correction, with the type of cause.
// A material or equipment cause can reach other batches, so the operator is
// shown those next; any other cause goes straight to QA.
export async function saveCause(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const cause = String(formData.get("cause") ?? "").trim();
  const correction = String(formData.get("correction") ?? "").trim();
  const causeType = String(formData.get("cause_type") ?? "");
  if (!cause || !correction || !isCauseType(causeType)) return; // the form requires all three; this guards a direct call
  const text = `${cause}\n${correction}`;
  const { session, deviation } = await worker(deviationId);
  const at = new Date().toISOString();
  const steps: Stages = { ...deviation.steps, investigated: { by: session.person.id, at, text, cause, correction, causeType } };
  const toQa = !needsOtherBatches(causeType);
  if (toQa) steps.assessed = { by: session.person.id, at, flagged: [], listed: [] };
  else delete steps.assessed; // confirmed again for this cause
  await saveStages(deviationId, steps);
  await replaceOpen(deviationId, []); // the FDA check's result belonged to the earlier submission
  await updateDeviation(deviationId, { state: toQa ? "Awaiting QA approval" : "Investigating" });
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

// Assessed: the operator confirms the other batches the cause brought up,
// flagging any. That sends the investigation to QA.
export async function confirmBatches(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const { session, site, deviation } = await worker(deviationId);
  const causeType = deviation.steps?.investigated?.causeType;
  if (!needsOtherBatches(causeType) || returnedByQa(deviation)) throw new Error("The cause comes first");
  const links = await allLinks();
  const listed = batchesForCause(assess(site, deviation, links).affected, causeType).map((a) => a.batch.id);
  const flagged = formData.getAll("flagged").map(String).filter((id) => listed.includes(id));
  const steps: Stages = { ...deviation.steps, assessed: { by: session.person.id, at: new Date().toISOString(), flagged, listed } };
  await saveStages(deviationId, steps);
  await updateDeviation(deviationId, { state: "Awaiting QA approval" });
  await logAction({ seat: session.role, personId: session.person.id, action: "assessed", deviationId, target: deviationId, detail: { listed: String(listed.length), flagged: flagged.join(", ") } });
  refresh(deviationId);
}

async function reviewer(deviationId: string) {
  const loaded = await load(deviationId);
  const block = approvalBlock(loaded.deviation, loaded.session.person);
  if (block) throw new Error(block);
  return loaded;
}

export async function approveInvestigation(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const { session, deviation } = await reviewer(deviationId);
  await saveStages(deviationId, { ...deviation.steps, approved: { by: session.person.id, at: new Date().toISOString() } });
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
  const links = await allLinks();
  const { review } = await reviewData(site, deviation, assess(site, deviation, links).affected);
  const error = await ensureEvaluation(site, deviation, review);
  if (!error) refresh(deviationId);
  return error;
}

// The QA reviewer opens a CAPA on the deviation under review. The operator
// can recommend one; only the reviewer opens it (there is no manager role
// while CAPA management is parked).
export async function openCapaForDeviation(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const action = String(formData.get("action") ?? "").trim();
  if (!action) return; // the form requires it
  const { session, deviation } = await reviewer(deviationId);
  if (deviation.capa) throw new Error("This deviation already has a CAPA");
  const capaId = await openCapa(deviationId, { action, opened_on: siteTodayDate(), effectiveness_check: null, opened_by: session.person.id });
  if (!capaId) throw new Error("This deviation already has a CAPA");
  await logAction({ seat: session.role, personId: session.person.id, action: "capa_opened", deviationId, target: capaId, detail: { action } });
  refresh(deviationId);
}

// Return: the challenges the reviewer ticked go back to the operator, with a note if any.
export async function returnInvestigation(formData: FormData) {
  const deviationId = String(formData.get("deviation_id"));
  const note = String(formData.get("note") ?? "").trim() || null;
  const ticked = formData.getAll("challenge").map(Number).filter(Number.isInteger);
  // The rows of the checks the reviewer ticked, each with its question as edited.
  const texts = formData.getAll("q_text").map((t) => String(t).trim());
  const questions = formData.getAll("q_ref").flatMap((ref, i) => {
    try {
      const { label, href } = JSON.parse(String(ref)) as { label?: unknown; href?: unknown };
      // Only a record inside Trace can be linked.
      return texts[i] && typeof label === "string" && typeof href === "string" && /^\/(records|library|deviations)\//.test(href) ? [{ text: texts[i].slice(0, 500), label: label.slice(0, 40), href }] : [];
    } catch {
      return [];
    }
  });
  if (!note && ticked.length === 0 && questions.length === 0) return; // nothing to send back
  const { session, deviation } = await reviewer(deviationId);
  const sent = await sendChallenges(deviationId, ticked);
  const returns = [...(deviation.steps?.returns ?? []), { by: session.person.id, at: new Date().toISOString(), note, challenges: sent, ...(questions.length ? { questions } : {}) }];
  await saveStages(deviationId, { ...deviation.steps, returns });
  await updateDeviation(deviationId, { state: "Investigating" });
  await logAction({
    seat: session.role,
    personId: session.person.id,
    action: "investigation_returned",
    deviationId,
    target: deviationId,
    detail: { challenges: sent.join(", "), ...(questions.length ? { questions: questions.map((q) => `${q.label}: ${q.text}`).join(" | ") } : {}), ...(note ? { reason: note } : {}) },
  });
  refresh(deviationId);
}
