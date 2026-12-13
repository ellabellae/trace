// PLACEHOLDER FIXTURE. Delete this file when the simulated site tables are
// loaded in Supabase, and point src/lib/site/index.ts at them instead.
//
// Seven hand-written deviations on one sterile fill-finish line, enough to
// exercise every investigation state, a recurring problem, affected batches
// and three missing records. Every id carries "PH" so a placeholder record
// can never be mistaken for one from the site generator. Dates are relative
// to today so the 30-day clocks stay meaningful.

import type {
  BatchRecord,
  BatchStep,
  BatchUsage,
  Deviation,
  Equipment,
  LabResult,
  Person,
  Site,
  Sop,
} from "./types";

const DAY = 24 * 60 * 60 * 1000;

function daysAgo(n: number, hour = 8): string {
  const d = new Date(Date.now() - n * DAY);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}
const dateAgo = (n: number) => daysAgo(n).slice(0, 10);

const people: Person[] = [
  { id: "P-PH-01", name: "Maya Okafor", role: "Process engineer", department: "operations", shift: "Day" },
  { id: "P-PH-02", name: "Tomás Reilly", role: "Filling operator", department: "operations", shift: "Day" },
  { id: "P-PH-03", name: "Ingrid Halvorsen", role: "Filling operator", department: "operations", shift: "Night" },
  { id: "P-PH-04", name: "Sam Whitlock", role: "Maintenance technician", department: "operations", shift: "Day" },
  { id: "P-PH-05", name: "Daniel Reyes", role: "QA specialist", department: "quality", shift: "Day" },
  { id: "P-PH-06", name: "Priya Nair", role: "QC analyst", department: "quality", shift: "Day" },
  { id: "P-PH-07", name: "Leon Brandt", role: "Production supervisor", department: "operations", shift: "Day" },
  { id: "P-PH-08", name: "Aiko Tanaka", role: "QC laboratory supervisor", department: "quality", shift: "Day" },
  { id: "P-PH-09", name: "Ruth Adeyemi", role: "Maintenance planner", department: "operations", shift: "Day" },
  { id: "P-PH-10", name: "Felix Moreau", role: "Visual inspector", department: "operations", shift: "Day" },
];

const equipment: Equipment[] = [
  {
    id: "EQ-PH-FL01",
    name: "Vial filling and stoppering machine 1",
    type: "Filling machine",
    area: "Grade A filling suite",
    logbook: [
      { id: "WO-PH-4410", date: dateAgo(188), type: "Repair", technician_id: "P-PH-04", description: "Stopper bowl vibration adjusted after jam alarms." },
      { id: "WO-PH-4502", date: dateAgo(70), type: "Preventive maintenance", technician_id: "P-PH-04", description: "Six-monthly service. Fill needles and stopper track inspected, no findings recorded." },
      { id: "WO-PH-4577", date: dateAgo(9), type: "Part replacement", technician_id: "P-PH-04", description: "Stopper feed track replaced with new part after wear marks seen on guide rail." },
    ],
  },
  {
    id: "EQ-PH-SF03",
    name: "Sterilising filter housing 3",
    type: "Filter housing",
    area: "Grade C formulation suite",
    logbook: [
      { id: "WO-PH-4288", date: dateAgo(236), type: "Calibration", technician_id: "P-PH-04", description: "Integrity tester pressure transducer calibrated." },
    ],
  },
  {
    id: "EQ-PH-AC02",
    name: "Autoclave 2",
    type: "Autoclave",
    area: "Component preparation",
    logbook: [
      { id: "WO-PH-4533", date: dateAgo(41), type: "Calibration", technician_id: "P-PH-04", description: "Chamber temperature probes calibrated, all within tolerance." },
    ],
  },
  {
    id: "EQ-PH-VI01",
    name: "Manual visual inspection station 1",
    type: "Inspection station",
    area: "Inspection hall",
    logbook: [
      { id: "WO-PH-4541", date: dateAgo(35), type: "Calibration", technician_id: "P-PH-04", description: "Light intensity verified at 2,400 lux." },
    ],
  },
];

