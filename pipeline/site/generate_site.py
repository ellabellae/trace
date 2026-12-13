"""Generate the simulated site: one sterile fill-finish line over 24 months.

Everything here is invented. Nothing describes a real company, product or person.

The site is built as a whole plant first (people, equipment and its maintenance
logbook, SOPs, batch records, lab results) and deviations are then raised
against it. Most deviations are unrelated one-offs that were investigated and
closed properly. A minority belong to eight recurring problems, each with one
underlying cause that the site never identified: those were closed one at a
time under different stated causes, often operator error.

The link between the deviations of a recurring problem is in the records
(a stopper supplier, a calibration interval, a shift, a piece of equipment),
never in the wording. Which deviations belong together is written only to the
answer key, which the app never reads.

Reads   data/site/deviation_text.json   optional: free text written by write_deviation_text.py
Writes  data/site/people.json, equipment.json, work_orders.json, sops.json,
        batch_records.json, lab_results.json, deviations.json
        data/site/answer_key.json        git-ignored

Usage:
  python pipeline/site/generate_site.py
"""

from __future__ import annotations

import json
import random
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "site"
SEED = 20261212
START = date(2024, 12, 2)
LAST_BATCH = date(2026, 12, 7)      # the batch behind the live demo deviation
TODAY = date(2026, 12, 12)

rng = random.Random(SEED)


def iso(dt: datetime | date | None) -> str | None:
    return dt.isoformat(timespec="minutes") if isinstance(dt, datetime) else (dt.isoformat() if dt else None)


# --------------------------------------------------------------------------- people

FIRST = ["Maya", "Daniel", "Priya", "Tomas", "Aisha", "Kenji", "Lucia", "Omar", "Hannah", "Wei", "Sofia", "Andre",
         "Nadia", "Colin", "Ifeoma", "Marek", "Elena", "Rahul", "Grace", "Mateo", "Yuki", "Farah", "Jonas", "Chloe",
         "Samir", "Ingrid", "Victor", "Leila", "Peter", "Anika", "Diego", "Ruth", "Tariq"]
LAST = ["Okafor", "Lindqvist", "Raman", "Novak", "Haddad", "Mori", "Ferrante", "Siddiqui", "Becker", "Zhang", "Marin",
        "Baptiste", "Karimi", "Doyle", "Eze", "Kowal", "Petrova", "Menon", "Abara", "Rojas", "Sato", "Aziz", "Weiss",
        "Laurent", "Nasser", "Holm", "Duarte", "Farouk", "Vance", "Shah", "Salas", "Mbeki", "Rahimi"]


def build_people() -> list[dict]:
    roles = []
    for shift in "ABC":
        roles.append(("Shift supervisor", "operations", shift))
        roles += [("Filling operator", "operations", shift)] * 4
    roles += [("Maintenance technician", "operations", s) for s in "ABC"]
    roles += [("Operations engineer", "operations", "day")] * 4
    roles += [("QC analyst", "quality", "day")] * 4
    roles += [("Microbiology analyst", "quality", "day")] * 2
    roles += [("QA specialist", "quality", "day")] * 3
    people = []
    for i, (role, dept, shift) in enumerate(roles):
        people.append({"id": f"P-{i + 1:03d}", "name": f"{FIRST[i]} {LAST[i]}", "role": role,
                       "department": dept, "shift": shift, "training": []})
    return people


# --------------------------------------------------------------------------- equipment, SOPs, process

EQUIPMENT = [
    ("BAL-02", "Dispensing balance", "Balance", "Dispensing"),
    ("VW-01", "Vial washer", "Washer", "Component preparation"),
    ("DT-01", "Depyrogenation tunnel", "Tunnel", "Component preparation"),
    ("AC-01", "Stopper autoclave", "Autoclave", "Component preparation"),
    ("CV-01", "Compounding vessel 1", "Vessel", "Compounding"),
    ("CV-02", "Compounding vessel 2", "Vessel", "Compounding"),
    ("SF-01", "Sterile filtration skid", "Filtration skid", "Filling suite"),
    ("FL-01", "Aseptic filling line with RABS", "Filling line", "Filling suite"),
    ("LYO-01", "Lyophiliser", "Freeze dryer", "Filling suite"),
    ("CP-01", "Capping machine", "Capper", "Capping"),
    ("AVI-01", "Automated visual inspection machine", "Inspection machine", "Inspection"),
    ("LB-01", "Labelling machine", "Labeller", "Packaging"),
    ("AHU-03", "Air handling unit, filling suite", "HVAC", "Utilities"),
    ("WFI-01", "Water for injection loop", "Water system", "Utilities"),
    ("CR-01", "Cold room", "Storage", "Warehouse"),
    ("HPLC-04", "HPLC system 4", "Chromatograph", "QC laboratory"),
    ("INC-02", "Microbiology incubator 2", "Incubator", "QC laboratory"),
]

SOPS = [
    ("SOP-MF-001", "Dispensing and weighing of materials", [
        ("4.1", "Balance checks", "Perform the daily balance check with reference weights before first use. Record the reading. Do not use a balance that reads outside tolerance."),
        ("5.2", "Weighing", "Weigh each material against the batch record target. A second person verifies material identity, lot number and weight at the time of weighing."),
        ("6.1", "Labelling of dispensed material", "Label every dispensed container with material, lot, batch and weight before it leaves the dispensing booth.")]),
    ("SOP-BR-002", "Batch record completion and second-person verification", [
        ("4.3", "Contemporaneous entries", "Make each entry at the time the step is performed. Corrections are single line, initialled, dated and explained."),
        ("5.2", "Second-person verification", "Critical steps are verified by a second trained person. The verifier signs when the verification is complete."),
        ("5.4", "Shift handover", "Steps in progress at shift change are handed over at the line. The outgoing operator briefs the incoming operator on open steps."),
        ("6.1", "Review before release", "Operations reviews the completed record before it is passed to quality for release.")]),
    ("SOP-CP-002", "Vial washing and depyrogenation", [
        ("5.1", "Washer set-up", "Confirm WFI pressure and temperature are within range before loading vials."),
        ("6.2", "Tunnel temperature", "All heating zones must stay at or above 300 °C while vials are in the hot zone. Vials exposed during a low temperature alarm are rejected."),
        ("6.4", "Alarms", "Record each tunnel alarm in the batch record. Notify the supervisor. Maintenance is called when an alarm repeats within a run.")]),
    ("SOP-CP-003", "Stopper washing and sterilisation", [
        ("5.2", "Autoclave cycle", "Run the validated stopper cycle. The cycle is acceptable when F0 is at least 15 minutes and the print-out is attached."),
        ("6.1", "Transfer", "Transfer sterilised stopper bags into the Grade A zone using the validated transfer procedure. Do not open bags outside Grade A.")]),
    ("SOP-MF-004", "Compounding of bulk solution", [
        ("5.1", "Additions", "Add materials in the order listed. Each addition is verified by a second person."),
        ("5.5", "In-process checks", "Measure pH after mixing is complete. Adjust only within the limits in the batch record."),
        ("6.2", "Hold time", "Bulk solution must be filtered within the validated hold time.")]),
    ("SOP-AS-005", "Sterile filtration and filter integrity testing", [
        ("5.2", "Pre-use test", "Wet the filter with WFI as specified and perform the pre-use integrity test."),
        ("6.1", "Post-use test", "Perform the post-use bubble point test. The filter passes at 50 psi or above. One repeat is allowed after re-wetting if a test set-up fault is documented."),
        ("6.3", "Failure", "A confirmed post-use failure is a deviation. The batch is placed on hold.")]),
    ("SOP-AS-004", "Aseptic filling and stoppering", [
        ("5.1", "Line set-up", "Assemble product-contact parts aseptically. Enter the pump settings from the batch record and have them verified."),
        ("5.6", "Fill weight checks", "Check fill weight from every needle at the frequency in the batch record. Act when a result is outside the alert limit."),
        ("6.3", "Interventions", "Interventions are kept to a minimum and performed through the glove ports. Disinfect gloves before and after. Record each intervention."),
        ("6.5", "Stopper bowl", "Charge stoppers as needed. Clear jams with sterile forceps.")]),
    ("SOP-LY-006", "Lyophilisation", [
        ("5.1", "Leak test", "Perform the chamber leak rate test before loading. The chamber passes at or below 0.020 mbar·L/s."),
        ("5.4", "Loading", "Load trays shelf by shelf following the loading pattern."),
        ("6.2", "Cycle alarms", "Record every cycle alarm. Do not acknowledge a pressure alarm without supervisor review.")]),
    ("SOP-AS-007", "Capping", [
        ("5.2", "Seal force", "Check residual seal force at start-up and hourly. Adjust the capping head when a result is outside range.")]),
    ("SOP-VI-008", "Visual inspection of filled units", [
        ("5.1", "Machine challenge", "Run the challenge set before each batch. The machine must reject every defect in the set."),
        ("6.2", "Reject limits", "The batch reject rate must not exceed 2.0 % in total or 0.30 % for visible particulates. Exceeding a limit is a deviation."),
        ("6.4", "Re-inspection", "A batch may be manually re-inspected once, with quality approval.")]),
    ("SOP-PK-009", "Labelling and packaging", [
        ("5.1", "Line clearance", "Clear the line of all materials from the previous batch. A second person verifies."),
        ("6.3", "Label reconciliation", "Issued labels must equal used plus damaged plus returned. Any difference is a deviation.")]),
    ("SOP-QA-010", "Deviation management", [
        ("5.1", "Raising a deviation", "Raise a deviation the same day the event is found."),
        ("5.3", "Classification", "Quality classifies each deviation as minor, major or critical."),
        ("6.1", "Investigation", "Investigate to root cause. Assess other batches that may be affected. Check for similar previous events."),
        ("6.4", "Closure", "Deviations are closed within 30 calendar days unless an extension is approved.")]),
    ("SOP-EM-011", "Environmental monitoring of the filling suite", [
        ("5.2", "Grade A limits", "Grade A viable limits are less than 1 CFU for settle plates, active air samples, contact plates and glove prints."),
        ("6.1", "Excursions", "Any Grade A recovery is a deviation. Identify the organism to species level.")]),
    ("SOP-MT-012", "Maintenance and calibration", [
        ("5.1", "Preventive maintenance", "Perform preventive maintenance at the interval in the maintenance plan."),
        ("5.3", "Calibration", "Calibrate instruments at the approved interval. Changes to an interval need an approved change control."),
        ("6.2", "Corrective work", "Describe the fault found and the work done. A work order is closed only when the equipment is returned to service.")]),
]

