# Trace

Trace helps a pharmaceutical manufacturing engineer investigate a deviation: it gathers the related site records, shows what was tried before, and challenges the draft against what FDA has cited at other firms.

## Language

**Deviation**:
An event where manufacturing departed from an approved procedure or limit, such as a failed specification, a missing signature or an out-of-range reading.
_Avoid_: CAPA (for the event), incident, issue, exception

**Investigation**:
The written work that establishes a deviation's root cause and scope. It is the unit of work in Trace: one investigation per deviation.
_Avoid_: Case, CAPA (for the work), ticket

**Investigator**:
The operations engineer who writes the investigation. Trace's primary user.
_Avoid_: Operator, user

**QA approver**:
The member of the quality unit who classifies a deviation and approves or returns its investigation. Never the person who wrote it.
_Avoid_: Reviewer, QA reviewer, manager

**CAPA**:
A corrective or preventive action opened when an investigation finds a higher-risk, recurring or systemic problem. Every deviation gets an investigation; only some get a CAPA.
_Avoid_: Fix, remediation

**Correction**:
The immediate fix to the affected batch or equipment, such as quarantine, rework or a part replacement. It addresses the instance, not the cause.
_Avoid_: CAPA, corrective action (for the immediate fix)

**Effectiveness check**:
A later verification of whether a CAPA stopped the deviation from recurring. Until it is recorded, the CAPA's effectiveness is unknown.
_Avoid_: Follow-up, outcome review

**Batch**:
One production run of a product, identified by a batch number. A deviation is raised against one or more batches.
_Avoid_: Work order, process order, lot

**Batch record**:
The document for one batch: the materials and lots used, the equipment and operator at each step, readings against specification, yield and signatures.
_Avoid_: Work order, batch sheet, traveller

**Maintenance work order**:
A job performed on a piece of equipment, such as a calibration, repair or part replacement. It is an entry in that equipment's logbook.
_Avoid_: Work order (unqualified), ticket

**Precedent**:
A documented FDA criticism of another firm, taken from a warning letter. A precedent can question an investigation; it is never evidence about our own site.
_Avoid_: Evidence, reference, citation (for the criticism itself)

**Challenge**:
A specific gap Trace raises in a draft investigation, tied to a precedent. The investigator answers it with evidence or a recorded disagreement before the investigation goes to QA.
_Avoid_: Flag, warning, FDA review