const sops: Sop[] = [
  {
    id: "SOP-PH-014",
    title: "Visual inspection of filled vials",
    sections: [
      { number: "6.2", heading: "Action limits", text: "More than 5 vials rejected for visible particulates in a batch requires a deviation and an investigation before release." },
      { number: "6.4", heading: "Particle identification", text: "Rejected vials are retained and sent to QC for particle identification." },
    ],
  },
  {
    id: "SOP-PH-022",
    title: "Stopper preparation, sterilisation and feeding",
    sections: [
      { number: "5.1", heading: "Sterilisation cycle", text: "Stoppers are sterilised at no less than 121.0 °C for 30 minutes." },
      { number: "5.6", heading: "Feed track", text: "The stopper feed track is inspected for wear before each batch." },
    ],
  },
  {
    id: "SOP-PH-031",
    title: "Sterile filtration and filter integrity testing",
    sections: [
      { number: "7.3", heading: "Post-use test", text: "A failed post-use bubble point test may be repeated once after re-wetting. A second failure rejects the filtration." },
    ],
  },
];

type BatchSpec = {
  id: string;
  startedDaysAgo: number;
  stopperLot: string;
  vialLot: string;
  fillOperator: string;
  bubblePoint?: number;
  unsignedStep?: string;
  tests: string[];
};

function makeBatch(s: BatchSpec): BatchRecord {
  const d = s.startedDaysAgo;
  const steps: BatchStep[] = [
    {
      step: "Stopper sterilisation",
      equipment_id: "EQ-PH-AC02",
      operator_id: "P-PH-02",
      sop_id: "SOP-PH-022",
      materials: [{ name: "Bromobutyl stoppers 20 mm", lot: s.stopperLot }],
      readings: [{ name: "Chamber temperature", value: 121.6, unit: "°C", low: 121.0 }],
      start: daysAgo(d, 6),
      end: daysAgo(d, 8),
      signed_by: "P-PH-02",
    },
    {
      step: "Sterile filtration",
      equipment_id: "EQ-PH-SF03",
      operator_id: "P-PH-02",
      sop_id: "SOP-PH-031",
      materials: [{ name: "Sterilising filter 0.22 µm", lot: "FLT-PH-" + s.id.slice(-3) }],
      readings: [{ name: "Post-use bubble point", value: s.bubblePoint ?? 3.6, unit: "bar", low: 3.2 }],
      start: daysAgo(d, 9),
      end: daysAgo(d, 11),
      signed_by: "P-PH-02",
    },
    {
      step: "Filling and stoppering",
      equipment_id: "EQ-PH-FL01",
      operator_id: s.fillOperator,
      sop_id: "SOP-PH-022",
      materials: [
        { name: "Glass vials 10 mL", lot: s.vialLot },
        { name: "Bromobutyl stoppers 20 mm", lot: s.stopperLot },
      ],
      readings: [{ name: "Fill weight", value: 10.2, unit: "g", low: 10.0, high: 10.4 }],
      start: daysAgo(d, 12),
      end: daysAgo(d, 18),
      signed_by: s.fillOperator,
    },
    {
      step: "Visual inspection",
      equipment_id: "EQ-PH-VI01",
      operator_id: "P-PH-10",
      sop_id: "SOP-PH-014",
      materials: [],
      readings: [],
      start: daysAgo(d - 1, 8),
      end: daysAgo(d - 1, 15),
      signed_by: "P-PH-10",
    },
  ];
  for (const step of steps) if (step.step === s.unsignedStep) step.signed_by = null;
  return {
    id: s.id,
    product: "Placeholder injection 10 mg/mL, 10 mL vial",
    start_date: dateAgo(d),
    end_date: dateAgo(d - 1),
    steps,
    yield_pct: 97.4,
    required_tests: s.tests,
  };
}

const batch_records: BatchRecord[] = [
  makeBatch({ id: "B-PH-101", startedDaysAgo: 183, stopperLot: "ST-PH-7702", vialLot: "VL-PH-3301", fillOperator: "P-PH-03", tests: ["Visible particulates"] }),
  makeBatch({ id: "B-PH-102", startedDaysAgo: 98, stopperLot: "ST-PH-8120", vialLot: "VL-PH-3355", fillOperator: "P-PH-03", tests: ["Visible particulates"] }),
  makeBatch({ id: "B-PH-103", startedDaysAgo: 28, stopperLot: "ST-PH-8611", vialLot: "VL-PH-3402", fillOperator: "P-PH-02", unsignedStep: "Stopper sterilisation", tests: ["Visible particulates", "Environmental monitoring, settle plates"] }),
  makeBatch({ id: "B-PH-104", startedDaysAgo: 13, stopperLot: "ST-PH-8841", vialLot: "VL-PH-3402", fillOperator: "P-PH-02", bubblePoint: 2.9, tests: ["Visible particulates", "Endotoxin"] }),
  makeBatch({ id: "B-PH-105", startedDaysAgo: 5, stopperLot: "ST-PH-8841", vialLot: "VL-PH-3417", fillOperator: "P-PH-03", unsignedStep: "Filling and stoppering", tests: ["Visible particulates", "Particle identification"] }),
];