PRODUCTS = {
    "Altrevin 100 mg/10 mL solution for injection": {"code": "A", "lyo": False, "vial": "10 mL", "fill_g": 10.30, "ph": (6.8, 7.4), "size": 24000},
    "Bexanol 40 mg/4 mL solution for injection": {"code": "B", "lyo": False, "vial": "4 mL", "fill_g": 4.15, "ph": (5.6, 6.2), "size": 36000},
    "Corvitide 1 mg powder for solution for injection": {"code": "C", "lyo": True, "vial": "10 mL", "fill_g": 2.05, "ph": (7.0, 7.6), "size": 18000},
}

STEPS = [  # key, name, sop, equipment
    ("dispensing", "Dispensing and weighing", "SOP-MF-001", "BAL-02"),
    ("vial_washing", "Vial washing", "SOP-CP-002", "VW-01"),
    ("depyrogenation", "Depyrogenation", "SOP-CP-002", "DT-01"),
    ("stopper_prep", "Stopper sterilisation", "SOP-CP-003", "AC-01"),
    ("compounding", "Compounding", "SOP-MF-004", None),
    ("filtration", "Sterile filtration", "SOP-AS-005", "SF-01"),
    ("filling", "Aseptic filling and stoppering", "SOP-AS-004", "FL-01"),
    ("lyophilisation", "Lyophilisation", "SOP-LY-006", "LYO-01"),
    ("capping", "Capping", "SOP-AS-007", "CP-01"),
    ("inspection", "Visual inspection", "SOP-VI-008", "AVI-01"),
    ("labelling", "Labelling and packaging", "SOP-PK-009", "LB-01"),
]
STEP_NAME = {k: n for k, n, _, _ in STEPS}
STEP_SOP = {k: s for k, _, s, _ in STEPS}


def shift_at(dt: datetime) -> str:
    return "A" if 6 <= dt.hour < 14 else ("B" if 14 <= dt.hour < 22 else "C")


# --------------------------------------------------------------------------- batches (schedule, steps, materials)

class Lots:
    """Hands out material lots; each lot serves several batches before the next one starts."""

    def __init__(self) -> None:
        self.current: dict[str, tuple[str, int]] = {}
        self.counter: dict[str, int] = {}

    def take(self, key: str, prefix_for, uses: tuple[int, int], day: date, force_new_prefix: str | None = None) -> str:
        lot, left = self.current.get(key, ("", 0))
        prefix = prefix_for(day)
        if left <= 0 or (force_new_prefix and not lot.startswith(force_new_prefix)) or not lot.startswith(prefix.split("#")[0][:4]):
            prefix = force_new_prefix or prefix
            self.counter[prefix] = self.counter.get(prefix, 0) + 1
            lot = f"{prefix}-{day:%y%m}-{self.counter[prefix]:02d}"
            left = rng.randint(*uses)
        self.current[key] = (lot, left - 1)
        return lot


def build_batches(people: list[dict]) -> list[dict]:
    ops = {s: [p["id"] for p in people if p["role"] == "Filling operator" and p["shift"] == s] for s in "ABC"}
    sups = {s: next(p["id"] for p in people if p["role"] == "Shift supervisor" and p["shift"] == s) for s in "ABC"}
    lots = Lots()
    kessler_sticky = {"on": False}

    def stopper_prefix(day: date) -> str:
        # A second stopper supplier (Kessler) is qualified in February 2026 and used for some lots.
        return "ST-K" if kessler_sticky["on"] else "ST-H"

    def filter_prefix(day: date) -> str:
        # A different filter supplier (Norvane) is used May to August 2026 during a supply shortage.
        return "SF-N" if date(2026, 5, 1) <= day <= date(2026, 8, 31) else "SF-M"

    batches, day, seq = [], START, {}
    while day <= LAST_BATCH:
        last = day + timedelta(days=4) > LAST_BATCH
        if last:
            day = LAST_BATCH
        product = "Altrevin 100 mg/10 mL solution for injection" if last else rng.choices(list(PRODUCTS), [45, 35, 20])[0]
        spec = PRODUCTS[product]
        yy = day.year % 100
        seq[yy] = seq.get(yy, 0) + 1
        bid = f"B{yy:02d}-{seq[yy]:04d}"

        fill_shift = "A" if last else rng.choice("ABC")
        fill_start = datetime(day.year, day.month, day.day, {"A": 7, "B": 15, "C": 23}[fill_shift])
        gap = rng.choice([75, 90, 120, 150])            # minutes between end of compounding and start of filling
        comp_end = fill_start - timedelta(minutes=gap)
        fill_end = fill_start + timedelta(hours=6)
        times = {
            "dispensing": (fill_start - timedelta(hours=9), fill_start - timedelta(hours=7, minutes=30)),
            "stopper_prep": (fill_start - timedelta(hours=8), fill_start - timedelta(hours=5)),
            "vial_washing": (fill_start - timedelta(hours=5), fill_start - timedelta(hours=2)),
            "depyrogenation": (fill_start - timedelta(hours=4, minutes=30), fill_start - timedelta(hours=1)),
            "compounding": (comp_end - timedelta(hours=2, minutes=45), comp_end),
            "filtration": (fill_start - timedelta(minutes=60), fill_start - timedelta(minutes=5)),
            "filling": (fill_start, fill_end),
        }
        after = fill_end
        if spec["lyo"]:
            times["lyophilisation"] = (fill_end + timedelta(hours=1), fill_end + timedelta(hours=66))
            after = times["lyophilisation"][1]
        times["capping"] = (after + timedelta(minutes=45), after + timedelta(hours=3, minutes=30))
        insp = times["capping"][1] + timedelta(hours=rng.randint(18, 28))
        times["inspection"] = (insp, insp + timedelta(hours=8))
        lab = times["inspection"][1] + timedelta(hours=rng.randint(16, 30))
        times["labelling"] = (lab, lab + timedelta(hours=6))

        # Kessler stoppers: some lots from February 2026, and all lots from late November 2026.
        if day >= date(2026, 11, 25):
            kessler_sticky["on"] = True
        stopper_key = "stopper_lyo" if spec["lyo"] else "stopper_liquid"
        cur = lots.current.get(stopper_key, ("", 0))
        if not spec["lyo"] and cur[1] <= 0 and date(2026, 2, 1) <= day < date(2026, 11, 25):
            kessler_sticky["on"] = rng.random() < 0.38
        if spec["lyo"]:
            stopper_lot = lots.take(stopper_key, lambda d: "SL-H", (3, 5), day)
        else:
            want = "ST-K" if kessler_sticky["on"] else "ST-H"
            stopper_lot = lots.take(stopper_key, stopper_prefix, (3, 5), day,
                                    force_new_prefix=want if not cur[0].startswith(want) else None)
        code = spec["code"]
        materials = [
            {"material": f"Drug substance, {product.split()[0]}", "lot": lots.take(f"ds{code}", lambda d: f"DS{code}", (3, 5), day), "supplier": "Internal, drug substance plant", "step": "dispensing"},
            {"material": "Polysorbate 80", "lot": lots.take("ps80", lambda d: "PS", (8, 12), day), "supplier": "Corvane Chemicals", "step": "dispensing"},
            {"material": "Sucrose" if spec["lyo"] else "Sodium chloride", "lot": lots.take("exc" + ("s" if spec["lyo"] else "n"), lambda d: "SU" if spec["lyo"] else "NA", (8, 12), day), "supplier": "Corvane Chemicals", "step": "dispensing"},
            {"material": f"Glass vial, {spec['vial']}", "lot": lots.take("vial" + spec["vial"], lambda d: "VL" + spec["vial"].split()[0], (6, 9), day), "supplier": "Stratum Glass", "step": "vial_washing"},
            {"material": "Lyophilisation stopper, 20 mm" if spec["lyo"] else "Stopper, 20 mm", "lot": stopper_lot,
             "supplier": "Kessler Polymer" if stopper_lot.startswith("ST-K") else "Halden Elastomers", "step": "stopper_prep"},
            {"material": "Sterilising filter, 0.22 µm", "lot": lots.take("filter", filter_prefix, (5, 7), day),
             "supplier": "Norvane Filtration" if filter_prefix(day) == "SF-N" else "Meridian Filter", "step": "filtration"},
            {"material": "Aluminium seal, 20 mm", "lot": lots.take("seal", lambda d: "AS", (9, 12), day), "supplier": "Stratum Glass", "step": "capping"},
            {"material": f"Label reel, {product.split()[0]}", "lot": lots.take(f"label{code}", lambda d: f"LR{code}", (3, 5), day), "supplier": "Printwell Labels", "step": "labelling"},
        ]

        steps = []
        for key, name, sop, eq in STEPS:
            if key not in times:
                continue
            s, e = times[key]
            team = ops[shift_at(s)]
            operator = rng.choice(team)
            verifier = rng.choice([p for p in team if p != operator] + [sups[shift_at(s)]])
            steps.append({"step": key, "name": name, "sop": sop,
                          "equipment": eq or rng.choice(["CV-01", "CV-02"]), "operator": operator,
                          "verified_by": verifier, "start": s, "end": e, "verified_at": e + timedelta(minutes=rng.randint(2, 25)),
                          "readings": []})
        batches.append({"id": bid, "product": product, "process_order": f"PO-{10004000 + len(batches) * 7 + rng.randint(0, 5)}",
                        "start": times["dispensing"][0], "end": times["labelling"][1], "fill_shift": fill_shift,
                        "handover_gap": gap, "materials": materials, "steps": steps, "status": "Released", "flags": {}})
        day += timedelta(days=rng.choice([4, 5, 6, 6, 7, 8]))
    return batches


