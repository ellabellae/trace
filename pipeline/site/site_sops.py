"""The simulated site's SOPs.

Everything here is invented. Nothing describes a real company, product or person.

The site has two long product SOPs, each covering the whole fill process from
dispensing to labelling and packaging, and five site-wide SOPs. Each numbered
line of an SOP is one entry: (number, heading, text).

The product SOPs replaced ten short process-step SOPs. Those, and the first
version of SOP-BR-002, are kept in LEGACY because deviations depend on their
exact wording: the new text is built from the old sentences, and build_sops()
refuses to return SOPs in which an old sentence no longer appears word for word.

This module draws no random numbers.

Usage (prints the entry counts and the old-to-new section mapping):
  python pipeline/site/site_sops.py
"""

from __future__ import annotations

import re

MMR_SOP = "SOP-FP-013"
VAR_SOP = "SOP-FP-014"
PRODUCT_SOP = {
    "MMR vaccine, live, freeze-dried": MMR_SOP,
    "Varicella vaccine, live, freeze-dried": VAR_SOP,
    "MMRV vaccine, live, freeze-dried": VAR_SOP,
}
PRODUCT_SOP_TITLE = {
    MMR_SOP: "Fill process for MMR vaccine, live, freeze-dried",
    VAR_SOP: "Fill process for Varicella and MMRV vaccines, live, freeze-dried",
}

# Batch record step -> the procedure section of the product SOP that covers it.
STEP_SECTION = {
    "dispensing": "7.1", "vial_washing": "7.2", "depyrogenation": "7.3", "stopper_prep": "7.4", "compounding": "7.5",
    "filtration": "7.6", "filling": "7.7", "lyophilisation": "7.8", "capping": "7.9", "inspection": "7.10", "labelling": "7.11",
}
SECTION_NAME = {
    "7.1": "Dispensing and weighing", "7.2": "Vial washing", "7.3": "Depyrogenation", "7.4": "Stopper washing and sterilisation",
    "7.5": "Compounding of bulk solution", "7.6": "Sterile filtration and filter integrity testing",
    "7.7": "Aseptic filling and stoppering", "7.8": "Lyophilisation", "7.9": "Capping", "7.10": "Visual inspection",
    "7.11": "Labelling and packaging",
}

# The SOPs as they were before the product SOPs. Not written to sops.json.
LEGACY = [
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
]
LEGACY_TEXT = {(sop, number): text for sop, _, sections in LEGACY for number, _, text in sections}

# Old process-step SOP -> the procedure sections that took its place in each product SOP.
LEGACY_SECTIONS = {
    "SOP-MF-001": ["7.1"], "SOP-CP-002": ["7.2", "7.3"], "SOP-CP-003": ["7.4"], "SOP-MF-004": ["7.5"], "SOP-AS-005": ["7.6"],
    "SOP-AS-004": ["7.7"], "SOP-LY-006": ["7.8"], "SOP-AS-007": ["7.9"], "SOP-VI-008": ["7.10"], "SOP-PK-009": ["7.11"],
}

BR_SOP = "SOP-BR-002"
BR_TITLE = "Batch record completion and second-person verification"
SITE_WIDE_TITLE = {BR_SOP: BR_TITLE, "SOP-QA-010": "Deviation management",
                   "SOP-EM-011": "Environmental monitoring of the filling suite", "SOP-MT-012": "Maintenance and calibration",
                   "SOP-WH-015": "Cold storage of materials and product"}

# Site-wide SOPs that are unchanged.
UNCHANGED = [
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
    ("SOP-WH-015", "Cold storage of materials and product", [
        ("5.1", "Temperature limits", "Cold room CR-01 is kept at 2 to 8 °C. The upper limit is 8 °C. The temperature is recorded continuously and an alarm sounds when a reading leaves this range."),
        ("5.3", "Doors", "Close the cold room door after every entry and every delivery. The door alarm sounds when the door stays open longer than the set delay."),
        ("6.1", "Temperature excursions", "Any CR-01 reading outside 2 to 8 °C is a deviation. Record the highest or lowest temperature reached and how long it lasted. Assess every material stored in the room against its permitted time out of range before it is used.")]),
]


