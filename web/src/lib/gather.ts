// Gathers the records related to a deviation from each source system, and
// notices records that should exist and do not. Plain lookups, no AI.
import { formatDate, formatDateTime, siteTime } from "./format";
import type { BatchStep, Deviation, Person, Reading, Site } from "./site/types";

export type SourceKey = "veeva" | "sap" | "labware" | "maximo" | "hr";

// System names are examples, not a claim about any company's setup.
export const SOURCES: Record<SourceKey, { name: string; holds: string }> = {
  veeva: { name: "Veeva Vault", holds: "Deviations and SOPs" },
  sap: { name: "SAP", holds: "Batch records" },
  labware: { name: "LabWare", holds: "Lab results" },
  maximo: { name: "IBM Maximo", holds: "Maintenance work orders" },
  hr: { name: "HR and training system", holds: "People and training" },
};
export const SOURCE_ORDER: SourceKey[] = ["sap", "labware", "maximo", "veeva", "hr"];

export type Line = { label: string; value: string; flag?: boolean };

export type GatheredRecord = {
  source: SourceKey;
  recordNumber: string;
  title: string;
  why: string; // why Trace pulled this record
  lines: Line[];
};

export type Gap = {
  key: string; // stable, so a request stays tied to its record
  source: SourceKey;
  recordNumber: string; // where the record is, or should be
  kind: "Missing record" | "Incomplete record";
  what: string;
  request: string; // the request Trace drafts for the owner
  owner: Person | null;
};

export type Evidence = {
  records: GatheredRecord[];
  gaps: Gap[];
  step: BatchStep | null; // the batch record step the deviation was raised at
};

const MAINTENANCE_LOOKBACK_DAYS = 90;
const ROUTINE_MAINTENANCE_DAYS = 180;
const DAY = 24 * 60 * 60 * 1000;
const daysBetween = (later: string, earlier: string) =>
  Math.round((siteTime(later.slice(0, 10)).getTime() - siteTime(earlier.slice(0, 10)).getTime()) / DAY);

function readingText(r: Reading): string {
  const limit =
    r.low !== null && r.high !== null
      ? `limit ${r.low} to ${r.high}`
      : r.low !== null
        ? `minimum ${r.low}`
        : r.high !== null
          ? `maximum ${r.high}`
          : null;
  return `${r.value}${r.unit ? ` ${r.unit}` : ""}${limit ? ` (${limit})` : ""}${r.in_spec ? "" : ", out of specification"}`;
}

// Training on a product SOP is recorded per process section, so a record for
// another section of the same SOP does not count.
const trainedOn = (t: Person["training"][number], step: BatchStep) =>
  t.sop === step.sop && (!t.section || !step.sop_section || t.section === step.sop_section);
const sopRef = (step: BatchStep) => `${step.sop}${step.sop_section ? ` section ${step.sop_section}` : ""}`;