def step_of(batch: dict, key: str) -> dict:
    return next(s for s in batch["steps"] if s["step"] == key)


def lot_of(batch: dict, word: str) -> str:
    return next(m["lot"] for m in batch["materials"] if word.lower() in m["material"].lower())


# --------------------------------------------------------------------------- maintenance logbook

PM = {"BAL-02": 90, "VW-01": 90, "DT-01": 180, "AC-01": 90, "CV-01": 180, "CV-02": 180, "SF-01": 90, "FL-01": 60,
      "LYO-01": 180, "CP-01": 90, "AVI-01": 90, "LB-01": 120, "AHU-03": 180, "WFI-01": 90, "CR-01": 180, "HPLC-04": 180, "INC-02": 180}
CAL = {"BAL-02": 180, "DT-01": 180, "AC-01": 180, "SF-01": 180, "LYO-01": 180, "CP-01": 180, "AVI-01": 180,
       "AHU-03": 365, "CR-01": 180, "HPLC-04": 180, "INC-02": 180}
CORRECTIVE = {
    "VW-01": ["WFI spray nozzle blocked at station 3. Nozzle cleaned and flow verified.", "Infeed starwheel misaligned. Realigned and test run completed."],
    "AC-01": ["Door seal leaking steam. Seal replaced, leak test passed.", "Steam trap blocked. Trap replaced."],
    "CV-01": ["Agitator seal weeping. Seal replaced.", "Temperature probe reading erratic. Probe replaced and verified."],
    "CV-02": ["Bottom outlet valve slow to close. Actuator serviced."],
    "SF-01": ["Pressure gauge sticking. Gauge replaced."],
    "FL-01": ["Stopper bowl track jam sensor intermittent. Sensor replaced.", "Needle 2 holder loose. Holder tightened and fill check completed.",
              "RABS glove at port 4 worn. Glove replaced and integrity tested.", "Conveyor guide rail out of position. Adjusted."],
    "CP-01": ["Capping head 3 worn. Head replaced, seal force verified.", "Cap chute jam. Chute cleared and polished."],
    "AVI-01": ["Camera 2 lens contaminated. Lens cleaned, challenge set passed.", "Reject gate slow. Pneumatic valve replaced."],
    "LB-01": ["Print head worn. Print head replaced.", "Label web tracking off. Guide adjusted."],
    "AHU-03": ["Supply fan belt worn. Belt replaced.", "Terminal HEPA filter replaced at position F7. Leak test passed."],
    "WFI-01": ["Sample valve leaking. Valve diaphragm replaced."],
    "CR-01": ["Door closer weak. Closer replaced.", "Evaporator iced. Defrost cycle adjusted."],
    "HPLC-04": ["Pump seal leak. Seals replaced.", "Autosampler needle bent. Needle replaced."],
    "LYO-01": ["Shelf hydraulic ram slow. Hydraulic oil topped up."],
    "DT-01": ["Infeed belt tracking off centre. Belt tensioned."],
    "BAL-02": ["Draft shield door cracked. Door replaced."],
    "INC-02": ["Door gasket loose. Gasket refitted."],
}


def build_work_orders(people: list[dict]) -> tuple[list[dict], list[date]]:
    techs = [p["id"] for p in people if p["role"] == "Maintenance technician"]
    rows = []

    def add(eq: str, day: date, kind: str, text: str, status: str = "Completed", done: date | None = None) -> dict:
        row = {"equipment_id": eq, "date": day, "type": kind, "technician": rng.choice(techs), "description": text,
               "status": status, "completed_on": (done or day) if status == "Completed" else None}
        rows.append(row)
        return row

    for eq, interval in PM.items():
        d = START - timedelta(days=rng.randint(5, interval - 5))
        while d <= TODAY:
            if d >= START:
                add(eq, d, "Preventive", f"Scheduled preventive maintenance, {interval}-day plan. Checklist completed, no findings.")
            d += timedelta(days=interval + rng.randint(-4, 6))
    for eq, interval in CAL.items():
        d = START - timedelta(days=rng.randint(5, interval - 5))
        while d <= TODAY:
            if d >= START:
                add(eq, d, "Calibration", "Instrument calibration. All points within tolerance. As-found and as-left recorded.")
            d += timedelta(days=interval + rng.randint(-3, 5))
    # The filling pump on FL-01: calibrated every 90 days until September 2025, when the interval was doubled.
    fl_cal = [date(2024, 9, 11), date(2024, 12, 10), date(2025, 3, 10), date(2025, 6, 9), date(2025, 9, 8), date(2026, 3, 6), date(2026, 9, 2)]
    for i, d in enumerate(fl_cal):
        note = "Filling pump and check-weigher calibration. Within tolerance."
        if d == date(2025, 9, 8):
            note += " Interval changed from 90 to 180 days under change control CC-2025-031."
        elif i >= 5:
            note = "Filling pump and check-weigher calibration. Pump delivery found low at as-found check, adjusted to target. As-left within tolerance."
        add("FL-01", d, "Calibration", note)
    for eq, texts in CORRECTIVE.items():
        for _ in range(rng.randint(1, 3)):
            d = START + timedelta(days=rng.randint(10, (TODAY - START).days - 5))
            add(eq, d, "Corrective", rng.choice(texts), done=d + timedelta(days=rng.randint(0, 2)))
    return rows, fl_cal


# --------------------------------------------------------------------------- recurring problems

def spread(items: list, k: int) -> list:
    """Pick k items spread across a time-ordered list."""
    if len(items) < k:
        raise SystemExit(f"Only {len(items)} eligible batches for a problem that needs {k}")
    size = len(items) / k
    return [items[min(len(items) - 1, int(i * size + rng.random() * size))] for i in range(k)]


def choose_problem_batches(batches: list[dict], fl_cal: list[date]) -> dict[str, list[dict]]:
    used: set[str] = set()

    def free(cands: list[dict]) -> list[dict]:
        return [b for b in cands if b["id"] not in used]

    def pick(name: str, cands: list[dict], k: int) -> list[dict]:
        chosen, seen = [], set()
        for b in spread(free(cands), k):
            if b["id"] not in seen:
                chosen.append(b); seen.add(b["id"])
        for b in free(cands):                      # top up if spread() landed twice on one batch
            if len(chosen) >= k:
                break
            if b["id"] not in seen:
                chosen.append(b); seen.add(b["id"])
        chosen.sort(key=lambda b: b["start"])
        used.update(b["id"] for b in chosen)
        return chosen

    def fill_day(b: dict) -> date:
        return step_of(b, "filling")["start"].date()

    def days_since_cal(b: dict) -> int:
        return (fill_day(b) - max(c for c in fl_cal if c <= fill_day(b))).days

    demo = batches[-1]
    used.add(demo["id"])
    out: dict[str, list[dict]] = {}
    kessler = [b for b in batches[:-1] if lot_of(b, "Stopper").startswith("ST-K")]
    out["R1"] = pick("R1", kessler, 4) + [demo]
    late = [b for b in batches if days_since_cal(b) > 110]
    w1 = [b for b in late if fill_day(b) < date(2026, 3, 6)]
    w2 = [b for b in late if date(2026, 3, 6) <= fill_day(b) < date(2026, 9, 2)]
    out["R2"] = pick("R2", w1, 3) + pick("R2", w2, 2)
    out["R3"] = pick("R3", [b for b in batches if b["fill_shift"] == "C" and date(2025, 3, 1) <= fill_day(b) <= date(2026, 10, 31)], 6)
    out["R4"] = pick("R4", [b for b in batches if fill_day(b) >= date(2026, 3, 1)], 4)
    out["R5"] = pick("R5", [b for b in batches if "lyophilisation" in {s["step"] for s in b["steps"]} and fill_day(b) >= date(2025, 11, 1)], 4)
    out["R6"] = pick("R6", batches[5:-3], 4)
    out["R7"] = pick("R7", [b for b in batches if b["handover_gap"] == 75], 5)
    out["R8"] = pick("R8", [b for b in batches if lot_of(b, "filter").startswith("SF-N")], 3)
    for name, group in out.items():
        for i, b in enumerate(group):
            b["flags"][name] = i
    return out


