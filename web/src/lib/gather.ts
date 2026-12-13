// Gathers the records related to a deviation from each source system, and
// notices records that should exist and do not. Plain lookups, no AI.
import { formatDate, formatDateTime } from "./format";
import type { BatchStep, Deviation, Person, Reading, Site } from "./site/types";

export type SourceKey = "veeva" | "sap" | "labware" | "maximo" | "hr";

// System names are examples, not a claim about any company's setup.
export const SOURCES: Record<SourceKey, { name: string; holds: string }> = {
  veeva: { name: "Veeva Vault", holds: "Deviations and SOPs" },
  sap: { name: "SAP", holds: "Batch records" },
  labware: { name: "LabWare", holds: "Lab results" },
  maximo: { name: "IBM Maximo", holds: "Maintenance work orders" },
  hr: { name: "HR and training system", holds: "People" },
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
  recordNumber: string; // where the record should be
  what: string;
  request: string; // the request Trace drafts for the owner
  owner: Person | null;
  ownerRole: string;
};

export type Evidence = {
  records: GatheredRecord[];
  gaps: Gap[];
  implicatedSteps: BatchStep[];
};

const MAINTENANCE_WINDOW_DAYS = 180;
const DAY = 24 * 60 * 60 * 1000;

function readingText(r: Reading): { text: string; out: boolean } {
  const out = (r.low !== undefined && r.value < r.low) || (r.high !== undefined && r.value > r.high);
  const limit =
    r.low !== undefined && r.high !== undefined
      ? `limit ${r.low} to ${r.high}`
      : r.low !== undefined
        ? `minimum ${r.low}`
        : r.high !== undefined
          ? `maximum ${r.high}`
          : "no limit";
  return { text: `${r.value} ${r.unit} (${limit})${out ? ", out of specification" : ""}`, out };
}

