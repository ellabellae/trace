"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { gapActions, logAction } from "@/lib/action-log";
import { gatherEvidence } from "@/lib/gather";
import { canWrite } from "@/lib/rules";
import { currentSeat, SEAT_COOKIE } from "@/lib/seat";
import { getSite, saveSectionText } from "@/lib/site";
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