# What each deviation of a recurring problem looked like and how the site closed it.
# The true cause never appears in these records.
PROBLEMS = {
    "R1": {
        "name": "Visible particulates in units stoppered with the second supplier's stoppers",
        "true_cause": "Stoppers from Kessler Polymer, a second supplier first used in 2026, shed elastomer particles. Every affected batch used a Kessler stopper lot; no investigation compared stopper suppliers.",
        "link": "material lot: stopper lots beginning ST-K", "step": "inspection", "equipment": "AVI-01",
        "cases": [
            ("major", "Automated inspection rejected {v}% of units for visible particles against the 0.30% limit. Manual re-inspection of rejects found dark specks on the underside of stoppers in part of the rejects.", "Stopper bag opened outside the Grade A zone during bowl charging.", "Operator error", "Operator retrained on stopper transfer. Batch 100% manually re-inspected and released.", "No similar events found in the previous 12 months."),
            ("major", "Foreign matter seen in filled units during the manual AQL check after inspection. AQL failed for particulate. Reject rate for particulate {v}%.", "Glass fragments from a vial breakage at the infeed earlier in the run. Line clearance after the breakage judged incomplete.", "Operator error", "Line clearance requirement re-briefed to the shift. Batch re-inspected and released.", "One earlier particulate event, attributed to stopper handling. Judged unrelated."),
            ("major", "Raised reject trend for fibres and particles on the inspection machine, {v}% for the batch.", "No assignable cause. Inspection machine sensitivity after a recent recipe adjustment considered a contributing factor.", "Unknown", "Inspection recipe verified with the challenge set. Batch released after re-inspection.", "Two earlier events with different assigned causes. No common factor identified."),
            ("major", "Particulate rejects at {v}% of the batch. Inspectors described small rubber-like particles in several rejected units.", "Stopper bowl vibration found at the upper end of its range.", "Equipment", "Bowl vibration reduced to mid-range. Batch re-inspected and released.", "Earlier deviations on the filling line reviewed. None with the same cause."),
            ("major", "During visual inspection of a sterile injectable product, batch {batch} exceeded the established rejection threshold for visible particulate defects ({v}% against 0.30%). Production has initiated containment pending investigation.", None, None, None, None),
        ]},
    "R2": {
        "name": "Low fill weights late in the filling pump's calibration interval",
        "true_cause": "The filling pump calibration interval on FL-01 was doubled from 90 to 180 days in September 2025. Pump delivery drifts low after about 110 days. Every event fell late in an interval and stopped after each calibration.",
        "link": "equipment FL-01 and days since its last calibration in the maintenance logbook", "step": "filling", "equipment": "FL-01",
        "cases": [
            ("minor", "In-process fill weight checks from needles 3 and 4 were below the lower alert limit on three consecutive checks. Mean fill {v}% below target.", "Pump speed entered incorrectly at set-up.", "Operator error", "Set-up corrected. Units filled since the last good check segregated and weight-checked. Operator retrained.", "No similar events found in the previous 12 months."),
            ("major", "Fill weights trended down through the run and reached the alert limit mid-run. Mean fill {v}% below target. 1,150 units segregated.", "Wear of the pump tubing.", "Equipment", "Tubing replaced. Segregated units 100% weight-checked.", "One earlier fill weight alert attributed to a set-up error. Not considered related."),
            ("minor", "Fill weight alert at the second in-process check. Mean fill {v}% below target.", "In-process check frequency not followed at the start of the run, so the low fill was found late.", "Operator error", "Operators retrained. CAPA opened to retrain all filling operators on set-up and fill weight checks.", "Two earlier fill weight alerts in the last three months. Common factor identified as operator practice."),
            ("major", "Low fill weights on all needles from the first in-process check. Mean fill {v}% below target. Start of the run segregated.", "Viscosity difference between bulk lots.", "Material", "Pump speed adjusted within the validated range. Segregated units weight-checked.", "Earlier events were addressed by the retraining CAPA, which was verified effective. This event has a different cause."),
            ("minor", "Fill weight below the alert limit on needle 2 at two checks. Mean fill {v}% below target.", "Set-up error by the operator.", "Operator error", "Set-up corrected and operator coached.", "Retraining CAPA was verified effective. Treated as an isolated lapse."),
        ],
        "capa": {"case": 2, "action": "Retrain all filling operators on line set-up and in-process fill weight checks.",
                 "check": "No fill weight alerts in the four batches filled in the 30 days after retraining.", "result": "Effective"}},
    "R3": {
        "name": "Grade A environmental monitoring excursions during interventions on night shift",
        "true_cause": "The stopper bowl on FL-01 jams often and the SOP gives no method for clearing it through the glove ports. Night shift, with the least supervision, clears jams with many interventions. Each excursion was closed as individual aseptic technique.",
        "link": "shift C filling runs with a high intervention count at FL-01", "step": "filling", "equipment": "FL-01",
        "cases": [
            ("major", "Grade A settle plate at the stopper bowl position recovered {v} CFU against a limit of less than 1 during filling.", "Aseptic technique of one operator during a stopper bowl intervention.", "Operator error", "Operator retrained and observed for three runs.", "No Grade A excursions in the previous 12 months."),
            ("major", "Active air sample in the filling zone recovered {v} CFU. Glove print of one operator recovered 1 CFU.", "Gowning practice of the operator.", "Operator error", "Operator requalified in gowning.", "One earlier excursion involving a different operator. Judged unrelated."),
            ("major", "Contact plate from the RABS glove at port 3 recovered {v} CFU after an intervention.", "Operator did not disinfect gloves before the intervention.", "Operator error", "CAPA opened to requalify night shift operators in aseptic technique, with supervisor observation of interventions.", "Two earlier excursions on the same shift. Common factor identified as aseptic technique."),
            ("major", "Settle plate at the needle position recovered {v} CFU during the run.", "Disinfectant contact time not achieved during RABS sanitisation before the run.", "Procedure", "Sanitisation repeated with timed contact. Shift re-briefed.", "Earlier excursions were addressed by the requalification CAPA, verified effective. Different cause."),
            ("critical", "{v} CFU recovered across settle plates at two Grade A positions in a run with 14 recorded interventions. Organisms identified as skin flora.", "Aseptic technique of the operator performing the interventions.", "Operator error", "Batch rejected. Operator removed from aseptic duties pending requalification.", "Earlier excursions reviewed. Each had an individual cause that was corrected."),
            ("major", "Active air sample at the stopper bowl recovered {v} CFU during filling.", "No root cause identified. Considered an isolated recovery.", "Unknown", "Additional monitoring for the next three runs.", "Previous excursions closed with corrective actions completed."),
        ],
        "capa": {"case": 2, "action": "Requalify all night shift filling operators in aseptic technique. Supervisor to observe interventions for one month.",
                 "check": "No Grade A excursions in the five batches filled in the 30 days after requalification.", "result": "Effective"}},
    "R4": {
        "name": "Depyrogenation tunnel zone 3 low temperature alarms",
        "true_cause": "A heating element in zone 3 of DT-01 has been degrading since March 2026. Each alarm was reset with no fault found and the zone 3 minimum temperature has been falling batch by batch.",
        "link": "equipment DT-01, its corrective work orders, and the zone 3 temperature readings in batch records", "step": "depyrogenation", "equipment": "DT-01",
        "cases": [
            ("minor", "Zone 3 low temperature alarm on the depyrogenation tunnel for 40 seconds. Minimum {v} °C against a limit of 300 °C. Vials in the hot zone rejected.", "Transient caused by the infeed door being opened.", "Environment", "Alarm reset. Affected vials rejected.", "No similar events found in the previous 12 months."),
            ("major", "Zone 3 fell to {v} °C for about two minutes during the run. Two trays of vials had already passed to filling before the alarm was acted on.", "Belt overloaded by the operator, reducing heat recovery.", "Operator error", "Operator retrained on loading. Units from the two trays identified and rejected.", "One earlier alarm attributed to the infeed door. Not related."),
            ("minor", "Low temperature alarm in zone 3, minimum {v} °C. Maintenance attended.", "Thermocouple reading fluctuation. No fault found by maintenance.", "Equipment", "Alarm reset. Vials in the zone rejected.", "Two earlier alarms with different causes."),
            ("major", "Two zone 3 low temperature alarms in one run, minimum {v} °C. Run stopped and restarted.", "No root cause identified.", "Unknown", "Alarms reset. Exposed vials rejected.", "Earlier alarms were each closed with a cause. No trend identified."),
        ]},
    "R5": {
        "name": "Lyophilised cake defects and high moisture from a chamber leak",
        "true_cause": "The door gasket of LYO-01 has been leaking since late 2025. The chamber leak rate recorded before each cycle has risen steadily toward its limit. Events were closed as loading, stopper or operator causes.",
        "link": "equipment LYO-01 and the leak rate readings in batch records", "step": "lyophilisation", "equipment": "LYO-01",
        "cases": [
            ("major", "Collapsed and shrunken cakes in about 3% of vials from shelves 1 and 2 at unloading.", "Tray positioning during loading.", "Operator error", "Operator retrained on the loading pattern. Defective units removed at inspection.", "No similar events found in the previous 12 months."),
            ("major", "Meltback seen in vials from the door side of the chamber. Residual moisture result {v}% against a limit of 2.0%.", "Stoppers not dried sufficiently after sterilisation.", "Procedure", "Stopper drying time extended.", "One earlier cake defect event attributed to loading. Not related."),
            ("critical", "Residual moisture out of specification at {v}% against a limit of 2.0%.", "Secondary drying shortened because the operator acknowledged a pressure alarm.", "Operator error", "Batch rejected. Operator retrained on cycle alarms.", "Two earlier events with different causes."),
            ("major", "Chamber pressure rose during secondary drying and the pressure alarm sounded. Cakes with meltback found at unloading. Moisture {v}%.", "Door gasket not seated correctly.", "Equipment", "Gasket cleaned and re-seated. Leak test passed.", "Earlier events were attributed to loading, stoppers and an operator action."),
        ]},
    "R6": {
        "name": "Label reconciliation differences after reel splices",
        "true_cause": "The label counter on LB-01 miscounts at a reel splice. Every difference occurred in a run with a splice. Each was closed as a counting or documentation error.",
        "link": "equipment LB-01 and the reel splice count in batch records", "step": "labelling", "equipment": "LB-01",
        "cases": [
            ("minor", "Label reconciliation short by {v} labels at the end of the run.", "Counting error by the packaging operator.", "Operator error", "Recount performed and documented. Operator coached.", "No similar events found in the previous 12 months."),
            ("minor", "Label reconciliation over by {v} labels.", "Reel quantity on the supplier label was inaccurate.", "Material", "Supplier notified.", "One earlier difference attributed to counting."),
            ("minor", "Reconciliation short by {v} labels following a reel change.", "Damaged labels at the reel change not all recorded.", "Operator error", "Operator reminded to record damaged labels.", "Two earlier differences with different causes."),
            ("minor", "Label count difference of {v} at reconciliation.", "Entry error in the batch record.", "Operator error", "Record corrected with explanation.", "Previous differences were isolated."),
        ]},
    "R7": {
        "name": "Second-person verification signed late when compounding ends at shift change",
        "true_cause": "When compounding finishes within minutes of a shift change, the verifier leaves before signing and the handover procedure does not cover open verifications. Each case was closed as an individual lapse.",
        "link": "compounding steps that end within 30 minutes before a shift change", "step": "compounding", "equipment": None,
        "cases": [
            ("minor", "Second-person verification of the final excipient addition was not signed at the time. Signed on the following shift.", "Verifier forgot to sign.", "Operator error", "Verifier coached on contemporaneous entries.", "No similar events found in the previous 12 months."),
            ("minor", "Batch record review found the verification signature for the pH check dated the next day.", "Human error.", "Operator error", "Late entry explained and countersigned.", "One earlier late signature by a different person."),
            ("minor", "Verification of an addition in compounding left blank at the end of the step. Completed after the supervisor noticed at record review.", "Verifier was called away.", "Operator error", "Reminder given at the shift briefing.", "Two earlier late signatures. Different people involved."),
            ("minor", "Late second-person signature on the compounding step, {v} hours after the step ended.", "Human error.", "Operator error", "Individual retrained on batch record completion.", "Previous cases were individual lapses."),
            ("minor", "Second signature for mixing time verification missing when the record was handed to the next shift. Signed later.", "Oversight at handover.", "Operator error", "Individual coached.", "Previous cases closed with coaching."),
        ]},
    "R8": {
        "name": "Post-use filter integrity failures with the substitute filter supplier",
        "true_cause": "Filters from Norvane Filtration, used May to August 2026 during a shortage, fail the post-use test with this product at the standard wetting volume. Every failure used a Norvane lot. Each was closed as test set-up or handling.",
        "link": "material lot: filter lots beginning SF-N", "step": "filtration", "equipment": "SF-01",
        "cases": [
            ("major", "Post-use bubble point {v} psi against a minimum of 50. Repeat test after re-wetting passed at 51 psi.", "Insufficient wetting of the filter by the operator.", "Operator error", "Operator retrained on wetting. Repeat test accepted.", "No similar events found in the previous 12 months."),
            ("major", "Post-use integrity test failed at {v} psi and failed again on repeat. Third test after an extended flush passed.", "Leak at a tubing connection in the test set-up.", "Equipment", "Connection remade. Passing result accepted with quality approval.", "One earlier failure attributed to wetting. Not related."),
            ("critical", "Post-use filter integrity failed twice ({v} and 45 psi).", "Filter damaged by the operator during installation.", "Operator error", "Batch rejected. Operator retrained on filter installation.", "Two earlier failures passed on repeat testing and had different causes."),
        ]},
}

