// Which other batches may be affected, which past deviations look related,
// and the classification Trace proposes. All lookups across the site's
// records, no AI. Each result says why it was surfaced.
import type { BatchRecord, Classification, Deviation, Site } from "./site/types";

const DAY = 24 * 60 * 60 * 1000;
const SHARED_EQUIPMENT_WINDOW_DAYS = 14;

export type AffectedBatch = { batch: BatchRecord; reasons: string[] };

export function affectedBatches(site: Site, deviation: Deviation): AffectedBatch[] {
  const usage = site.batch_usage;
  const own = usage.filter((u) => u.batch_id === deviation.batch_id && u.equipment_id === deviation.equipment_id);
  const lots = new Set(own.map((u) => u.material_lot).filter((l): l is string => !!l));
  const ownStart = own.length ? Math.min(...own.map((u) => Date.parse(u.start))) : null;
  const equipmentName = site.equipment.find((e) => e.id === deviation.equipment_id)?.name ?? deviation.equipment_id;
  const lotName = (batchId: string, lot: string) =>
    site.batch_records
      .find((b) => b.id === batchId)
      ?.steps.flatMap((s) => s.materials)
      .find((m) => m.lot === lot)?.name ?? "material";

  const found = new Map<string, Set<string>>();
  const add = (batchId: string, reason: string) => {
    if (!found.has(batchId)) found.set(batchId, new Set());
    found.get(batchId)!.add(reason);
  };
  for (const u of usage) {
    if (u.batch_id === deviation.batch_id) continue;
    if (u.material_lot && lots.has(u.material_lot)) {
      add(u.batch_id, `Used the same ${lotName(u.batch_id, u.material_lot).toLowerCase()} lot, ${u.material_lot}`);
    }
    if (ownStart !== null && u.equipment_id === deviation.equipment_id) {
      const days = Math.round((Date.parse(u.start) - ownStart) / DAY);
      if (Math.abs(days) <= SHARED_EQUIPMENT_WINDOW_DAYS) {
        add(u.batch_id, `Ran on ${equipmentName} ${Math.abs(days)} days ${days < 0 ? "earlier" : "later"}`);
      }
    }
  }
  return [...found]
    .map(([id, reasons]) => ({ batch: site.batch_records.find((b) => b.id === id)!, reasons: [...reasons] }))
    .filter((a) => a.batch)
    .sort((a, b) => b.reasons.length - a.reasons.length || b.batch.start_date.localeCompare(a.batch.start_date));
}

export type Proposal = { classification: Classification; basis: string[] };

// A proposal only: the QA approver classifies. Critical is never proposed,
// because that judgement about patient risk belongs to the quality unit.
export function proposeClassification(site: Site, deviation: Deviation, affected: AffectedBatch[]): Proposal {
  const basis: string[] = [];
  const failed = site.lab_results.filter((r) => r.batch_id === deviation.batch_id && !r.pass);
  if (failed.length) basis.push(`Failed result on this batch: ${failed.map((r) => r.test.toLowerCase()).join(", ")}.`);
  const sharedLot = affected.filter((a) => a.reasons.some((r) => r.startsWith("Used the same")));
  if (sharedLot.length) {
    basis.push(`${sharedLot.length === 1 ? "One other batch shares" : `${sharedLot.length} other batches share`} a material lot with this one.`);
  }
  if (basis.length) return { classification: "major", basis };
  return { classification: "minor", basis: ["No failed result on this batch and no other batch shares a material lot."] };
}

export type SimilarDeviation = {
  deviation: Deviation;
  reasons: string[];
  followedBy: { id: string; days: number; isCurrent: boolean } | null;
};

const STOP = new Set(["batch", "found", "during", "above", "action", "limit", "against", "after", "which", "there", "their", "record", "vials"]);
const terms = (text: string) =>
  new Set(text.toLowerCase().match(/[a-z]{5,}/g)?.filter((w) => !STOP.has(w)) ?? []);

// Earlier deviations that share equipment or a material lot with this one.
// Shared wording and a shared operator add a reason but are not enough alone.
export function similarPastDeviations(site: Site, deviation: Deviation): SimilarDeviation[] {
  const lotsOf = (d: Deviation) =>
    new Set(site.batch_usage.filter((u) => u.batch_id === d.batch_id && u.material_lot).map((u) => u.material_lot!));
  const operatorsOf = (d: Deviation) =>
    new Set(site.batch_usage.filter((u) => u.batch_id === d.batch_id && u.equipment_id === d.equipment_id).map((u) => u.operator_id));
  const lots = lotsOf(deviation);
  const operators = operatorsOf(deviation);
  const words = terms(deviation.description);
  const equipmentName = site.equipment.find((e) => e.id === deviation.equipment_id)?.name ?? deviation.equipment_id;

  const matches = site.deviations
    .filter((d) => d.id !== deviation.id && d.raised_on < deviation.raised_on)
    .map((d) => {
      const reasons: string[] = [];
      const sameEquipment = d.equipment_id === deviation.equipment_id;
      if (sameEquipment) reasons.push(`Same equipment: ${equipmentName}`);
      const sharedLots = [...lotsOf(d)].filter((l) => lots.has(l));
      if (sharedLots.length) reasons.push(`Same material lot: ${sharedLots.join(", ")}`);
      const linked = reasons.length > 0;
      if (sameEquipment) {
        const sharedOperators = [...operatorsOf(d)].filter((o) => operators.has(o));
        for (const o of sharedOperators) reasons.push(`Same operator: ${site.people.find((p) => p.id === o)?.name ?? o}`);
      }
      const sharedWords = [...terms(d.description)].filter((w) => words.has(w));
      if (sharedWords.length >= 3) reasons.push(`Similar wording: ${sharedWords.slice(0, 5).join(", ")}`);
      return { deviation: d, reasons, linked, wording: sharedWords.length >= 3 };
    })
    // Same equipment alone surfaces everything that ever happened on a busy
    // machine, so it needs a second reason.
    .filter((m) => m.linked && m.reasons.length >= 2)
    .sort((a, b) => b.reasons.length - a.reasons.length || b.deviation.raised_on.localeCompare(a.deviation.raised_on));

  const timeline = [...matches.map((m) => m.deviation), deviation].sort((a, b) => a.raised_on.localeCompare(b.raised_on));
  return matches.map((m) => {
    const next = timeline.find((d) => d.raised_on > m.deviation.raised_on);
    const from = Date.parse(m.deviation.closed_on ?? m.deviation.raised_on);
    return {
      deviation: m.deviation,
      reasons: m.reasons,
      followedBy: next
        ? { id: next.id, days: Math.round((Date.parse(next.raised_on) - from) / DAY), isCurrent: next.id === deviation.id }
        : null,
    };
  });
}
