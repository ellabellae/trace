// The simulated site, as loaded in Supabase by pipeline/site/load_site.py.
// These types follow db/schema_site.sql column for column. Dates arrive as
// text: "2026-12-11" for a date, "2026-12-11T20:50:00" for a time.

import type { CauseType } from "../cause.ts";

export type Department = "operations" | "quality";

export type Person = {
  id: string;
  name: string;
  role: string;
  department: Department;
  shift: string;
  // One record per SOP, or per process section ("7.1" to "7.11") of a product SOP.
  training: { sop: string; section?: string | null; completed_on: string }[];
};

export type MaintenanceWorkOrder = {
  id: string;
  equipment_id: string;
  date: string;
  type: string; // Preventive, Corrective, Calibration
  technician: string | null;
  description: string;
  status: string; // Completed, Open
  completed_on: string | null;
};

export type Equipment = {
  id: string;
  name: string;
  type: string;
  area: string;
  logbook: MaintenanceWorkOrder[]; // its maintenance work orders, oldest first
};

export type Sop = {
  id: string;
  title: string;
  sections: { number: string; heading: string; text: string }[];
};

export type Reading = {
  parameter: string;
  value: number;
  unit: string;
  low: number | null;
  high: number | null;
  in_spec: boolean;
};

export type BatchStep = {
  step: string; // short key, e.g. "filling"
  name: string; // e.g. "Aseptic filling and stoppering"
  sop: string; // the product's SOP for the whole fill process
  sop_section?: string; // the section of it for this step, e.g. "7.4"
  equipment: string;
  operator: string;
  start: string;
  end: string;
  readings: Reading[];
  verified_by: string | null; // second-person verification
  verified_at: string | null;
};

export type BatchRecord = {
  id: string;
  product: string;
  process_order: string;
  started_at: string;
  ended_at: string;
  status: string; // Released, Rejected, Quarantined, Awaiting release
  released_on: string | null;
  document: {
    steps: BatchStep[];
    materials: { lot: string; step: string; material: string; supplier: string }[];
    yield: { percent: number; low: number; high: number };
    signatures: { date: string; person: string; meaning: string }[];
    batch_size_units: number;
  };
};

export type LabResult = {
  id: string;
  batch_id: string;
  test: string;
  value: string;
  unit: string | null;
  limit_text: string | null;
  passed: boolean;
  analyst: string | null;
  tested_on: string;
  note: string | null;
};

export const STATES = ["Open", "Investigating", "Challenged", "Awaiting QA approval", "Closed"] as const;
export type DeviationState = (typeof STATES)[number];

export type Classification = "minor" | "major" | "critical";

export const SECTION_KEYS = [
  "event_and_containment",
  "impact_and_classification",
  "root_cause_and_correction",
  "occurred_before",
  "capa_decision",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export type Capa = {
  id: string;
  action: string;
  opened_on: string;
  effectiveness_check: { plan: string; result: string | null; performed_on: string | null } | null;
  opened_by?: string; // the QA reviewer, for a CAPA opened in Trace
};

// How far a deviation has got: Raised, Assessed, Investigated, QA approved
// (docs/plan.md). Raised and QA approved are in the deviation's own columns;
// the app writes the rest into deviations.steps.
export type Stages = {
  // The other batches the cause brought up, confirmed by the operator. listed and
  // flagged are batch ids; nothing is listed unless the cause is material or equipment.
  assessed?: { by: string; at: string; flagged: string[]; listed?: string[] };
  // The operator's cause and correction, written separately. text holds the
  // two together, as records written before the split have it.
  investigated?: { by: string; at: string; text: string; cause?: string; correction?: string; causeType?: CauseType };
  // What the operator has typed and not yet submitted, saved as they go. QA never sees it.
  draft?: { cause: string; correction: string; causeType: CauseType | null; at: string };
  returns?: { by: string; at: string; note: string | null; challenges: number[] }[]; // each return by QA
  // What the Trace call found across the earlier occurrences, with who ran it. Kept until the demo reset.
  // counts are what the run read, saved with the result so they do not change later.
  trace?: TraceResult & { by: string; at: string; counts?: { earlier: number; batches: number; work_orders: number; affected: number } };
  // Deviations the operator added to this one's problem group from Trace, with the group each had before, so the demo reset can put them back.
  grouped?: { id: string; from: string | null }[];
  approved?: { by: string; at: string };
  // Recommended action, when the operator asked for it (lib/next-steps.ts).
  // covered is false when the site's SOPs and records do not cover the deviation.
  recommended?: { by: string; at: string; covered: boolean; steps: NextStep[]; error?: string };
};

// The Trace call's answer (prompts/trace.md): a lead to check, never a confirmed cause.
// column names one column of the batch table to draw; filed_separately lists
// deviations of the same kind raised outside the group. Results saved before
// those two fields existed have neither, and ones from before the checklist
// have no checked.
export type TraceResult = { found: boolean; common_factor: string; evidence: string[]; earlier_investigations: string; check_next: string; column?: string; filed_separately?: string[]; checked?: TraceCheck[] };
// One of the seven things the Trace call compares, what it found, and whether the finding rests on it.
export const TRACE_FACTORS = ["Equipment", "Suppliers", "Operator", "Shift", "Step times", "Readings", "Work orders"] as const;
export type TraceCheck = { factor: (typeof TRACE_FACTORS)[number]; finding: string; sets_apart: boolean };

// One suggested step and the single source it rests on.
export type NextStep = { text: string; source: string; href: string };

export type Deviation = {
  id: string;
  title: string | null;
  raised_at: string;
  raised_by: string | null;
  batch_id: string | null; // some deviations are raised against equipment only
  step: string | null;
  equipment_id: string | null;
  description: string;
  classification: Classification | null;
  state: DeviationState;
  stated_root_cause_category: string | null;
  sections: Partial<Record<SectionKey, string | null>>;
  capa: Capa | null;
  owner: string | null; // the investigator who writes the investigation
  approver: string | null;
  closed_at: string | null;
  steps: (Stages & Record<string, unknown>) | null; // null until someone works it in Trace
  problem_group?: string | null; // the recurring problem it belongs to (db/retrieval.sql); none for a one-off
};

// Derived from batch records by the loader, never generated.
export type BatchUsage = {
  batch_id: string;
  step: string;
  equipment_id: string | null;
  operator: string | null;
  material_lot: string | null;
  material: string | null;
  supplier: string | null;
  started_at: string;
  ended_at: string;
};

export type Site = {
  people: Person[];
  equipment: Equipment[];
  sops: Sop[];
  batch_records: BatchRecord[];
  lab_results: LabResult[];
  deviations: Deviation[];
  batch_usage: BatchUsage[];
};