# --------------------------------------------------------------------------- one-off deviations

# key, classification, step (None = not tied to a batch step), equipment override, symptom, cause, category, correction
ONE_OFFS = [
    ("entry_correction", "minor", "dispensing", None, "A weight entry in the batch record was overwritten instead of corrected with a single line.", "Operator did not follow the correction practice.", "Operator error", "Entry corrected properly with explanation. Operator coached."),
    ("em_plate_late", "minor", None, "INC-02", "Environmental monitoring plates from the Grade C corridor were read {n} hours after the end of the incubation window.", "Plates were missed on the weekend reading list.", "Procedure", "Plates read with no growth. Weekend reading list now printed from the system."),
    ("gauge_overdue", "minor", None, "CV-02", "A pressure gauge on a compounding vessel was found {n} days past its calibration due date during a walk-round.", "The gauge was added during a modification and not entered in the calibration plan.", "Procedure", "Gauge calibrated and found within tolerance. Added to the plan."),
    ("glove_tear", "minor", "filling", None, "An operator noticed a tear in an outer glove during line set-up, before product was exposed.", "Glove caught on a clamp during assembly.", "Equipment", "Glove changed and hands disinfected. Clamp edge deburred."),
    ("line_clearance", "minor", "labelling", None, "A label from the previous batch was found under the labeller guard during line clearance.", "Guard area not included on the line clearance checklist.", "Procedure", "Label removed before start. Checklist updated to include the guard area."),
    ("balance_check", "minor", "dispensing", None, "The daily balance check read {n} mg outside tolerance.", "Balance not level after cleaning.", "Equipment", "Balance levelled and rechecked within tolerance before use."),
    ("wfi_conductivity", "minor", None, "WFI-01", "Conductivity alert on the water for injection loop for {n} minutes. Returned to normal without intervention.", "Air entered at a sample valve during sampling.", "Equipment", "Valve diaphragm replaced. Loop results reviewed, all within limits."),
    ("autoclave_abort", "minor", "stopper_prep", None, "Stopper autoclave cycle aborted on low steam pressure.", "Site steam supply dipped during boiler changeover.", "Environment", "Load reprocessed in a full validated cycle."),
    ("sample_label", "minor", None, "HPLC-04", "A QC sample was received in the laboratory with the wrong batch number on its label.", "Labels for two batches were printed together.", "Operator error", "Sample identity confirmed from the sampling record and relabelled. Labels now printed one batch at a time."),
    ("hplc_suitability", "minor", None, "HPLC-04", "System suitability failed for the assay run. No sample results were reported.", "Column at end of life.", "Equipment", "Column replaced and the run repeated successfully."),
    ("cold_room", "minor", None, "CR-01", "Cold room temperature reached {n} °C for 25 minutes against a limit of 8 °C.", "Door left ajar after a delivery.", "Operator error", "Stored materials assessed with no impact. Door alarm delay shortened."),
    ("late_ipc", "minor", "compounding", None, "The in-process pH check was performed {n} minutes later than the batch record specifies.", "The pH meter was in use for another batch.", "Procedure", "Result within limits. A second meter assigned to compounding."),
    ("glass_breakage", "minor", "filling", None, "A vial broke at the infeed turntable. Line stopped and cleared.", "A vial with a damaged base in the incoming lot.", "Material", "Line cleared per procedure. Units within the clearance zone removed."),
    ("capper_jam", "minor", "capping", None, "Capping machine jammed and {n} units were crushed.", "A deformed seal lodged in the chute.", "Material", "Jam cleared. Seal force rechecked and within range."),
    ("door_alarm", "minor", None, "AHU-03", "Differential pressure alarm between the Grade B room and the corridor for under one minute.", "Both airlock doors opened together during a material transfer.", "Operator error", "Pressure recovered. Staff reminded of the airlock interlock practice."),
    ("reagent_expiry", "minor", None, "HPLC-04", "An expired buffer solution was found on the bench in the QC laboratory. It had not been used.", "Weekly expiry check was missed.", "Procedure", "Solution discarded. Check added to the laboratory start-of-week list."),
    ("training_gap", "minor", "capping", None, "An operator ran the capping step before completing training on the latest SOP revision.", "Training assignment was issued after the SOP became effective.", "Procedure", "Operator trained. Step reviewed and found correctly performed."),
    ("print_quality", "minor", "labelling", None, "Lot number print was faint on {n} labels found at the in-process check.", "Printer ribbon near its end.", "Equipment", "Ribbon changed. Affected labels removed and reconciled."),
    ("gasket_check", "minor", "filtration", None, "A filter housing gasket was found nicked at the pre-use check.", "Damage during storage.", "Material", "Gasket replaced before use."),
    ("power_dip", "minor", "inspection", None, "A short power dip stopped the inspection machine mid-batch.", "Utility supply disturbance.", "Environment", "Machine restarted and challenge set repeated. Units in the machine re-inspected."),
    ("washer_pressure", "minor", "vial_washing", None, "WFI pressure at the vial washer dropped below its set point for {n} seconds.", "A second user point was opened at the same time.", "Environment", "Vials washed during the drop were rewashed."),
    ("sampling_qty", "minor", "inspection", None, "The AQL sample taken after inspection was {n} units short of the plan.", "Sample table for the new batch size not used.", "Operator error", "Additional units sampled and inspected."),
    ("logbook_entry", "minor", None, "CP-01", "The equipment logbook for the capping machine had no entry for one cleaning.", "Entry missed at the end of shift.", "Operator error", "Cleaning confirmed from the batch record. Late entry made."),
    ("temp_probe", "minor", "compounding", None, "The compounding vessel temperature display froze for {n} minutes.", "Loose probe connector.", "Equipment", "Connector secured. Temperature confirmed with a reference probe."),
    ("pest_trap", "minor", None, "CR-01", "An insect was found in a monitoring trap in the warehouse receiving bay.", "Dock door seal worn.", "Environment", "Seal replaced. No activity in adjacent traps."),
    ("gown_stock", "minor", "filling", None, "Sterile gowns of one size ran out and the start of filling was delayed {n} minutes.", "Stock level not checked at the previous shift.", "Procedure", "Stock replenished. Minimum stock added to the shift checklist."),
    # major
    ("assay_lab_error", "major", None, "HPLC-04", "Assay result out of specification at {n}% of label claim.", "Laboratory investigation confirmed a dilution error by the analyst. Retest by a second analyst passed.", "Operator error", "Original result invalidated with documented evidence. Analyst retrained."),
    ("bioburden", "major", "filtration", None, "Pre-filtration bioburden of {n} CFU/100 mL against an action limit of 10.", "A sample valve on the compounding vessel was not steamed before sampling. Confirmed by resample and valve swab.", "Procedure", "Filtration validated for this load. Valve steaming added as a recorded step."),
    ("needle_block", "major", "filling", None, "Needle 5 delivered low fill weights from mid-run. {n} units segregated.", "Partial blockage of the needle by a fragment of silicone tubing, found on strip-down.", "Equipment", "Needle replaced. Segregated units weight-checked. Tubing cutting tool replaced."),
    ("glass_particles", "major", "inspection", None, "Particulate reject rate of 0.{n}% against the 0.30% limit. Particles identified as glass.", "A vial breakage inside the filling zone was not followed by full clearance. Particle identification by microscopy matched the vial glass.", "Operator error", "Batch re-inspected. Clearance zone for breakages enlarged."),
    ("hepa_excursion", "major", "filling", None, "Grade B settle plate recovered {n} CFU against an action limit of 5 on the day after a HEPA filter change.", "Room not fully sanitised after the filter change. Recovery matched organisms from the ceiling void.", "Procedure", "Room sanitised and re-monitored. Sanitisation after ceiling work made a release condition."),
    ("hold_time", "major", "filtration", None, "Bulk solution held {n} hours before filtration against a validated hold time of 24 hours.", "Filling line set-up was delayed by a late parts sterilisation.", "Procedure", "Additional bioburden and endotoxin testing passed. Scheduling rule added."),
    ("mixing_speed", "major", "compounding", None, "Mixer speed ran at {n} rpm against a range of 180 to 220 for part of the mixing step.", "Wrong recipe selected at the vessel panel.", "Operator error", "Mixing repeated within range. Recipe selection now needs a second-person check."),
    ("closure_integrity", "major", "capping", None, "Container closure integrity test failed for {n} of 20 samples.", "Capping head 2 set too high after a changeover.", "Equipment", "Head reset and verified. Units from head 2 identified and rejected."),
    ("label_revision", "major", "labelling", None, "Labels of a superseded revision were issued to the line.", "Old revision not removed from the label store when the new one was approved.", "Procedure", "Caught at line clearance before use. Label store reconciled."),
    ("chiller_trip", "major", "lyophilisation", None, "Shelf temperature rose {n} °C above set point for 20 minutes during primary drying.", "Chiller tripped on a cooling water flow switch.", "Equipment", "Product temperature stayed below the critical temperature. Flow switch replaced."),
    ("pre_use_integrity", "major", "filtration", None, "Pre-use filter integrity test failed. Repeat after full wetting passed.", "Wetting volume was below the specified volume. Confirmed from the flush record.", "Operator error", "Wetting repeated correctly. Flush volume now recorded by a second person."),
    ("belt_speed", "major", "depyrogenation", None, "Tunnel belt speed alarm. Belt ran {n}% fast for three minutes.", "Drive encoder fault.", "Equipment", "Encoder replaced. Vials that passed during the alarm rejected."),
    ("seal_force", "major", "capping", None, "Residual seal force below range on head 4 at the hourly check.", "Worn spring in the capping head.", "Equipment", "Spring replaced. Units since the last good check rejected."),
    # critical
    ("sterility_positive", "critical", None, "INC-02", "Sterility test positive for one of the test containers.", "Laboratory error excluded. A pinhole was found in the RABS glove at port 2 on integrity testing after the run.", "Equipment", "Batch rejected. Glove integrity test added before every run."),
]


