# Trace build plan

Status: draft for review. No code is written until this is confirmed.
Vocabulary is defined in `GLOSSARY.md`. The reasoning for the simulated site is in `docs/adr/0001-simulated-site-real-fda-letters-as-tests.md`.

## What Trace is

Trace sits at the engineering layer, across the production, lab, maintenance and quality systems, and helps an investigator work a deviation. Existing quality systems (Veeva, TrackWise) already draft text and find similar past deviations. Trace's contribution is three things they were not found to do:

1. Gather the evidence for a deviation from across the site's systems.
2. Work out which other batches may be affected.
3. Challenge the draft investigation against what FDA has criticised at other firms.

Design rule: Trace must not add work. It may ask the investigator for something only when it could not find it itself.

## Decisions

| Area | Decision |
|---|---|
| Users | Two seats via a role switcher, no login: investigator (operations) and QA approver. Whoever wrote an investigation cannot approve it. |
| Workflow | Investigation states: open, investigating, challenged, awaiting QA approval, closed. A 30-day clock is shown. Nothing is exported; the last step is "submit for QA approval". |
| Sections | (1) event and containment, (2) impact and classification, (3) root cause and correction, (4) has it occurred before, (5) CAPA decision: whether a CAPA is needed and why. A CAPA and its effectiveness check plan are written only when one is opened; most deviations close without one. Trace fills 1 and 4 and proposes 2. |
| Gate | An investigation cannot be submitted until each challenge has evidence attached or a recorded disagreement. Challenges are capped at the few most serious; the rest are collapsed. |
| Retrieval | Three methods, nothing trained: relational (shared equipment, material lot, operator, time window), keyword (Postgres text search), embedding (vector search). Each result shows why it matched. Embedding search for similar deviations follows Salami et al. 2025 (see Sources). |
| Affected batches | Computed by lookup across batch records. No AI. |
| Challenge | Two steps: retrieve the most similar precedents, then have Claude compare the draft against only those. A challenge with no precedent behind it is dropped. Runs live. |
| Learning | No separate feature. Section 4 shows, for each similar past deviation, the CAPA applied and whether the failure recurred afterwards. Every keep, dismiss and answer is written to an action log. |
| Real data | FDA drug CGMP warning letters since 2021 to prescription, biologic, ingredient, sterile over-the-counter and compounding manufacturers (198 of 537). Consumer-product and contract testing lab letters are excluded. Plus the FY2025 inspection observations spreadsheet. |
| Site data | Fully simulated, six sources, labelled "simulated" in the app. |
| Source systems | Each source is read through its own connector and every record shows its source system and record number there. Tiles say "simulated connection". Real product names where known. |
| Email | Not a source and not an output. Trace does not draft emails. |
| Missing records | When a record that should exist is absent or incomplete in a source system, Trace shows the gap and its owner. The investigator can raise a request on the investigation, tied to that record, or treat the gap as a finding. The site includes a few deliberate gaps. |
| System names | Tiles read Veeva Vault (deviations, SOPs), SAP (batch records), LabWare (lab results), IBM Maximo (maintenance), and a generic HR and training system (people). Examples, not a claim about any company's setup. |
| Recurring problems | The QA seat lists groups of deviations Trace believes share a cause and that have no CAPA. Each shows four signals side by side, with no combined score: severity, recurrence (including whether an earlier fix failed), batch impact, and regulatory exposure from the FDA findings library and citation counts. Trace does not recommend a CAPA. Recalls are not used: they are rare for an innovator site. Built last, cut first. Scored against the answer key. |
| Stack | Python scripts for data; Next.js app on Vercel; Supabase (Postgres) as the only database and the contract between them. |
| Cut | Manager seat, CAPA tracking screen, engineer profiles and quizzes, meeting scheduling, Form 483 PDFs, FDA dashboard, recalls API, printable export. |

## Data contract

### FDA side (real)

- **letters**: id, firm, issue date, subject, url, full text, held_out (true for test letters).
- **findings**: id, letter id, what failed, the firm's response, FDA's criticism, rule cited, verbatim quote, embedding. A finding is kept only if its quote appears word for word in the letter text.
- **citation_counts**: rule, short description, fiscal year, count.

### Site side (simulated)

- **people**: id, name, role, department (operations or quality), shift.
- **equipment**: id, name, type, area; logbook of maintenance work orders (date, type, technician, description).
- **sops**: id, title, sections.
- **batch_records**: id, product, dates, and one document holding materials and lots, equipment and operator per step, readings against specification, yield, signatures.
- **lab_results**: id, batch, test, value, limit, pass or fail, analyst, date.
- **deviations**: id, date raised, raised by, batch, equipment, description, classification, state, the five investigation sections, any CAPA with its effectiveness check (most deviations have none), owner, approver.
- **batch_usage** (derived by the loader from batch_records, never generated): batch, step, equipment, operator, material lot, start and end time.