const lab_results: LabResult[] = [
  { id: "LR-PH-9001", batch_id: "B-PH-101", test: "Visible particulates", value: "9 vials rejected", limit: "No more than 5", pass: false, analyst_id: "P-PH-06", date: dateAgo(181) },
  { id: "LR-PH-9044", batch_id: "B-PH-102", test: "Visible particulates", value: "7 vials rejected", limit: "No more than 5", pass: false, analyst_id: "P-PH-06", date: dateAgo(96) },
  { id: "LR-PH-9102", batch_id: "B-PH-103", test: "Visible particulates", value: "1 vial rejected", limit: "No more than 5", pass: true, analyst_id: "P-PH-06", date: dateAgo(26) },
  { id: "LR-PH-9103", batch_id: "B-PH-103", test: "Environmental monitoring, settle plates", value: "3 CFU", limit: "Less than 1 CFU", pass: false, analyst_id: "P-PH-06", date: dateAgo(22) },
  { id: "LR-PH-9131", batch_id: "B-PH-104", test: "Visible particulates", value: "4 vials rejected", limit: "No more than 5", pass: true, analyst_id: "P-PH-06", date: dateAgo(11) },
  { id: "LR-PH-9132", batch_id: "B-PH-104", test: "Endotoxin", value: "Invalid run", limit: "Less than 0.25 EU/mL", pass: false, analyst_id: "P-PH-06", date: dateAgo(10) },
  { id: "LR-PH-9160", batch_id: "B-PH-105", test: "Visible particulates", value: "14 vials rejected", limit: "No more than 5", pass: false, analyst_id: "P-PH-06", date: dateAgo(4) },
];

const empty = {
  event_containment: null,
  impact_classification: null,
  root_cause_correction: null,
  occurred_before: null,
  capa_decision: null,
};