# --------------------------------------------------------------------------- readings and lab results

def add_readings(batches: list[dict], fl_cal: list[date]) -> None:
    for b in batches:
        spec, f = PRODUCTS[b["product"]], b["flags"]
        fill_day = step_of(b, "filling")["start"].date()

        def reading(key: str, parameter: str, value: float, unit: str, low: float | None, high: float | None, digits: int = 1) -> None:
            value = round(value, digits)
            ok = (low is None or value >= low) and (high is None or value <= high)
            step_of(b, key)["readings"].append({"parameter": parameter, "value": value, "unit": unit, "low": low, "high": high, "in_spec": ok})

        reading("dispensing", "Balance check difference", rng.uniform(-0.03, 0.03), "g", -0.05, 0.05, 2)
        reading("vial_washing", "WFI pressure", rng.uniform(2.6, 3.4), "bar", 2.5, 4.0)
        zone3 = rng.gauss(318, 4)
        if fill_day >= date(2026, 3, 1):          # R4: the element is degrading
            months = (fill_day - date(2026, 3, 1)).days / 30
            zone3 = rng.gauss(310 - 0.6 * months, 2.5)
        if "R4" in f:
            zone3 = [298, 296, 299, 297][f["R4"]]
        reading("depyrogenation", "Zone 3 minimum temperature", max(zone3, 301) if "R4" not in f else zone3, "°C", 300, None, 0)
        reading("stopper_prep", "F0", rng.uniform(17, 24), "min", 15, None)
        ph_lo, ph_hi = spec["ph"]
        reading("compounding", "pH", rng.uniform(ph_lo + 0.1, ph_hi - 0.1), "", ph_lo, ph_hi, 2)
        reading("filtration", "Pre-filtration bioburden", rng.choice([0, 0, 1, 1, 2, 3]), "CFU/100 mL", None, 10, 0)
        bubble = rng.uniform(53, 58)
        if "R8" in f:
            bubble = [46, 47, 44][f["R8"]]
        reading("filtration", "Post-use bubble point", bubble, "psi", 50, None, 0)
        since = (fill_day - max(c for c in fl_cal if c <= fill_day)).days
        drift = 0.012 * max(0, since - 60) + rng.gauss(0, 0.15)          # percent below target
        if "R2" in f:
            drift = [1.2, 1.5, 1.1, 1.6, 1.3][f["R2"]]
        reading("filling", "Mean fill weight, difference from target", -drift, "%", -2.0, 2.0, 2)
        cfu = 0
        interventions = rng.randint(2, 6) + (rng.randint(2, 5) if b["fill_shift"] == "C" else 0)
        if "R3" in f:
            cfu = [1, 2, 3, 1, 4, 2][f["R3"]]
            interventions = [9, 11, 12, 10, 14, 9][f["R3"]]
        reading("filling", "Grade A viable count, total", cfu, "CFU", None, 0, 0)
        reading("filling", "Interventions recorded", interventions, "count", None, None, 0)
        if spec["lyo"]:
            leak = rng.gauss(0.008, 0.001)
            if fill_day >= date(2025, 11, 1):   # R5: the gasket leak grows
                months = (fill_day - date(2025, 11, 1)).days / 30
                leak = 0.009 + 0.0008 * months + rng.gauss(0, 0.0006)
            reading("lyophilisation", "Chamber leak rate", min(leak, 0.0198), "mbar·L/s", None, 0.020, 4)
        reading("capping", "Residual seal force", rng.uniform(72, 98), "N", 60, 110, 0)
        particulate = rng.uniform(0.04, 0.16)
        if "R1" in f:
            particulate = [0.41, 0.38, 0.52, 0.47, 0.44][f["R1"]]
        reading("inspection", "Particulate reject rate", particulate, "%", None, 0.30, 2)
        reading("inspection", "Total reject rate", particulate + rng.uniform(0.3, 1.1), "%", None, 2.0, 2)
        splices = rng.choice([0, 0, 0, 1])
        diff = 0
        if "R6" in f:
            splices, diff = rng.choice([1, 2]), [-6, 4, -12, -3][f["R6"]]
        reading("labelling", "Reel splices", splices, "count", None, None, 0)
        reading("labelling", "Label reconciliation difference", diff, "labels", 0, 0, 0)
        if "R7" in f:
            comp = step_of(b, "compounding")
            comp["verified_at"] = comp["end"] + timedelta(hours=[9, 21, 14, 26, 11][f["R7"]])

        size = spec["size"]
        actual = int(size * rng.uniform(0.955, 0.985))
        b["yield"] = {"theoretical_units": size, "actual_units": actual, "percent": round(100 * actual / size, 1), "low": 94.0, "high": 100.0}
        release = b["end"] + timedelta(days=rng.randint(14, 21))
        b["released_on"] = release.date() if release.date() <= TODAY else None
        if b["released_on"] is None:
            b["status"] = "Awaiting release"


def build_lab_results(batches: list[dict], people: list[dict]) -> list[dict]:
    qc = [p["id"] for p in people if p["role"] == "QC analyst"]
    micro = [p["id"] for p in people if p["role"] == "Microbiology analyst"]
    rows = []
    for b in batches:
        spec, f = PRODUCTS[b["product"]], b["flags"]
        day = b["end"].date() + timedelta(days=rng.randint(2, 5))
        if day > TODAY:
            continue

        def add(test: str, value, unit: str, limit: str, ok: bool, analyst: str, offset: int = 0) -> None:
            rows.append({"batch_id": b["id"], "test": test, "value": str(value), "unit": unit, "limit": limit, "passed": ok,
                         "analyst": analyst, "tested_on": day + timedelta(days=offset)})

        add("Sterility", "No growth", "", "No growth", True, rng.choice(micro), 14)
        endo = round(rng.uniform(0.03, 0.12), 2)
        add("Bacterial endotoxins", endo, "EU/mL", "≤ 0.50", True, rng.choice(micro))
        if b["flags"].get("skip_particles") is None:
            add("Sub-visible particles ≥ 10 µm", rng.randint(180, 900), "per container", "≤ 6000", True, rng.choice(qc))
        add("Assay", round(rng.uniform(97.5, 102.5), 1), "% of label claim", "95.0 to 105.0", True, rng.choice(qc), 1)
        lo, hi = spec["ph"]
        add("pH", round(rng.uniform(lo + 0.1, hi - 0.1), 2), "", f"{lo} to {hi}", True, rng.choice(qc))
        if spec["lyo"]:
            moisture = round(rng.uniform(0.7, 1.3), 1)
            if "R5" in f:
                moisture = [1.6, 1.9, 2.4, 1.8][f["R5"]]
            add("Residual moisture", moisture, "%", "≤ 2.0", moisture <= 2.0, rng.choice(qc), 1)
        else:
            add("Extractable volume", round(float(spec["vial"].split()[0]) * rng.uniform(1.01, 1.04), 2), "mL", f"≥ {spec['vial'].split()[0]}", True, rng.choice(qc))
    return rows