export function gatherEvidence(site: Site, deviation: Deviation): Evidence {
  const records: GatheredRecord[] = [];
  const gaps: Gap[] = [];
  const person = (id: string) => site.people.find((p) => p.id === id);
  const name = (id: string) => person(id)?.name ?? id;
  const ownerByRole = (role: string) => site.people.find((p) => p.role === role) ?? null;

  const batch = site.batch_records.find((b) => b.id === deviation.batch_id);
  const equipment = site.equipment.find((e) => e.id === deviation.equipment_id);
  const implicatedSteps = batch?.steps.filter((s) => s.equipment_id === deviation.equipment_id) ?? [];

  // SAP: the batch record, and the steps run on the deviation's equipment.
  if (batch) {
    const lines: Line[] = [{ label: "Manufactured", value: `${formatDate(batch.start_date)} to ${formatDate(batch.end_date)}` }];
    for (const s of implicatedSteps) {
      lines.push({ label: "Step", value: `${s.step}, ${formatDateTime(s.start)} to ${formatDateTime(s.end)}, operator ${name(s.operator_id)}` });
      for (const m of s.materials) lines.push({ label: "Material", value: `${m.name}, lot ${m.lot}` });
      for (const r of s.readings) {
        const { text, out } = readingText(r);
        lines.push({ label: r.name, value: text, flag: out });
      }
    }
    lines.push({ label: "Yield", value: `${batch.yield_pct}%` });
    records.push({
      source: "sap",
      recordNumber: batch.id,
      title: `Batch record, ${batch.product}`,
      why: "The batch the deviation was raised against",
      lines,
    });
    for (const s of batch.steps.filter((s) => !s.signed_by)) {
      gaps.push({
        key: `sap:${batch.id}:${s.step}:signature`,
        source: "sap",
        recordNumber: batch.id,
        what: `The ${s.step.toLowerCase()} step has no operator signature.`,
        request: `Please confirm who performed the ${s.step.toLowerCase()} step of batch ${batch.id} and have it signed with a dated explanation. It is needed for the investigation of ${deviation.id}.`,
        owner: ownerByRole("Production supervisor"),
        ownerRole: "Production supervisor",
      });
    }
  } else {
    gaps.push({
      key: `sap:${deviation.batch_id}:record`,
      source: "sap",
      recordNumber: deviation.batch_id,
      what: "No batch record was found for this batch.",
      request: `Please locate the batch record for ${deviation.batch_id}. It is needed for the investigation of ${deviation.id}.`,
      owner: ownerByRole("Production supervisor"),
      ownerRole: "Production supervisor",
    });
  }

  // LabWare: every result for the batch, and any required test with none.
  const results = site.lab_results.filter((r) => r.batch_id === deviation.batch_id);
  for (const r of results) {
    records.push({
      source: "labware",
      recordNumber: r.id,
      title: r.test,
      why: `Tested on batch ${r.batch_id}`,
      lines: [
        { label: "Result", value: `${r.value} (limit: ${r.limit}), ${r.pass ? "pass" : "fail"}`, flag: !r.pass },
        { label: "Analyst", value: `${name(r.analyst_id)}, ${formatDate(r.date)}` },
      ],
    });
  }
  for (const test of batch?.required_tests ?? []) {
    if (results.some((r) => r.test === test)) continue;
    gaps.push({
      key: `labware:${deviation.batch_id}:${test}`,
      source: "labware",
      recordNumber: deviation.batch_id,
      what: `No ${test.toLowerCase()} result is recorded for this batch.`,
      request: `Please record the ${test.toLowerCase()} result for batch ${deviation.batch_id}, or say when it is expected. It is needed for the investigation of ${deviation.id}.`,
      owner: ownerByRole("QC laboratory supervisor"),
      ownerRole: "QC laboratory supervisor",
    });
  }

  // IBM Maximo: the equipment's logbook in the months before the deviation.
  if (equipment) {
    const raised = Date.parse(deviation.raised_on);
    const recent = equipment.logbook.filter((w) => {
      const age = (raised - Date.parse(w.date)) / DAY;
      return age >= 0 && age <= MAINTENANCE_WINDOW_DAYS;
    });
    for (const w of recent) {
      const age = Math.round((raised - Date.parse(w.date)) / DAY);
      records.push({
        source: "maximo",
        recordNumber: w.id,
        title: `${w.type}, ${equipment.name}`,
        why: `Maintenance work order ${age === 0 ? "on the day" : `${age} days before`} the deviation was raised`,
        lines: [
          { label: "Work done", value: w.description },
          { label: "Technician", value: `${name(w.technician_id)}, ${formatDate(w.date)}` },
        ],
      });
    }
    if (!recent.some((w) => /calibration|preventive/i.test(w.type))) {
      gaps.push({
        key: `maximo:${equipment.id}:routine`,
        source: "maximo",
        recordNumber: equipment.id,
        what: `The logbook for ${equipment.name} has no calibration or preventive maintenance work order in the ${MAINTENANCE_WINDOW_DAYS} days before the deviation.`,
        request: `Please confirm the last calibration or preventive maintenance of ${equipment.name} (${equipment.id}) and add the maintenance work order if it is missing. It is needed for the investigation of ${deviation.id}.`,
        owner: ownerByRole("Maintenance planner"),
        ownerRole: "Maintenance planner",
      });
    }
  }

  // Veeva Vault: the SOPs that govern the implicated steps.
  for (const sopId of new Set(implicatedSteps.map((s) => s.sop_id))) {
    const sop = site.sops.find((s) => s.id === sopId);
    if (!sop) continue;
    const steps = implicatedSteps.filter((s) => s.sop_id === sopId).map((s) => s.step.toLowerCase());
    records.push({
      source: "veeva",
      recordNumber: sop.id,
      title: sop.title,
      why: `The SOP for the ${steps.join(" and ")} step`,
      lines: sop.sections.map((s) => ({ label: `Section ${s.number}`, value: `${s.heading}. ${s.text}` })),
    });
  }

  // HR and training: who was involved.
  const involved = new Map<string, string>();
  for (const s of implicatedSteps) involved.set(s.operator_id, `Operator on the ${s.step.toLowerCase()} step`);
  if (!involved.has(deviation.raised_by)) involved.set(deviation.raised_by, "Raised the deviation");
  for (const [id, why] of involved) {
    const p = person(id);
    if (!p) continue;
    records.push({
      source: "hr",
      recordNumber: p.id,
      title: p.name,
      why,
      lines: [{ label: "Role", value: `${p.role}, ${p.department}, ${p.shift.toLowerCase()} shift` }],
    });
  }

  return { records, gaps, implicatedSteps };
}