def cite(sop_id: str) -> str:
    return f"{sop_id} - {({**PRODUCT_SOP_TITLE, **SITE_WIDE_TITLE})[sop_id]}"


class Builder:
    """Collects the entries of one SOP and notes where each old section went."""

    def __init__(self, sop_id: str, mapping: list[tuple[str, str, str, str]]) -> None:
        self.sop_id, self.mapping, self.entries, self.number = sop_id, mapping, [], ""

    def add(self, number: str, heading: str, text: str) -> None:
        self.number = number
        self.entries.append((number, heading, " ".join(text.split())))

    def old(self, sop: str, number: str) -> str:
        """The old section's text, word for word. Call it inside the add() for the entry that holds it."""
        self.mapping.append((sop, number, self.sop_id, None))
        return LEGACY_TEXT[(sop, number)]

    def close(self) -> list[tuple[str, str, str]]:
        # Each old() call was made while building the text of the entry added right after it.
        for i, (sop, number, new_sop, new_number) in enumerate(self.mapping):
            if new_sop == self.sop_id and new_number is None:
                holder = next(n for n, _, text in self.entries if LEGACY_TEXT[(sop, number)] in text)
                self.mapping[i] = (sop, number, new_sop, holder)
        return self.entries


def product_sop(sop_id: str, products: dict[str, dict], equipment: list[tuple], mapping: list) -> tuple[str, str, list]:
    b = Builder(sop_id, mapping)
    old = b.old
    short = {name: name.split(",")[0] for name in products}           # "MMR vaccine"
    word = {name: name.split()[0] for name in products}                # "MMR"
    names = list(products)
    other = VAR_SOP if sop_id == MMR_SOP else MMR_SOP
    eq = {i: n for i, n, _, _ in equipment}

    def listed(items: list[str], joiner: str = "and") -> str:
        return items[0] if len(items) == 1 else ", ".join(items[:-1]) + f" {joiner} " + items[-1]

    def per_product(value) -> str:
        """'0.72 g' for one product, '0.70 g for Varicella vaccine and 0.74 g for MMRV vaccine' for two."""
        if len(names) == 1:
            return value(products[names[0]])
        return listed([f"{value(products[n])} for {short[n]}" for n in names])

    product_list = listed(names)
    short_list = listed([short[n] for n in names])
    vial = products[names[0]]["vial"]
    fill = per_product(lambda s: f"{s['fill_g']:.2f} g")
    ph = per_product(lambda s: f"{s['ph'][0]} to {s['ph'][1]}")
    size = per_product(lambda s: f"{s['size']:,} vials")

    b.add("1", "Purpose", f"""This SOP defines the procedure for the whole fill process of {product_list}, from dispensing and
        weighing of materials to labelling and packaging of the finished vials. It sets the in-process limits and acceptance
        criteria for each step and states what must be recorded in the batch record.""")

    b.add("2.1", "Scope: products and line", f"""This procedure applies to every batch of {short_list} filled on the aseptic filling
        line FL-01, and to the component preparation, compounding, lyophilisation, capping, inspection and packaging steps for that
        batch. Other products filled on the line are covered by {cite(other)}.""")
    b.add("2.2", "Scope: batch sizes", f"""The batch size is {size}. Each unit is a {vial} glass vial closed with a 13 mm
        lyophilisation stopper and a 13 mm aluminium seal. Do not start dispensing for a batch of any other size without an
        approved change control.""")

    b.add("3.1", "Responsibilities: operators", """Operators perform each step as written, record each reading and entry in the batch
        record, and act as second person for steps they did not perform. Operators stop and tell the shift supervisor when a limit
        is exceeded or a step cannot be performed as written.""")
    b.add("3.2", "Responsibilities: shift supervisor", f"""The shift supervisor assigns to each step an operator who is trained on the
        section of this SOP that covers it, reviews alarms and interventions during the shift, and verifies that a deviation is
        raised under {cite('SOP-QA-010')} for every event listed in section 9.""")
    b.add("3.3", "Responsibilities: operations engineer", """The operations engineer keeps this procedure current, reviews the completed
        batch record before it is passed to QA, and investigates deviations raised against the batch.""")
    b.add("3.4", "Responsibilities: QA", """Quality assurance (QA) approves this procedure and every change to it, classifies each
        deviation, approves any manual re-inspection, and releases or rejects the batch.""")

    b.add("4.1", "Definitions", """Batch: one production run of a product, identified by a batch number. Batch record: the document
        for one batch, holding the materials and lots used, the equipment and operator at each step, readings against limits, yield
        and signatures. Deviation: an event where manufacturing departed from an approved procedure or limit. Intervention: any
        entry of a gloved hand or a tool into the Grade A zone while vials or stoppers are exposed. Second person: a trained
        person, other than the one who performed the step, who verifies it.""")
    b.add("4.2", "Abbreviations", """AQL: acceptable quality limit. CFU: colony-forming unit. F0: equivalent sterilisation time at
        121 °C. Grade A: the zone where product and sterilised components are exposed. QA: quality assurance. QC: quality control.
        RABS: restricted access barrier system. WFI: water for injection.""")

    b.add("5.1", "Safety", """Wear heat-resistant gloves when unloading the stopper autoclave AC-01 and when working at the outfeed of
        the depyrogenation tunnel DT-01. Do not pick up broken glass by hand. Treat bulk vaccine, filled vials and rejects as live
        virus material and send all waste through the decontamination route.""")
    b.add("5.2", "Gowning", """Enter the filling suite only with a current gowning qualification. Put on a sterile gown, hood, mask,
        goggles and two pairs of sterile gloves in the changing room. Disinfect gloves on entry and after touching any surface that
        is not sterile. Change a torn or damaged outer glove and disinfect hands before continuing.""")

    b.add("6.1", "Materials", f"""Bulk vaccine, {listed([word[n] for n in names], 'or')}. Polysorbate 80. Sucrose. Glass vials, {vial}.
        Lyophilisation stoppers, 13 mm. Sterilising filter, 0.22 µm. Aluminium seals, 13 mm. Label reel,
        {listed([word[n] for n in names], 'or')}. Use only released lots within their expiry date. Record the lot number of each
        material in the batch record at the step where it is used.""")
    b.add("6.2", "Equipment", f"""{eq['BAL-02']} BAL-02. {eq['VW-01']} VW-01. {eq['DT-01']} DT-01. {eq['AC-01']} AC-01. Compounding
        vessel CV-01 or CV-02. {eq['SF-01']} SF-01. {eq['FL-01']} FL-01. {eq['LYO-01']} LYO-01. {eq['CP-01']} CP-01. {eq['AVI-01']}
        AVI-01. {eq['LB-01']} LB-01. Supporting systems: air handling unit AHU-03, water for injection loop WFI-01 and cold room
        CR-01. Verify that each item is within its calibration and preventive maintenance dates under {cite('SOP-MT-012')} before
        use. Record the equipment id at each step.""")

    # 7. Procedure. Sub-sections of each step, in order where they apply: set-up, operation,
    # in-process checks and limits, alarms and interventions, acceptance criteria.
    s = "Dispensing and weighing"
    b.add("7.1.1", f"{s}: set-up", f"""{old('SOP-MF-001', '4.1')} The dispensing balance BAL-02 is within tolerance when the reading
        differs from the reference weight by no more than 0.05 g.""")
    b.add("7.1.2.1", f"{s}: operation, weighing", f"""{old('SOP-MF-001', '5.2')} Dispense the materials for one batch at a time.""")
    b.add("7.1.2.2", f"{s}: operation, labelling of dispensed material", old("SOP-MF-001", "6.1"))

    s = "Vial washing"
    b.add("7.2.1", f"{s}: set-up", f"""{old('SOP-CP-002', '5.1')} The WFI pressure at the vial washer VW-01 must be 2.5 bar to
        4.0 bar.""")
    b.add("7.2.2", f"{s}: operation", f"""Load {vial} glass vials from one vial lot at a time. Run the validated wash recipe. Feed
        washed vials directly to the infeed of the depyrogenation tunnel.""")
    b.add("7.2.3", f"{s}: in-process checks and limits", """Record the WFI pressure during the wash. Rewash any vials washed while
        the pressure was below 2.5 bar.""")

    s = "Depyrogenation"
    b.add("7.3.1", f"{s}: set-up", """Verify that every heating zone of the depyrogenation tunnel DT-01 has reached its set point
        before the first vials enter. Set the belt speed from the batch record.""")
    b.add("7.3.2", f"{s}: in-process checks and limits", f"""{old('SOP-CP-002', '6.2')} Record the minimum temperature of each zone
        for the run.""")
    b.add("7.3.3", f"{s}: alarms and interventions", f"""{old('SOP-CP-002', '6.4')} Reject vials that passed through the tunnel
        during a belt speed alarm.""")

    s = "Stopper washing and sterilisation"
    b.add("7.4.1", f"{s}: set-up", """Wash 13 mm lyophilisation stoppers from one stopper lot in WFI. Load the washed stoppers into
        the stopper autoclave AC-01 in sterilisation bags, following the validated load pattern.""")
    b.add("7.4.2.1", f"{s}: operation, autoclave cycle", f"""{old('SOP-CP-003', '5.2')} Record the F0 and the cycle number.""")
    b.add("7.4.2.2", f"{s}: operation, transfer", old("SOP-CP-003", "6.1"))
    b.add("7.4.3", f"{s}: alarms and interventions", """A cycle that aborts, or ends with F0 below 15 minutes, is not acceptable.
        Reprocess the load in a full validated cycle.""")

    s = "Compounding"
    b.add("7.5.1", f"{s}: set-up", """Use compounding vessel CV-01 or CV-02, cleaned and sterilised, and record which. Select the
        mixing recipe for the product at the vessel panel.""")
    b.add("7.5.2", f"{s}: operation", f"""{old('SOP-MF-004', '5.1')} Mix at 180 rpm to 220 rpm for the time in the batch record.""")
    b.add("7.5.3", f"{s}: in-process checks and limits", f"""{old('SOP-MF-004', '5.5')} The pH must be {ph}.""")
    b.add("7.5.4", f"{s}: acceptance criteria", f"""{old('SOP-MF-004', '6.2')} The validated hold time is 24 hours from the end of
        compounding to the start of filtration.""")

    s = "Sterile filtration"
    b.add("7.6.1", f"{s}: set-up and pre-use test", f"""Install a 0.22 µm sterilising filter on the sterile filtration skid SF-01
        and check the housing gasket for damage. {old('SOP-AS-005', '5.2')}""")
    b.add("7.6.2", f"{s}: operation", """Take the pre-filtration bioburden sample before filtration starts. The action limit is
        10 CFU/100 mL. Filter the bulk solution into the sterile holding vessel at the filling line.""")
    b.add("7.6.3", f"{s}: post-use test", f"""{old('SOP-AS-005', '6.1')} Record the result of every test performed, including a
        repeat.""")
    b.add("7.6.4", f"{s}: acceptance criteria", f"""{old('SOP-AS-005', '6.3')} Filtration is accepted when the post-use test
        passes.""")

    s = "Aseptic filling and stoppering"
    b.add("7.7.1", f"{s}: set-up", f"""{old('SOP-AS-004', '5.1')} The target fill weight is {fill}, in a {vial} vial.""")
    b.add("7.7.2", f"{s}: operation", """Fill and partially stopper the vials under Grade A air inside the RABS of the filling line
        FL-01. Move partially stoppered vials to the lyophiliser in covered trays.""")
    b.add("7.7.3", f"{s}: in-process checks and limits", f"""{old('SOP-AS-004', '5.6')} Segregate the vials filled since the last
        result within limits. The mean fill weight for the batch must be within 2.0 % of the target.""")
    b.add("7.7.4.1", f"{s}: alarms and interventions, interventions", old("SOP-AS-004", "6.3"))
    b.add("7.7.4.2", f"{s}: alarms and interventions, stopper bowl", old("SOP-AS-004", "6.5"))
    b.add("7.7.5", f"{s}: acceptance criteria", f"""The filling zone is monitored throughout filling under {cite('SOP-EM-011')}.
        Filling is accepted when no Grade A sample recovers growth and the mean fill weight is within its limit.""")

    s = "Lyophilisation"
    b.add("7.8.1", f"{s}: set-up", f"""{old('SOP-LY-006', '5.1')} Record the leak rate.""")
    b.add("7.8.2", f"{s}: operation", f"""{old('SOP-LY-006', '5.4')} Start the validated cycle for the product. Stopper the vials
        fully under the shelves at the end of secondary drying, before the chamber is opened.""")
    b.add("7.8.3", f"{s}: alarms and interventions", old("SOP-LY-006", "6.2"))
    b.add("7.8.4", f"{s}: acceptance criteria", """Lyophilisation is accepted when the cycle ran to its end and every alarm has been
        reviewed. QC tests residual moisture, which must not exceed 2.0 %.""")

    s = "Capping"
    b.add("7.9.1", f"{s}: set-up", """Load 13 mm aluminium seals from one lot into the capping machine CP-01. Verify that the
        capping head settings match the batch record.""")
    b.add("7.9.2", f"{s}: in-process checks and limits", f"""{old('SOP-AS-007', '5.2')} The residual seal force must be 60 N to
        110 N.""")

    s = "Visual inspection"
    b.add("7.10.1", f"{s}: set-up", old("SOP-VI-008", "5.1"))
    b.add("7.10.2", f"{s}: operation", """Inspect every vial of the batch on the automated visual inspection machine AVI-01. Repeat
        the challenge set after any stop of the machine and re-inspect the vials that were in it. Take the AQL sample from the
        accepted vials using the sample table for the batch size.""")
    b.add("7.10.3", f"{s}: in-process checks and limits", f"""{old('SOP-VI-008', '6.2')} Record the reject rate for each defect
        category.""")
    b.add("7.10.4", f"{s}: acceptance criteria", f"""{old('SOP-VI-008', '6.4')} Inspection is accepted when both reject rates are
        within their limits and the AQL sample passes.""")

    s = "Labelling and packaging"
    b.add("7.11.1", f"{s}: set-up", f"""{old('SOP-PK-009', '5.1')} Verify that the label reel is the current approved revision for
        the product.""")
    b.add("7.11.2", f"{s}: operation", """Label each vial on the labelling machine LB-01. Check the print of the batch number and
        expiry date at the frequency in the batch record. Record the number of reel splices and every damaged label.""")
    b.add("7.11.3", f"{s}: acceptance criteria", f"""{old('SOP-PK-009', '6.3')} The batch yield must be 94.0 % to 100.0 % of the
        theoretical number of vials.""")

    b.add("8", "In-process limits and acceptance criteria", f"""Balance check: within 0.05 g of the reference weight. WFI pressure at
        the vial washer: 2.5 bar to 4.0 bar. Depyrogenation tunnel heating zones: at or above 300 °C. Stopper autoclave cycle: F0 of
        at least 15 minutes. Mixing speed: 180 rpm to 220 rpm. pH of the bulk solution: {ph}. Hold time before filtration: no more
        than 24 hours. Pre-filtration bioburden: no more than 10 CFU/100 mL. Post-use bubble point: 50 psi or above. Target fill
        weight: {fill}. Mean fill weight: within 2.0 % of the target. Grade A viable count: less than 1 CFU. Chamber leak rate: at
        or below 0.020 mbar·L/s. Residual moisture: no more than 2.0 %. Residual seal force: 60 N to 110 N. Reject rate: no more
        than 2.0 % in total and 0.30 % for visible particulates. Label reconciliation difference: none. Yield: 94.0 % to
        100.0 %.""")

    b.add("9.1", "Deviations: what must be reported", """Report to the shift supervisor at once: any result outside a limit in
        section 8, any step not performed as written, any alarm that repeats within a run, any Grade A recovery, a confirmed
        post-use filter integrity failure, any label reconciliation difference, and any batch record entry or signature that is
        missing or late.""")
    b.add("9.2", "Deviations: raising and holding the batch", f"""Each event in 9.1 is raised as a deviation under
        {cite('SOP-QA-010')}. Do not move the batch to the next step while a limit is exceeded unless the shift supervisor and QA
        have agreed that it may proceed.""")

    b.add("10.1", "Documentation: batch record entries", f"""Complete the batch record under {cite('SOP-BR-002')}. Record at each
        step the equipment id, the operator, the start and end time, every reading with its unit, and the second-person
        verification.""")
    b.add("10.2", "Documentation: attachments and review", """Attach the autoclave print-out, the filter integrity test print-outs,
        the lyophilisation cycle record, the inspection reject report and the label reconciliation to the batch record. The
        operations engineer reviews the completed batch record before it is passed to QA for release.""")

    b.add("11", "References and related documents", " ".join(
        cite(x) + "." for x in ("SOP-BR-002", "SOP-QA-010", "SOP-EM-011", "SOP-MT-012", other)))
    b.add("12", "Revision history", """Revision 01, effective 6 May 2024. First issue. One procedure for the whole fill process of
        the product, in place of a separate SOP for each process step.""")
    return sop_id, PRODUCT_SOP_TITLE[sop_id], b.close()


