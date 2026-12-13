# Trace

Trace is a shared workspace for a pharmaceutical site's deviations: it links each deviation to its site records, shows what was tried before, challenges the investigation against what FDA has cited at other firms, and ranks the problems managers should decide on.

## Language

**Deviation**:
An event where manufacturing departed from an approved procedure or limit, such as a failed specification, a missing signature or an out-of-range reading.
_Avoid_: CAPA (for the event), incident, issue, exception

**Investigation**:
The written work that establishes a deviation's root cause and scope. It is the unit of work in Trace: one investigation per deviation.
_Avoid_: Case, CAPA (for the work), ticket

**Investigator**:
The person who works a deviation and writes its investigation. Trace's primary user. On screen the role is labelled "Operator".
_Avoid_: User

**QA reviewer**:
The member of the quality unit who approves or returns an investigation. Never the person who owns it.
_Avoid_: QA approver, manager

**Manager**:
The person who decides whether a CAPA is opened at a real site. Trace has no manager role; in Trace the QA reviewer escalates.
_Avoid_: Leadership, director, QA approver

**Operator**:
In a batch record, the person named as performing a step. On Trace's sign-in screen, the role label for the investigator.
_Avoid_: Engineer

**CAPA**:
A corrective or preventive action opened when an investigation finds a higher-risk, recurring or systemic problem. Every deviation gets an investigation; only some get a CAPA.
_Avoid_: Fix, remediation

**Escalation**:
The on-screen word for opening a CAPA. The QA reviewer decides it. Trace shows two counts that bear on it (occurred before, other batches) and gives no verdict.
_Avoid_: Risk score, alert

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
A specific gap the evaluator raises in an investigation, tied to a precedent. It is shown to the QA reviewer, who may return the investigation with it attached.
_Avoid_: Flag, warning, FDA review

**Evaluator**:
The check, run for the QA reviewer, that compares an investigation with the closest precedents and raises challenges. It raises at most three, and none when no precedent applies.
_Avoid_: Reviewer, FDA check

**Priority**:
High, Medium or Low for an open deviation, from a visible rule over batches exposed, severity, time left and recurrence.
_Avoid_: Risk score, status

**FDA exposure**:
How often FDA warning letters contain a finding close to a given problem. It measures regulatory attention, not patient harm.
_Avoid_: Risk, harm score

**Record map**:
The fixed layout showing a deviation and one node per source system holding its linked records.
_Avoid_: Ontology, graph, evidence panel