const deviations: Deviation[] = [
  {
    id: "DEV-PH-001",
    raised_on: dateAgo(181),
    raised_by: "P-PH-10",
    batch_id: "B-PH-101",
    equipment_id: "EQ-PH-FL01",
    description: "Visible particulates found in 9 of 4,750 vials during 100% visual inspection of batch B-PH-101, above the action limit of 5. Particles were dark and rubbery.",
    classification: "major",
    state: "closed",
    sections: {
      ...empty,
      event_containment: "Batch quarantined. Rejected vials retained.",
      root_cause_correction: "Stopper bowl vibration was set too high after a jam, shedding stopper fragments. Bowl vibration reset under WO-PH-4410. Batch re-inspected and released.",
      capa_decision: "CAPA opened: operators retrained on bowl settings.",
    },
    capa: {
      id: "CAPA-PH-031",
      description: "Retrain filling operators on stopper bowl settings.",
      effectiveness_check: { date: dateAgo(120), result: "Recorded effective: training completed by all operators." },
    },
    owner_id: "P-PH-01",
    approver_id: "P-PH-05",
    closed_on: dateAgo(160),
  },
  {
    id: "DEV-PH-002",
    raised_on: dateAgo(96),
    raised_by: "P-PH-10",
    batch_id: "B-PH-102",
    equipment_id: "EQ-PH-FL01",
    description: "Visible particulates found in 7 of 4,810 vials during visual inspection of batch B-PH-102, above the action limit of 5. Dark particles, not identified.",
    classification: "minor",
    state: "closed",
    sections: {
      ...empty,
      event_containment: "Batch quarantined pending re-inspection.",
      root_cause_correction: "Operator error: stopper hopper was overfilled during the night shift. Operator reminded of the fill level. Batch re-inspected and released.",
      capa_decision: "No CAPA needed: isolated operator error.",
    },
    capa: null,
    owner_id: "P-PH-01",
    approver_id: "P-PH-05",
    closed_on: dateAgo(80),
  },
  {
    id: "DEV-PH-003",
    raised_on: dateAgo(27),
    raised_by: "P-PH-07",
    batch_id: "B-PH-103",
    equipment_id: "EQ-PH-AC02",
    description: "Operator signature missing on the stopper sterilisation step of batch record B-PH-103, found at batch record review.",
    classification: null,
    state: "awaiting_qa_approval",
    sections: {
      ...empty,
      event_containment: "Batch held at review. Autoclave cycle printout retrieved and attached.",
      root_cause_correction: "The cycle ran and met its parameters, confirmed by the autoclave printout. The operator was called to a line stoppage and did not return to sign. Signature added late with a dated explanation.",
      capa_decision: "No CAPA needed: first occurrence on this step in 24 months, and the cycle itself is evidenced.",
    },
    capa: null,
    owner_id: "P-PH-01",
    approver_id: null,
    closed_on: null,
  },
  {
    id: "DEV-PH-004",
    raised_on: dateAgo(21),
    raised_by: "P-PH-06",
    batch_id: "B-PH-103",
    equipment_id: "EQ-PH-FL01",
    description: "Environmental monitoring excursion: 3 CFU recovered on a Grade A settle plate beside the filling needles during filling of batch B-PH-103. The action limit is less than 1 CFU.",
    classification: null,
    state: "challenged",
    sections: {
      ...empty,
      event_containment: "Batch quarantined. Filling suite disinfected and re-monitored before the next batch.",
      root_cause_correction: "Most probable cause is an operator intervention to clear a stopper jam at 14:10. Organism identified as a skin commensal. Operator re-qualified in gowning.",
      capa_decision: null,
    },
    capa: null,
    owner_id: "P-PH-01",
    approver_id: null,
    closed_on: null,
  },
  {
    id: "DEV-PH-005",
    raised_on: dateAgo(12),
    raised_by: "P-PH-02",
    batch_id: "B-PH-104",
    equipment_id: "EQ-PH-SF03",
    description: "Post-use filter integrity test failed on the sterilising filter for batch B-PH-104: bubble point 2.9 bar against a minimum of 3.2 bar. The repeat test after re-wetting passed at 3.4 bar.",
    classification: null,
    state: "investigating",
    sections: {
      ...empty,
      event_containment: "Batch quarantined. Filter retained for supplier examination.",
      root_cause_correction: "Draft: first test likely failed because the filter was not fully wetted.",
    },
    capa: null,
    owner_id: "P-PH-01",
    approver_id: null,
    closed_on: null,
  },
  {
    id: "DEV-PH-006",
    raised_on: dateAgo(4),
    raised_by: "P-PH-10",
    batch_id: "B-PH-105",
    equipment_id: "EQ-PH-FL01",
    description: "Visible particulates found in 14 of 4,800 vials during 100% visual inspection of batch B-PH-105, above the action limit of 5. Particles are dark and fibrous, and look like stopper material.",
    classification: null,
    state: "open",
    sections: { ...empty, event_containment: "Batch quarantined. Rejected vials retained for particle identification." },
    capa: null,
    owner_id: "P-PH-01",
    approver_id: null,
    closed_on: null,
  },
  {
    id: "DEV-PH-007",
    raised_on: dateAgo(9),
    raised_by: "P-PH-08",
    batch_id: "B-PH-104",
    equipment_id: "EQ-PH-SF03",
    description: "Endotoxin test run for batch B-PH-104 was invalid: the positive product control did not recover within 50 to 200 percent.",
    classification: null,
    state: "awaiting_qa_approval",
    sections: {
      ...empty,
      event_containment: "Result not reported. Retained sample set aside for retest.",
      root_cause_correction: "Control standard was diluted from an expired intermediate. Fresh standard prepared, retest valid and within limit.",
      capa_decision: "No CAPA needed: expired intermediate discarded, single occurrence.",
    },
    capa: null,
    owner_id: "P-PH-05",
    approver_id: null,
    closed_on: null,
  },
];

// Same derivation the loader will do: one row per step and material lot.
function deriveBatchUsage(records: BatchRecord[]): BatchUsage[] {
  return records.flatMap((b) =>
    b.steps.flatMap((s): BatchUsage[] => {
      const base = { batch_id: b.id, step: s.step, equipment_id: s.equipment_id, operator_id: s.operator_id, start: s.start, end: s.end };
      return s.materials.length
        ? s.materials.map((m) => ({ ...base, material_lot: m.lot }))
        : [{ ...base, material_lot: null }];
    }),
  );
}

export function buildPlaceholderSite(): Site {
  return {
    placeholder: true,
    people,
    equipment,
    sops,
    batch_records,
    lab_results,
    deviations,
    batch_usage: deriveBatchUsage(batch_records),
  };
}

// Who sits in each seat while the fixture is in use.
export const PLACEHOLDER_SEATS = { investigator: "P-PH-01", qa: "P-PH-05" } as const;
