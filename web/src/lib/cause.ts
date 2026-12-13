// The type of cause the operator records, and which other batches it brings
// up. Only a material or an equipment cause can reach another batch, so only
// those lead to the other-batches step. Pure, tested with `npm test`.
export type CauseType = "person" | "equipment" | "material" | "procedure";

export const CAUSE_TYPES: { key: CauseType; label: string }[] = [
  { key: "person", label: "Person" },
  { key: "equipment", label: "Equipment" },
  { key: "material", label: "Material" },
  { key: "procedure", label: "Procedure" },
];
export const causeLabel = (t: CauseType) => CAUSE_TYPES.find((c) => c.key === t)!.label;
export const isCauseType = (v: string): v is CauseType => CAUSE_TYPES.some((c) => c.key === v);
export const needsOtherBatches = (t: CauseType | null | undefined) => t === "material" || t === "equipment";

// From the batches Trace found (lib/scope.ts), those the cause can reach, each
// with only the reasons that apply: a shared material lot for a material
// cause, a neighbouring run on the equipment for an equipment cause.
const sharesLot = (reason: string) => reason.startsWith("Same ");
export function batchesForCause<T extends { reasons: string[] }>(affected: T[], type: CauseType | null | undefined): T[] {
  if (!needsOtherBatches(type)) return [];
  return affected
    .map((a) => ({ ...a, reasons: a.reasons.filter((r) => sharesLot(r) === (type === "material")) }))
    .filter((a) => a.reasons.length > 0);
}
