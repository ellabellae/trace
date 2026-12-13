// The simulated site, shaped to the data contract in docs/plan.md.
// Field names here are this app's reading of that contract. When the real
// tables land, only src/lib/site/index.ts should need to change.

export type Department = "operations" | "quality";

export type Person = {
  id: string;
  name: string;
  role: string;
  department: Department;
  shift: string;
};

export type MaintenanceWorkOrder = {
  id: string;
  date: string; // ISO date
  type: string; // calibration, preventive maintenance, repair, part replacement
  technician_id: string;
  description: string;
};

export type Equipment = {
  id: string;
  name: string;
  type: string;
  area: string;
  logbook: MaintenanceWorkOrder[];
};

export type Sop = {
  id: string;
  title: string;
  sections: { number: string; heading: string; text: string }[];
};

export type Reading = {
  name: string;
  value: number;
  unit: string;
  low?: number;
  high?: number;
};

export type BatchStep = {
  step: string;
  equipment_id: string;
  operator_id: string;
  sop_id: string;
  materials: { name: string; lot: string }[];
  readings: Reading[];
  start: string; // ISO date-time
  end: string;
  signed_by: string | null; // person id, or null when the signature is missing
};

export type BatchRecord = {
  id: string;
  product: string;
  start_date: string;
  end_date: string;
  steps: BatchStep[];
  yield_pct: number;
  required_tests: string[];
};

export type LabResult = {
  id: string;
  batch_id: string;
  test: string;
  value: string;
  limit: string;
  pass: boolean;
  analyst_id: string;
  date: string;
};

export type DeviationState =
  | "open"
  | "investigating"
  | "challenged"
  | "awaiting_qa_approval"
  | "closed";

export type Classification = "minor" | "major" | "critical";

export type SectionKey =
  | "event_containment"
  | "impact_classification"
  | "root_cause_correction"
  | "occurred_before"
  | "capa_decision";

export type Capa = {
  id: string;
  description: string;
  effectiveness_check: { date: string; result: string } | null;
};

export type Deviation = {
  id: string;
  raised_on: string;
  raised_by: string;
  batch_id: string;
  equipment_id: string;
  description: string;
  classification: Classification | null; // set by the QA approver
  state: DeviationState;
  sections: Record<SectionKey, string | null>;
  capa: Capa | null;
  owner_id: string; // the investigator who writes the investigation
  approver_id: string | null;
  closed_on: string | null;
};

// Derived from batch_records by the loader, never generated.
export type BatchUsage = {
  batch_id: string;
  step: string;
  equipment_id: string;
  operator_id: string;
  material_lot: string | null;
  start: string;
  end: string;
};

export type Site = {
  placeholder: boolean; // true while the app runs on the hand-made fixture
  people: Person[];
  equipment: Equipment[];
  sops: Sop[];
  batch_records: BatchRecord[];
  lab_results: LabResult[];
  deviations: Deviation[];
  batch_usage: BatchUsage[];
};
