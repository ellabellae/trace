// The simulated site, as loaded in Supabase by pipeline/site/load_site.py.
// These types follow db/schema_site.sql column for column. Dates arrive as
// text: "2026-12-11" for a date, "2026-12-11T20:50:00" for a time.

export type Department = "operations" | "quality";

export type Person = {
  id: string;
  name: string;
  role: string;
  department: Department;
  shift: string;
  training: { sop: string; completed_on: string }[];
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
  sop: string;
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
};

// The five steps of working a deviation (docs/plan.md). Written by the app
// into deviations.steps.
export const STEP_KEYS = ["contain", "cause", "other_batches", "correction", "qa_approval"] as const;
export type StepKey = (typeof STEP_KEYS)[number];
export type StepStatus = "Not started" | "In progress" | "Done";
export type Step = {
  owner: string | null; // people.id
  status: StepStatus;
  note: string | null;
  at: string | null; // when it was last saved, ISO
  cause_type?: string | null; // step "cause" only: person, equipment, material, procedure...
};
export type Steps = Record<StepKey, Step>;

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
  steps: Partial<Steps> | null; // null until someone works a step in Trace
  capa_recommended: boolean;
  capa_reason: string | null;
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