# --------------------------------------------------------------------------- deviations

def build_deviations(batches: list[dict], problems: dict[str, list[dict]], people: list[dict],
                     work_orders: list[dict], lab_results: list[dict]) -> tuple[list[dict], dict]:
    by_role = lambda role: [p["id"] for p in people if p["role"] == role]
    engineers, qa = by_role("Operations engineer"), by_role("QA specialist")
    qc, micro, techs = by_role("QC analyst"), by_role("Microbiology analyst"), by_role("Maintenance technician")
    sup = {s: next(p["id"] for p in people if p["role"] == "Shift supervisor" and p["shift"] == s) for s in "ABC"}
    devs: list[dict] = []
    per_batch: dict[str, int] = {}

    def make(raised: datetime, raised_by: str, batch: dict | None, step: str | None, equipment: str | None, cls: str,
             symptom: str, cause: str | None, category: str | None, correction: str | None, before: str | None, **extra) -> dict:
        d = {"raised_at": raised, "raised_by": raised_by, "batch_id": batch["id"] if batch else None, "step": step,
             "equipment_id": equipment, "classification": cls, "symptom": symptom, "stated_cause": cause,
             "stated_root_cause_category": category, "correction": correction, "occurred_before": before,
             "owner": rng.choice(engineers), "approver": rng.choice(qa), "capa": None, **extra}
        devs.append(d)
        if batch:
            per_batch[batch["id"]] = per_batch.get(batch["id"], 0) + 1
        return d

    # Recurring problems
    values = {"R1": [0.41, 0.38, 0.52, 0.47, 0.44], "R2": [1.2, 1.5, 1.1, 1.6, 1.3], "R3": [1, 2, 3, 1, 4, 2],
              "R4": [298, 296, 299, 297], "R5": [None, 1.9, 2.4, 1.8], "R6": [6, 4, 12, 3], "R7": [None, None, None, 26, None], "R8": [46, 47, 44]}
    for key, group in problems.items():
        spec = PROBLEMS[key]
        for i, b in enumerate(group):
            cls, symptom, cause, category, correction, before = spec["cases"][i]
            st = step_of(b, spec["step"])
            raised = st["end"] - timedelta(minutes=rng.randint(20, 200))
            if key == "R7":
                raised = st["verified_at"] + timedelta(hours=rng.randint(2, 30))
            if key == "R5" and i in (1, 2):
                raised = b["end"] + timedelta(days=4)
            raiser = sup[shift_at(st["start"])] if key in ("R3", "R7") else st["operator"]
            if key == "R5" and i in (1, 2):
                raiser = rng.choice(qc)
            d = make(raised, raiser, b, spec["step"], spec["equipment"] or st["equipment"], cls,
                     symptom.format(v=values[key][i], batch=b["id"]), cause, category, correction, before, problem=key, case=i)
            if cls == "critical":
                b["status"] = "Rejected"
            capa = spec.get("capa")
            if capa and capa["case"] == i:
                d["capa"] = {"action": capa["action"], "effectiveness_check": {"plan": capa["check"], "result": capa["result"]}}
    demo = next(d for d in devs if d.get("problem") == "R1" and d["case"] == 4)
    demo_batch = batches[-1]
    demo_batch["status"] = "Quarantined"
    demo["raised_at"] = step_of(demo_batch, "inspection")["end"] - timedelta(minutes=40)

    # Work orders that followed the recurring problems (the site's own superficial responses)
    def wo(eq: str, day: date, text: str, status: str = "Completed") -> None:
        work_orders.append({"equipment_id": eq, "date": day, "type": "Corrective", "technician": rng.choice(techs), "description": text,
                            "status": status, "completed_on": day if status == "Completed" else None})
    for i, b in enumerate(problems["R4"]):
        day = step_of(b, "depyrogenation")["end"].date()
        text = ["Zone 3 low temperature alarm reported. Alarm reset, no fault found. Returned to service.",
                "Zone 3 low temperature alarm. Belt loading checked with operations. No equipment fault found.",
                "Zone 3 low temperature alarm. Thermocouple connections checked. Heater element resistance to be measured at next shutdown.",
                "Repeat zone 3 alarms. Alarm reset. Controller parameters checked, no change made."][i]
        wo("DT-01", day + timedelta(days=1), text, "Open" if i == 2 else "Completed")      # deliberate gap: never closed out
    for i, b in enumerate(problems["R5"]):
        if i in (0, 3):
            wo("LYO-01", step_of(b, "lyophilisation")["end"].date() + timedelta(days=2),
               "Door gasket inspected. Gasket cleaned and re-seated. Leak test passed at 0.018 mbar·L/s." if i == 3
               else "Shelf levelling checked after cake defects reported. Shelves level. No fault found.")
    for i, b in enumerate(problems["R1"][:4]):
        if i == 3:
            wo("FL-01", step_of(b, "inspection")["end"].date() + timedelta(days=3), "Stopper bowl vibration amplitude reduced from 78% to 60% at the request of operations.")
    wo("FL-01", step_of(problems["R2"][1], "filling")["end"].date() + timedelta(days=1), "Filling pump tubing replaced at the request of operations following low fill weights.")

    # One-offs
    minor = [t for t in ONE_OFFS if t[1] == "minor"]
    major = [t for t in ONE_OFFS if t[1] == "major"]
    critical = [t for t in ONE_OFFS if t[1] == "critical"]
    plan = []
    counts: dict[str, int] = {}
    def draw(pool: list, n: int, cap: int) -> None:
        while n:
            t = rng.choice(pool)
            if counts.get(t[0], 0) < cap:
                counts[t[0]] = counts.get(t[0], 0) + 1
                plan.append(t); n -= 1
    draw(minor, 94, 4); draw(major, 19, 2); draw(critical, 1, 1)
    rng.shuffle(plan)
    recent_needed = 7
    for idx, (key, cls, step, eq, symptom, cause, category, correction) in enumerate(plan):
        recent = idx < recent_needed and cls != "critical"
        cands = [b for b in batches[:-1] if (not step or step in {s["step"] for s in b["steps"]}) and per_batch.get(b["id"], 0) < 2
                 and b["end"].date() + timedelta(days=3) < TODAY]
        if recent:
            cands = [b for b in cands if b["start"].date() >= date(2026, 11, 8)] or cands[-6:]
        elif key == "sterility_positive":
            cands = [b for b in cands if date(2025, 5, 1) < b["start"].date() < date(2025, 9, 1) and not b["flags"]]
        b = rng.choice(cands)
        n = {"em_plate_late": rng.randint(5, 20), "gauge_overdue": rng.randint(12, 60), "balance_check": rng.randint(6, 14), "wfi_conductivity": rng.randint(3, 12),
             "cold_room": rng.randint(9, 12), "late_ipc": rng.randint(20, 55), "capper_jam": rng.randint(8, 30), "print_quality": rng.randint(15, 80),
             "washer_pressure": rng.randint(20, 90), "sampling_qty": rng.randint(5, 30), "temp_probe": rng.randint(4, 15), "gown_stock": rng.randint(25, 70),
             "assay_lab_error": rng.choice([92.1, 93.4, 106.8]), "bioburden": rng.randint(14, 32), "needle_block": rng.randint(400, 1300),
             "glass_particles": rng.randint(34, 46), "hepa_excursion": rng.randint(7, 12), "hold_time": rng.randint(26, 31), "mixing_speed": rng.choice([140, 150, 260]),
             "closure_integrity": rng.randint(2, 4), "chiller_trip": rng.randint(4, 8), "belt_speed": rng.randint(12, 25)}.get(key, 0)
        if step:
            st = step_of(b, step)
            raised = st["start"] + (st["end"] - st["start"]) * rng.uniform(0.2, 0.95)
            raiser, equipment = rng.choice([st["operator"], sup[shift_at(st["start"])]]), eq or st["equipment"]
            batch = b
        else:
            raised = datetime.combine(b["end"].date() + timedelta(days=rng.randint(0, 3)), datetime.min.time()) + timedelta(hours=rng.randint(8, 16), minutes=rng.randint(0, 59))
            lab = eq in ("HPLC-04", "INC-02")
            raiser = rng.choice(micro if eq == "INC-02" else qc) if lab else rng.choice(techs + list(sup.values()))
            equipment = eq
            batch = b if key in ("assay_lab_error", "sterility_positive", "sample_label", "hplc_suitability") else None
        before = rng.choice(["No similar events found in the previous 12 months.", "No similar events found in the previous 12 months.",
                             "One event of the same type in the previous 12 months, with a different confirmed cause. No trend.",
                             "Deviation history for this equipment reviewed. No related events."])
        d = make(raised, raiser, batch, step, equipment, cls, symptom.format(n=n), cause, category, correction, before, template=key)
        if key == "glass_particles":
            next(r for r in step_of(b, "inspection")["readings"] if r["parameter"] == "Particulate reject rate").update(value=n / 100, in_spec=False)
        if key == "assay_lab_error":
            lab_results.append({"batch_id": b["id"], "test": "Assay", "value": str(n), "unit": "% of label claim", "limit": "95.0 to 105.0", "passed": False,
                                "analyst": rng.choice(qc), "tested_on": raised.date(), "note": "Invalidated by laboratory investigation. See retest."})
        if key == "sterility_positive":
            b["status"] = "Rejected"
            next(r for r in lab_results if r["batch_id"] == b["id"] and r["test"] == "Sterility").update(value="Growth in 1 container", passed=False)
        if cls == "critical" or (cls == "major" and rng.random() < 0.55):
            d["capa"] = {"action": {"sterility_positive": "Introduce a glove integrity test before every filling run and replace all RABS gloves on a fixed schedule.",
                                    "assay_lab_error": "Add a second-analyst check of dilutions for assay testing.",
                                    "bioburden": "Add sample valve steaming as a recorded, verified step in compounding.",
                                    "label_revision": "Introduce a controlled withdrawal step for superseded label revisions."}.get(key, f"Make the correction permanent: {correction.split('.')[-2].strip() if correction.count('.') > 1 else correction}"),
                         "effectiveness_check": {"plan": "No recurrence in the 90 days after implementation.", "result": "Effective"}}

    # Dates, states, identifiers
    devs.sort(key=lambda d: d["raised_at"])
    seq: dict[int, int] = {}
    open_states = ["Awaiting QA approval", "Awaiting QA approval", "Investigating", "Investigating", "Investigating", "Open", "Open"]
    recent = [d for d in devs if d is not demo][-len(open_states):]
    for d in devs:
        year = d["raised_at"].year
        seq[year] = seq.get(year, 0) + 1
        d["id"] = f"DEV-{year}-{seq[year]:04d}"
        d["state"] = "Closed"
        days = rng.choice([9, 12, 15, 18, 21, 24, 26, 28, 29, 30, 33, 41])
        d["closed_at"] = (d["raised_at"] + timedelta(days=days)).date()
        if d is demo:
            d["state"] = "Open"
        elif d in recent:
            d["state"] = open_states[recent.index(d)]
        if d["state"] != "Closed" or d["closed_at"] > TODAY:
            d["closed_at"] = None
            if d["state"] == "Closed":
                d["state"] = "Awaiting QA approval"
        if d["state"] in ("Open", "Investigating"):
            d["approver"] = None
            d["stated_cause"] = d["stated_root_cause_category"] = d["correction"] = d["occurred_before"] = None
            d["capa"] = None
        if d["capa"]:
            n = sum(1 for x in devs if x.get("capa") and "id" in x["capa"]) + 1
            opened = d["raised_at"].date() + timedelta(days=rng.randint(10, 25))
            checked = opened + timedelta(days=rng.randint(45, 100))
            d["capa"] = {"id": f"CAPA-{d['raised_at'].year}-{n:03d}", "opened_on": opened, **d["capa"]}
            d["capa"]["effectiveness_check"]["performed_on"] = checked if checked <= TODAY else None
            if checked > TODAY or d["state"] != "Closed":
                d["capa"]["effectiveness_check"]["result"] = "Pending"

    key = {"problems": [], "one_offs": [], "gaps": []}
    for name, spec in PROBLEMS.items():
        members = sorted((d for d in devs if d.get("problem") == name), key=lambda d: d["case"])
        key["problems"].append({"id": name, "name": spec["name"], "true_cause": spec["true_cause"], "link": spec["link"],
                                "deviations": [d["id"] for d in members], "batches": [d["batch_id"] for d in members],
                                "has_capa": any(d["capa"] for d in members)})
    key["one_offs"] = [{"id": d["id"], "template": d["template"]} for d in devs if "template" in d]
    return devs, key