export function gatherEvidence(site: Site, deviation: Deviation): Evidence {
  const records: GatheredRecord[] = [];
  const gaps: Gap[] = [];
  const person = (id: string | null) => site.people.find((p) => p.id === id) ?? null;
  const name = (id: string | null) => person(id)?.name ?? id ?? "not recorded";
  const supervisorFor = (operatorId: string | null) => {
    const shift = person(operatorId)?.shift;
    const supervisors = site.people.filter((p) => p.role === "Shift supervisor");
    return supervisors.find((p) => p.shift === shift && p.id !== operatorId) ?? supervisors[0] ?? null;
  };
  const needed = `It is needed for the investigation of ${deviation.id}.`;

  const batch = site.batch_records.find((b) => b.id === deviation.batch_id) ?? null;
  const steps = batch?.document.steps ?? [];
  const step = steps.find((s) => s.step === deviation.step) ?? steps.find((s) => s.equipment === deviation.equipment_id) ?? null;
  const equipment = site.equipment.find((e) => e.id === deviation.equipment_id) ?? null;

  // SAP: the batch record, with the step the deviation was raised at.
  if (batch) {
    const lines: Line[] = [
      { label: "Process order", value: batch.process_order },
      { label: "Status", value: batch.status + (batch.released_on ? `, ${formatDate(batch.released_on)}` : "") },
      { label: "Manufactured", value: `${formatDate(batch.started_at)} to ${formatDate(batch.ended_at)}` },
    ];
    if (step) {
      lines.push({
        label: "Step",
        value: `${step.name}, ${formatDateTime(step.start)} to ${formatDateTime(step.end)}. Operator ${name(step.operator)}, verified by ${name(step.verified_by)}.`,
      });
      for (const r of step.readings) lines.push({ label: r.parameter, value: readingText(r), flag: !r.in_spec });
    }
    for (const other of steps) {
      if (other === step) continue;
      for (const r of other.readings.filter((r) => !r.in_spec)) {
        lines.push({ label: `${other.name}: ${r.parameter}`, value: readingText(r), flag: true });
      }
    }
    lines.push({
      label: "Materials",
      value: batch.document.materials.map((m) => `${m.material} (lot ${m.lot}, ${m.supplier})`).join("; "),
    });
    const y = batch.document.yield;
    lines.push({ label: "Yield", value: `${y.percent}% (limit ${y.low} to ${y.high})`, flag: y.percent < y.low || y.percent > y.high });
    records.push({
      source: "sap",
      recordNumber: batch.id,
      title: `Batch record, ${batch.product}`,
      why: "The batch the deviation was raised against",
      lines,
    });
    for (const s of steps.filter((s) => !s.verified_by)) {
      gaps.push({
        key: `sap:${batch.id}:${s.step}:verification`,
        source: "sap",
        recordNumber: batch.id,
        kind: "Incomplete record",
        what: `The second-person verification of the ${s.name.toLowerCase()} step is blank.`,
        request: `Please confirm who verified the ${s.name.toLowerCase()} step of batch ${batch.id} and have the record completed with a dated explanation. ${needed}`,
        owner: supervisorFor(s.operator),
      });
    }
  }

  // LabWare: every result for the batch, and any routine test with none.
  // A batch with no results at all is still being tested, not missing them.
  if (batch) {
    const results = site.lab_results.filter((r) => r.batch_id === batch.id);
    for (const r of results) {
      records.push({
        source: "labware",
        recordNumber: r.id,
        title: r.test,
        why: `Tested on batch ${r.batch_id}`,
        lines: [
          {
            label: "Result",
            value: `${r.value}${r.unit ? ` ${r.unit}` : ""}${r.limit_text ? ` (limit ${r.limit_text})` : ""}, ${r.passed ? "pass" : "fail"}`,
            flag: !r.passed,
          },
          { label: "Analyst", value: `${name(r.analyst)}, ${formatDate(r.tested_on)}` },
          ...(r.note ? [{ label: "Note", value: r.note }] : []),
        ],
      });
    }
    if (results.length) {
      const batches = site.batch_records.length;
      const counts = new Map<string, number>();
      for (const r of site.lab_results) counts.set(r.test, (counts.get(r.test) ?? 0) + 1);
      const routine = [...counts].filter(([, n]) => n > batches / 2).map(([test]) => test);
      for (const test of routine) {
        if (results.some((r) => r.test === test)) continue;
        gaps.push({
          key: `labware:${batch.id}:${test}`,
          source: "labware",
          recordNumber: batch.id,
          kind: "Missing record",
          what: `No ${test} result is recorded for this batch, though its other results are.`,
          request: `Please record the ${test} result for batch ${batch.id}, or say why it was not tested. ${needed}`,
          owner: person(results[0].analyst) ?? site.people.find((p) => p.role === "QC analyst") ?? null,
        });
      }
    }
  }

  // IBM Maximo: recent work on the deviation's equipment, and any work order
  // left open on it.
  const raised = deviation.raised_at;
  if (equipment) {
    const recent = equipment.logbook.filter((w) => {
      const age = daysBetween(raised, w.date);
      return age >= 0 && age <= MAINTENANCE_LOOKBACK_DAYS;
    });
    for (const w of recent) {
      const age = daysBetween(raised, w.date);
      records.push({
        source: "maximo",
        recordNumber: w.id,
        title: `${w.type} maintenance work order, ${equipment.name}`,
        why: `${age === 0 ? "On the day" : `${age} days before`} the deviation was raised`,
        lines: [
          { label: "Work done", value: w.description },
          { label: "Technician", value: `${name(w.technician)}, ${formatDate(w.date)}` },
          { label: "Status", value: w.status, flag: w.status !== "Completed" },
        ],
      });
    }
    const routine = equipment.logbook.some((w) => {
      const age = daysBetween(raised, w.date);
      return age >= 0 && age <= ROUTINE_MAINTENANCE_DAYS && /calibration|preventive/i.test(w.type);
    });
    if (!routine) {
      gaps.push({
        key: `maximo:${equipment.id}:routine`,
        source: "maximo",
        recordNumber: equipment.id,
        kind: "Missing record",
        what: `The logbook for ${equipment.name} has no calibration or preventive maintenance work order in the ${ROUTINE_MAINTENANCE_DAYS} days before the deviation.`,
        request: `Please confirm the last calibration or preventive maintenance of ${equipment.name} (${equipment.id}) and add the maintenance work order if it is missing. ${needed}`,
        owner: site.people.find((p) => p.role === "Maintenance technician") ?? null,
      });
    }
  }
  // A work order left open on the deviation's own equipment. Every batch
  // passes through most of the line, so an open work order elsewhere on the
  // line says nothing about this deviation and is not shown.
  for (const w of equipment?.logbook ?? []) {
    const age = daysBetween(raised, w.date);
    if (w.status === "Completed" || age < 0 || age > ROUTINE_MAINTENANCE_DAYS) continue;
    gaps.push({
      key: `maximo:${w.id}:open`,
      source: "maximo",
      recordNumber: w.id,
      kind: "Incomplete record",
      what: `A ${w.type.toLowerCase()} maintenance work order on ${equipment!.name} has been open since ${formatDate(w.date)} and was never closed out: “${w.description}”`,
      request: `Please close out maintenance work order ${w.id} on ${equipment!.name}, or record what is still outstanding. ${needed}`,
      owner: person(w.technician),
    });
  }

  // Veeva Vault: the SOP for the step.
  const sop = site.sops.find((s) => s.id === step?.sop);
  if (sop && step) {
    records.push({
      source: "veeva",
      recordNumber: sop.id,
      title: sop.title,
      why: `The SOP for the ${step.name.toLowerCase()} step${step.sop_section ? `, section ${step.sop_section}` : ""}`,
      lines: sop.sections
        .filter((s) => !step.sop_section || s.number === step.sop_section || s.number.startsWith(`${step.sop_section}.`))
        .map((s) => ({ label: `Section ${s.number}`, value: `${s.heading}. ${s.text}` })),
    });
  }

  // HR and training: who was involved at the step the deviation was raised
  // at, and whether its operator was trained on the SOP for it.
  const involved = new Map<string, string>();
  if (step) {
    involved.set(step.operator, `Operator on the ${step.name.toLowerCase()} step`);
    if (step.verified_by && !involved.has(step.verified_by)) involved.set(step.verified_by, `Verified the ${step.name.toLowerCase()} step`);
  }
  if (deviation.raised_by && !involved.has(deviation.raised_by)) involved.set(deviation.raised_by, "Raised the deviation");
  for (const [id, why] of involved) {
    const p = person(id);
    if (!p) continue;
    const trained = step ? p.training.find((t) => trainedOn(t, step)) : null;
    records.push({
      source: "hr",
      recordNumber: p.id,
      title: p.name,
      why,
      lines: [
        { label: "Role", value: `${p.role}, ${p.department}, shift ${p.shift}` },
        ...(trained && step ? [{ label: "Training", value: `${sopRef(step)} completed ${formatDate(trained.completed_on)}` }] : []),
      ],
    });
  }
  for (const s of step ? [step] : []) {
    const operator = person(s.operator);
    if (!operator || operator.training.some((t) => trainedOn(t, s))) continue;
    gaps.push({
      key: `hr:${operator.id}:${s.sop}:${s.sop_section ?? ""}`,
      source: "hr",
      recordNumber: operator.id,
      kind: "Missing record",
      what: `No training record on ${sopRef(s)} for ${operator.name}, who ran the ${s.name.toLowerCase()} step of this batch.`,
      request: `Please provide the training record on ${sopRef(s)} for ${operator.name}, who ran the ${s.name.toLowerCase()} step of batch ${batch?.id}, or confirm there is none. ${needed}`,
      owner: supervisorFor(operator.id),
    });
  }

  return { records, gaps, step };
}
