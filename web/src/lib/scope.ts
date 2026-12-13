// Which other batches may be affected, and the classification Trace
// proposes. Lookups across the site's records, no AI. Each result says why
// it was surfaced.
import { siteTime } from "./format";
import type { BatchRecord, Classification, Deviation, Site } from "./site/types";

const DAY = 24 * 60 * 60 * 1000;

export type AffectedBatch = { batch: BatchRecord; reasons: string[] };

// Other batches that used one of this batch's material lots, plus the
// batches run just before and just after it on the deviation's equipment.
// The site has one line, so "same equipment" alone would list every batch.
export function affectedBatches(site: Site, deviation: Deviation): AffectedBatch[] {
  if (!deviation.batch_id) return [];
  const usage = site.batch_usage;
  const own = usage.filter((u) => u.batch_id === deviation.batch_id);
  const lots = new Map(own.filter((u) => u.material_lot).map((u) => [u.material_lot!, u]));
  const found = new Map<string, Set<string>>();
  const add = (batchId: string, reason: string) => {
    if (!found.has(batchId)) found.set(batchId, new Set());
    found.get(batchId)!.add(reason);
  };

  for (const u of usage) {
    if (u.batch_id === deviation.batch_id || !u.material_lot) continue;
    const shared = lots.get(u.material_lot);
    if (shared) add(u.batch_id, `Same ${shared.material ?? "material"} lot, ${u.material_lot}`);
  }

  const ownRun = own.find((u) => u.equipment_id === deviation.equipment_id);
  if (ownRun) {
    const equipmentName = site.equipment.find((e) => e.id === deviation.equipment_id)?.name ?? deviation.equipment_id;
    const runs = new Map<string, string>();
    for (const u of usage) if (u.equipment_id === deviation.equipment_id && !runs.has(u.batch_id)) runs.set(u.batch_id, u.started_at);
    const ordered = [...runs].sort((a, b) => a[1].localeCompare(b[1]));
    const at = ordered.findIndex(([id]) => id === deviation.batch_id);
    for (const [offset, word] of [[-1, "before"], [1, "after"]] as const) {
      const neighbour = ordered[at + offset];
      if (!neighbour) continue;
      const days = Math.abs(Math.round((siteTime(neighbour[1]).getTime() - siteTime(ownRun.started_at).getTime()) / DAY));
      add(neighbour[0], `The batch run on ${equipmentName} just ${word} this one, ${days} days ${offset < 0 ? "earlier" : "later"}`);
    }
  }

  return [...found]
    .map(([id, reasons]) => ({ batch: site.batch_records.find((b) => b.id === id)!, reasons: [...reasons] }))
    .filter((a) => a.batch)
    .sort((a, b) => b.reasons.length - a.reasons.length || b.batch.started_at.localeCompare(a.batch.started_at));
}

export type Proposal = { classification: Classification; basis: string[] };

// A proposal only: the QA approver classifies. Critical is never proposed,
// because that judgement about patient risk belongs to the quality unit.
export function proposeClassification(site: Site, deviation: Deviation, affected: AffectedBatch[]): Proposal {
  const basis: string[] = [];
  const batch = site.batch_records.find((b) => b.id === deviation.batch_id);
  const outOfSpec = batch?.document.steps.flatMap((s) => s.readings.filter((r) => !r.in_spec).map((r) => `${r.parameter.toLowerCase()} at ${s.name.toLowerCase()}`)) ?? [];
  if (outOfSpec.length) basis.push(`Out of specification on this batch: ${outOfSpec.join(", ")}.`);
  const failed = site.lab_results.filter((r) => r.batch_id === deviation.batch_id && !r.passed);
  if (failed.length) basis.push(`Failed lab result on this batch: ${failed.map((r) => r.test).join(", ")}.`);
  if (basis.length) {
    const released = affected.filter((a) => a.batch.status === "Released" && a.reasons.some((r) => r.startsWith("Same ")));
    if (released.length) basis.push(`${released.length === 1 ? "One batch that shares" : `${released.length} batches that share`} a material lot with it ${released.length === 1 ? "has" : "have"} already been released.`);
    return { classification: "major", basis };
  }
  return { classification: "minor", basis: ["No reading on the batch record is out of specification and no lab result failed."] };
}