# --------------------------------------------------------------------------- deliberate gaps, training, output

def add_training_and_gaps(people: list[dict], batches: list[dict], problems: dict, lab_results: list[dict], key: dict) -> None:
    for p in people:
        if p["role"] in ("Filling operator", "Shift supervisor"):
            for sop, *_ in SOPS:
                if sop[:6] in ("SOP-MF", "SOP-BR", "SOP-CP", "SOP-AS", "SOP-LY", "SOP-VI", "SOP-PK"):
                    p["training"].append({"sop": sop, "completed_on": date(2024, rng.randint(6, 11), rng.randint(1, 28))})
    demo = batches[-1]
    charger = step_of(demo, "stopper_prep")["operator"]
    person = next(p for p in people if p["id"] == charger)
    person["training"] = [t for t in person["training"] if t["sop"] != "SOP-CP-003"]
    key["gaps"].append({"kind": "training record", "where": f"people {charger}", "detail": f"No training record for SOP-CP-003 for the operator who ran stopper sterilisation on {demo['id']}."})

    second = problems["R1"][1]
    before = len(lab_results)
    lab_results[:] = [r for r in lab_results if not (r["batch_id"] == second["id"] and r["test"].startswith("Sub-visible"))]
    if len(lab_results) < before:
        key["gaps"].append({"kind": "lab result", "where": f"lab_results for {second['id']}", "detail": "Sub-visible particle result was never recorded for this batch."})

    r3 = problems["R3"][3]
    step_of(r3, "filling")["verified_by"] = None
    step_of(r3, "filling")["verified_at"] = None
    key["gaps"].append({"kind": "batch record signature", "where": f"batch_records {r3['id']} filling step", "detail": "Second-person verification of the filling step is blank."})
    key["gaps"].append({"kind": "work order", "where": "work_orders DT-01", "detail": "The corrective work order after the third zone 3 alarm was never closed out and the promised element resistance check has no record."})


def serialise(obj):
    if isinstance(obj, (datetime, date)):
        return iso(obj)
    raise TypeError(type(obj))


def main() -> None:
    people = build_people()
    batches = build_batches(people)
    work_orders, fl_cal = build_work_orders(people)
    problems = choose_problem_batches(batches, fl_cal)
    add_readings(batches, fl_cal)
    lab_results = build_lab_results(batches, people)
    deviations, key = build_deviations(batches, problems, people, work_orders, lab_results)
    add_training_and_gaps(people, batches, problems, lab_results, key)

    work_orders.sort(key=lambda w: (w["date"], w["equipment_id"]))
    seq: dict[int, int] = {}
    for w in work_orders:
        yy = w["date"].year % 100
        seq[yy] = seq.get(yy, 0) + 1
        w["id"] = f"WO-{yy:02d}-{seq[yy]:05d}"
    lab_results.sort(key=lambda r: (r["tested_on"], r["batch_id"], r["test"]))
    for i, r in enumerate(lab_results, 1):
        r["id"] = f"LR-{i:06d}"

    # Free text, if it has been written
    text_path = OUT / "deviation_text.json"
    text = json.loads(text_path.read_text(encoding="utf-8")) if text_path.exists() else {}
    out_devs = []
    for d in deviations:
        t = text.get(d["id"], {})
        closed_like = d["state"] in ("Closed", "Awaiting QA approval")
        sections = {
            "event_and_containment": t.get("event_and_containment") or (d["symptom"] if d["state"] != "Open" else None),
            "impact_and_classification": t.get("impact_and_classification") if closed_like else None,
            "root_cause_and_correction": t.get("root_cause_and_correction") or (f"{d['stated_cause']} {d['correction']}" if closed_like else None),
            "occurred_before": t.get("occurred_before") or (d["occurred_before"] if closed_like else None),
            "capa_decision": t.get("capa_decision") or (("CAPA opened. " + d["capa"]["action"] if d["capa"] else "No CAPA required. The correction addresses the cause.") if closed_like else None),
        }
        out_devs.append({"id": d["id"], "raised_at": d["raised_at"], "raised_by": d["raised_by"], "batch_id": d["batch_id"],
                         "step": d["step"], "equipment_id": d["equipment_id"], "description": t.get("description") or d["symptom"],
                         "classification": d["classification"], "state": d["state"], "stated_root_cause_category": d["stated_root_cause_category"],
                         "sections": sections, "capa": d["capa"], "owner": d["owner"], "approver": d["approver"], "closed_at": d["closed_at"],
                         "facts": {k: d[k] for k in ("symptom", "stated_cause", "correction", "occurred_before")}})

    out_batches = [{"id": b["id"], "product": b["product"], "process_order": b["process_order"], "start": b["start"], "end": b["end"],
                    "status": b["status"], "released_on": b["released_on"],
                    "document": {"batch_size_units": PRODUCTS[b["product"]]["size"], "materials": b["materials"], "steps": b["steps"],
                                 "yield": b["yield"],
                                 "signatures": [{"meaning": "Operations review", "person": deviations[0]["owner"], "date": b["end"].date() + timedelta(days=2)}]
                                 + ([{"meaning": "Quality release", "person": deviations[0]["approver"], "date": b["released_on"]}] if b["released_on"] and b["status"] == "Released" else [])}}
                   for b in batches]
    equipment = [{"id": i, "name": n, "type": t, "area": a} for i, n, t, a in EQUIPMENT]
    sops = [{"id": i, "title": t, "sections": [{"number": n, "heading": h, "text": x} for n, h, x in secs]} for i, t, secs in SOPS]

    OUT.mkdir(parents=True, exist_ok=True)
    for name, rows in (("people", people), ("equipment", equipment), ("work_orders", work_orders), ("sops", sops),
                       ("batch_records", out_batches), ("lab_results", lab_results), ("deviations", out_devs)):
        (OUT / f"{name}.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1, default=serialise) + "\n", encoding="utf-8")
        print(f"{name}: {len(rows)}")
    (OUT / "answer_key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1, default=serialise) + "\n", encoding="utf-8")

    cls = {c: sum(1 for d in out_devs if d["classification"] == c) for c in ("minor", "major", "critical")}
    states = {s: sum(1 for d in out_devs if d["state"] == s) for s in sorted({d["state"] for d in out_devs})}
    print("classification:", cls)
    print("states:", states)
    print("recurring problems:", {p["id"]: len(p["deviations"]) for p in key["problems"]}, "| one-offs:", len(key["one_offs"]), "| gaps:", len(key["gaps"]))
    print("deviations with a CAPA:", sum(1 for d in out_devs if d["capa"]))


if __name__ == "__main__":
    main()