def batch_record_sop(mapping: list) -> tuple[str, str, list]:
    b = Builder(BR_SOP, mapping)
    old = b.old

    b.add("1", "Purpose", """This SOP defines how entries are made and corrected in a batch record, how critical steps are verified
        by a second person, how steps in progress are handed over at shift change, and how operations reviews the completed batch
        record before it is passed to QA for release.""")
    b.add("2", "Scope", """This procedure applies to every batch record for a product filled on the aseptic filling line FL-01, and
        to every person who makes, verifies or reviews an entry in one.""")

    h = "Responsibilities"
    b.add("3.1", f"{h}: operators", "Operators make each entry for the steps they perform and sign as the person who performed the step.")
    b.add("3.2", f"{h}: second person", "The second person verifies critical steps and signs as verifier.")
    b.add("3.3", f"{h}: shift supervisor", """The shift supervisor makes sure a trained second person is available for each critical
        step and leads the handover at shift change.""")
    b.add("3.4", f"{h}: operations engineer", """The operations engineer reviews the completed batch record and answers QA's findings
        on it.""")
    b.add("3.5", f"{h}: QA", """Quality assurance (QA) issues each batch record, reviews it after the operations review, and releases
        or rejects the batch.""")

    h = "Definitions"
    b.add("4.1", h, """Batch record: the document for one batch, holding the materials and lots used, the equipment and operator at
        each step, readings against limits, yield and signatures.""")
    b.add("4.2", h, "Critical step: a step marked as critical in the batch record, where an error could affect the quality of the batch.")
    b.add("4.3", h, """Second-person verification: a check of a critical step by a trained person who did not perform it, recorded by
        that person's signature.""")
    b.add("4.4", h, "Contemporaneous entry: an entry made at the time the step is performed.")
    b.add("4.5", h, "Late entry: an entry made after the time the step was performed.")

    h = "Making entries: general"
    b.add("5.1.1", h, old(BR_SOP, "4.3"))
    b.add("5.1.2", h, "Use permanent blue or black ink. Do not use pencil, correction fluid or loose notes.")
    b.add("5.1.3", h, "Record each reading directly in the batch record. Do not write it elsewhere first and copy it in later.")
    b.add("5.1.4", h, "Sign and date only the steps you performed yourself.")
    b.add("5.1.5", h, "Record dates as day, month and year, and times on the 24-hour clock.")
    b.add("5.1.6", h, "Record every reading with its unit, to the number of decimal places shown in the batch record.")
    b.add("5.1.7", h, 'Do not leave an entry field blank. Where a field does not apply, write "N/A", then initial and date it.')
    b.add("5.1.8", h, "Record the lot number of each material and the equipment id at the step where it is used.")

    h = "Making entries: corrections"
    b.add("5.2.1", h, "Do not overwrite, erase or cover an entry. The original entry must stay readable.")
    b.add("5.2.2", h, 'Write the reason for the correction beside it, for example "transcription error" or "wrong field".')
    b.add("5.2.3", h, "A correction to a critical step is initialled by the second person as well.")
    b.add("5.2.4", h, 'Mark a late entry "late entry", give the reason, and sign with the date the entry was actually made.')
    b.add("5.2.4.1", h, f"""A late entry or late signature on a critical step is reported to the shift supervisor and raised as a
        deviation under {cite('SOP-QA-010')}.""")

    h = "Making entries: attachments and calculations"
    b.add("5.3.1", h, """Attach each print-out and chart to the page of the step it belongs to. Write the batch number on it, then
        initial and date it.""")
    b.add("5.3.2", h, "Verify that each instrument print-out shows the equipment id, the date and the time.")
    b.add("5.3.3", h, "Show each calculation in full. A second person checks the calculation and initials it.")
    b.add("5.3.4", h, """Do not remove a page from a batch record. A damaged page stays in the record with its replacement, which QA
        issues.""")

    h = "Second-person verification: who may verify"
    b.add("6.1.1", h, old(BR_SOP, "5.2"))
    b.add("6.1.2", h, "The verifier is trained on the SOP section that covers the step and did not perform the step.")
    b.add("6.1.3", h, "The shift supervisor may act as verifier.")
    b.add("6.1.4", h, "Do not verify your own work.")

    h = "Second-person verification: what is verified"
    b.add("6.2.1", h, """The critical steps are marked in each batch record. They include material identity, lot number and weight at
        dispensing, each addition in compounding, the pump settings at filling line set-up, filter integrity test results and
        line clearance.""")
    b.add("6.2.2", h, """Verify by watching the step or reading the instrument yourself. Do not verify from what the operator tells
        you or from the entry alone.""")
    b.add("6.2.3", h, "Verify that the entry matches what was done or measured, and that it is within the limit in the batch record.")
    b.add("6.2.4", h, "If the entry is wrong or outside a limit, do not sign. Tell the operator and the shift supervisor.")
    b.add("6.2.5", h, "Sign with your own signature, the date and the time.")

    h = "Shift handover"
    b.add("7.1", h, old(BR_SOP, "5.4"))
    b.add("7.2", h, "The outgoing shift supervisor lists the steps in progress for each batch in the shift handover log.")
    b.add("7.3", h, "The incoming operator reads the batch record entries for the open step before taking it over.")
    b.add("7.4", h, "The incoming operator signs for the part of the step they perform. Record the time of the handover in the batch record.")
    b.add("7.5", h, "Pass on at handover every alarm and intervention since the last batch record entry.")

    h = "Review before release"
    b.add("8.1", h, old(BR_SOP, "6.1"))
    b.add("8.2", h, "The operations engineer performs the review within two days of the end of labelling and packaging.")
    h = "Review before release: checklist"
    b.add("8.3.1", h, "Verify that every page issued is present and carries the batch number.")
    b.add("8.3.2", h, "Verify that every entry field is completed.")
    b.add("8.3.3", h, "Verify that every critical step has a second-person verification signature and date.")
    b.add("8.3.4", h, "Verify that every reading is within its limit or is covered by a deviation.")
    b.add("8.3.5", h, "Verify that each material lot was released and within its expiry date when used.")
    b.add("8.3.6", h, f"Verify that each piece of equipment was within its calibration date when used, under {cite('SOP-MT-012')}.")
    b.add("8.3.7", h, "Verify that each operator and verifier has a training record for the SOP section that covers the step.")
    b.add("8.3.8", h, "Verify that every correction is single line, initialled, dated and explained.")
    b.add("8.3.9", h, "Verify that calculations are correct, including yield and label reconciliation.")
    b.add("8.3.10", h, "Verify that each required print-out is attached, initialled and dated.")
    b.add("8.3.11", h, """Verify that every alarm and intervention recorded has been reviewed, and that a deviation was raised where
        the procedure requires one.""")
    b.add("8.3.12", h, "Verify that every deviation raised against the batch is listed in the batch record by its number.")
    h = "Review before release: findings"
    b.add("8.4", h, "Record each finding with the page and step it refers to.")
    b.add("8.5", h, """Return the batch record to the shift supervisor for any finding that needs a correction or an explanation.
        Corrections made at review follow section 5.2.""")
    b.add("8.6", h, "Sign and date the operations review when every finding is resolved.")

    h = "Passing the batch record to QA"
    b.add("9.1", h, "Pass the reviewed batch record to QA with the list of deviations raised against the batch.")
    b.add("9.2", h, "QA reviews the batch record and returns its findings in writing to the operations engineer.")
    b.add("9.3", h, "The operations engineer answers each finding in writing.")
    b.add("9.4", h, "QA signs the quality release, or rejects the batch, when every finding has been answered.")
    b.add("9.5", h, "QA files the completed batch record. Keep it for at least one year after the expiry date of the batch.")

    b.add("10", "References and related documents", " ".join(cite(x) + "." for x in ("SOP-QA-010", "SOP-MT-012", MMR_SOP, VAR_SOP)))
    b.add("11", "Revision history", """Revision 01, effective 6 May 2024. First issue.""")
    return BR_SOP, BR_TITLE, b.close()


def sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=\.)\s+", text) if s]


def lost_sentences(sops: list[tuple[str, str, list]]) -> list[tuple[str, str, str, str]]:
    """Old sentences that are not word for word inside one entry of the SOP that should hold them."""
    entries = {sop_id: [text for _, _, text in sections] for sop_id, _, sections in sops}
    lost = []
    for sop, _, sections in LEGACY:
        targets = [BR_SOP] if sop == BR_SOP else [MMR_SOP, VAR_SOP]
        for number, _, text in sections:
            for sentence in sentences(text):
                for target in targets:
                    if not any(sentence in entry for entry in entries[target]):
                        lost.append((sop, number, target, sentence))
    return lost


def build_sops(products: dict[str, dict], equipment: list[tuple]) -> tuple[list[tuple[str, str, list]], list[tuple[str, str, str, str]]]:
    """Returns the SOPs as (id, title, [(number, heading, text)]) and the mapping (old sop, old number, new sop, new number)."""
    mapping: list = []
    sops = [product_sop(sop_id, {n: s for n, s in products.items() if PRODUCT_SOP[n] == sop_id}, equipment, mapping)
            for sop_id in (MMR_SOP, VAR_SOP)]
    sops.append(batch_record_sop(mapping))
    sops += UNCHANGED
    lost = lost_sentences(sops)
    if lost:
        raise SystemExit("Old SOP sentences no longer present word for word:\n" + "\n".join(map(str, lost)))
    for sop_id, _, sections in sops:
        numbers = [n for n, _, _ in sections]
        if len(numbers) != len(set(numbers)):
            raise SystemExit(f"Duplicate section number in {sop_id}")
    return sops, mapping


if __name__ == "__main__":
    from generate_site import EQUIPMENT, PRODUCTS

    sops, mapping = build_sops(PRODUCTS, EQUIPMENT)
    for sop_id, title, sections in sops:
        print(f"{sop_id}  {title}: {len(sections)} entries")
    checked = sum(len(sentences(text)) for _, _, secs in LEGACY for _, _, text in secs)
    print(f"\nOld sentences checked: {checked}. Missing: {len(lost_sentences(sops))}")
    print("\n| Old SOP | Old section | New SOP | New section |\n|---|---|---|---|")
    for sop, number, _, _ in dict.fromkeys((m[0], m[1], None, None) for m in mapping):
        new = [f"{s} {n}" for o, on, s, n in mapping if (o, on) == (sop, number)]
        print(f"| {sop} | {number} | {' and '.join(s.split()[0] for s in new)} | {new[0].split()[1]} |")