### App side

- **challenges**: id, deviation, section, finding, text, answer, answer type (evidence or disagreement), status.
- **action_log**: time, seat, action, target record.

### Outside the database

- **answer key**: which deviations share an underlying cause. Written by the site generator, read only by the scoring script.

## Site shape

One sterile fill-finish line over 24 months. About 125 batch records and 150 deviations: roughly 108 minor, 38 major, 4 critical. About 115 are unrelated one-offs closed properly; about 35 belong to six to eight recurring problems, some closed each time as operator error. Reuses the batch numbering, reviewer names and two SOPs from the earlier batch record review project.

## Work streams

The data contract above is what lets these run in parallel.

### A. FDA pipeline (Python)

1. Fetch the letter list from fda.gov's table feed and each letter page, slowly, once. Re-running fetches only new letters.
2. Set aside 20 letters as held out.
3. Extract findings: `pipeline/fda/extract_findings.py` sends each letter to the Claude API once with identical written instructions and a fixed output format (about $0.12 a letter).
4. One script checks every quote against its letter and rejects failures for redoing.
5. Load the inspection observations spreadsheet.
6. Compute embeddings and load everything.

### B. Site generator (Python)

1. Generate the six sources from a fixed seed, with a model writing the free text.
2. Write the answer key to a separate file.
3. Derive batch_usage and load.
4. Scoring script: for every deviation, run retrieval and report the share of related records found and the share of surfaced records that are truly related, for relational only, plus keyword, plus embedding.

### C. App (Next.js)

1. Investigator queue and deviation page with evidence gathered across sources and affected batches.
2. Investigation sections, with 1 and 4 filled and 2 proposed, and the CAPA decision.
3. Challenge: retrieve precedents, call Claude, show challenges with quotes, record answers, enforce the gate.
4. QA seat: queue of submitted investigations, classify, approve or return; recurring problems without a CAPA.
5. Entering a new deviation by hand, so the panel can type their own.
6. Results page: retrieval scores, and held-out letters run through Challenge with FDA's actual criticism beside Trace's.

## Checkpoints

1. **Saturday night:** letters fetched, findings extracted, verified and searchable.
2. **Sunday midday:** site loaded; opening a deviation returns its evidence, affected batches, similar past deviations and precedents.
3. **Sunday late afternoon:** one investigation runs from open through challenge to QA approval.
4. **Sunday evening:** scores and held-out test, deploy, two full rehearsals.

Cut order if behind: results page polish, then typed-in deviations, then letters before 2024.

## Later, if time allows

- Supply exposure as a fifth signal on the recurring problems list: weeks of stock per product. Left out for now to avoid adding simulated data; the evidence says it is what leadership weighs most.
- A "view the original 483" link beside a precedent, matched by facility.

## Defaults I chose that were not discussed

Object to any of these and they change.

- The three retrieval methods are combined by rank position (a record ranked high by several methods rises), so no weights need tuning.
- The 20 held-out letters are chosen at random with a fixed seed from letters citing rule 211.192, with the Abraxis letter included as the one shown live.
- The live demo deviation is the visible-particulates case from the original spec.
- The embedding service and exact Claude model are chosen at setup after checking current options and prices.

## Needed from Ella before the build

- A Supabase project.
- A Claude API key and an embedding API key, placed in a local environment file that is never committed.
- Optional: the GitHub command-line tool, if issues should be tracked on GitHub.

## Claims to fix before the pitch

- Rule 211.192 is cited 236 times in our FY2025 count and 116 times in one published FY2024 figure. Reconcile the counting method before quoting either.
- Say "investigations", not "CAPAs", when describing what FDA cites: Part 211 does not use the term CAPA.
- The notice of inspection is Form 482. FDA writes the Form 483; responding within 15 business days is FDA policy, not law.
- No published figures exist for time per deviation or throughput gains. Present reluctance to use AI as first-hand observation.

## Sources

- **Embedding retrieval of similar deviations.** Salami H, Smith-Goettler B, Yadav V (Merck & Co.). "How can language models assist with pharmaceuticals manufacturing deviations and investigations?" *International Journal of Pharmaceutics* 669:125100, 2025. doi:[10.1016/j.ijpharm.2024.125100](https://doi.org/10.1016/j.ijpharm.2024.125100), [PubMed 39701477](https://pubmed.ncbi.nlm.nih.gov/39701477/). The authors build a deviation dataset and evaluate two things: generative models (GPT, Claude) for extracting knowledge from deviation reports, and text embedding models for finding similar past incidents by similarity in vector space. They report highly accurate entity extraction, and that embeddings capture meaning in certain deviation categories, not all. Trace uses both ideas: extraction for FDA findings, embeddings as one of three retrieval methods.
