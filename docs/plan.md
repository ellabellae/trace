# Trace build plan

Status: third design, agreed with Ella on Sunday 13 December 2026. It replaces the two-seat design (operations and quality screens, five written sections). The data, the searches and the scoring carry over unchanged; the screens and the priority logic are new.
Vocabulary is defined in `GLOSSARY.md`. The reasoning for the simulated site is in `docs/adr/0001-simulated-site-real-fda-letters-as-tests.md`.

## Changes since this plan was written

Added on 16 December 2026. The plan below is the design agreed on 13 December; the app has moved on in these ways and the sections below have not been rewritten.

- **Trace button (new).** For a deviation that has occurred before, Claude reads one row per batch and the calibration and corrective work orders, and names what the affected batches share. Prompt in `prompts/trace.md`, input built by `trace_context` in `db/retrieval.sql`, tested by `pipeline/site/trace_test.py` (7 of 8 planted causes named).
- **Escalate.** The QA reviewer can approve, return or escalate. Trace still makes no recommendation.
- **Reset demo.** A button in the header puts the open deviations back to their starting state.
- **FDA search is now scored.** "What carries over" says it is not. On the 47 held-out findings the check raised FDA's point in full for 20 and in part for 23; Claude with no findings library scored 23 and 19 (`data/fda/held_out_results.json`).
- **Grouping score.** The parked CAPA section says seven of eight planted problems were found. Counted by deviation, 32 of the 36 planted deviations are grouped correctly and 10 others are pulled in.
- **Search score.** This document gives both 85% and 87% for a related deviation in the top 5. 85% is the figure in use; re-run `pipeline/site/score_retrieval.py` before quoting either.

## What Trace is

Trace is one shared workspace for a site's deviations, built for the people who work them and read downstream by inspectors. It has two tabs. A third, CAPA management, is parked until these two are solid (see the end of this document):

1. **Deviations**: a prioritised queue, and for each deviation a map of its linked records, the steps to work it, and how similar past deviations were handled.
2. **Library**: every deviation with its documents, actions and approvals, laid out for an inspector.

Design rules:

- Trace must not add work. It may ask the investigator for something only when it could not find it itself.
- Records stay closed until the investigator opens them. Trace marks where to look; it does not unload everything onto the page.
- FDA material appears only when it changes what someone should do. It is never a reading list.

## People

The sign-in screen offers a role and a name, nothing else. Two roles:

| Role | Can do |
|---|---|
| Operator | Assign a deviation to themselves and work it. |
| QA reviewer | Approve or return an investigation they do not own. |

"Operator" is the label on screen for the person working a deviation (the glossary's investigator). There is no manager role while CAPA management is parked.

## Words on screen

Labels only. No sentences that explain the screen ("There are no passwords", "Pick a person"), no descriptions under role names, no job titles or shifts beside people's names. If a control needs a sentence to explain it, change the control.

## Tab 1: Deviations

**Queue (left).** One row per open deviation: ID, short title, priority, status, owner, time left. Sorted by priority, then time left. Time left is a bar that is full at 30 days and empties as the clock runs down, so a deviation with 5 days left shows a short bar, with the number of days beside it. "Assign to me" sets the owner.

Statuses: Unassigned, Investigating, Awaiting QA approval, Closed.

**Progress line (top).** A line with four points, filled as each completes, with the person and date under each. It shows where the deviation is; it is not a form.

| Stage | What Trace does | What the person does |
|---|---|---|
| Raised | Shows the description and immediate action already in the record | Nothing |
| Assessed | Lists the other batches sharing the lot or equipment | Operator: one click to confirm, or flags a batch |
| Investigated | Shows the causes and corrections recorded for similar past deviations | Operator writes the cause and correction: the only typing |
| QA approved | Prepares the QA review (below) | QA reviewer approves or returns |

The stages follow the common industry sequence (report and make safe, assess, investigate, quality approval) and the site's own deviation SOP. The investigation must extend to other batches and be reviewed by the quality unit under 21 CFR 211.192.

**Record map (centre).** A fixed layout, not a free-floating graph. The deviation (its Veeva record) is in the centre. Around it, one node per source:

- Batch record (SAP)
- Lab results (LabWare)
- Equipment and maintenance (Maximo)
- Training records (HR system)

Two marks, visually different:

- **Highlight**: the node where the deviation was detected or that it concerns, for example LabWare for an out-of-range result.
- **Warning**: a node where Trace found something missing or out of range, with a one-line reason. The four deliberate gaps in the site show up here.

A node opens its records only on click, each with its source system and record number.

**Right panel.** The one SOP section that governs what the deviation is about, from `sop_sections_for_deviation`: a missing signature shows the second-person verification section, not the SOP for the process step it happened in. Below it, what was done for similar past deviations. Nothing is recommended from an SOP section that is not about the deviation.

**See other deviations (bottom).** Opens the related past deviations from `related_deviations` (records, keyword and meaning, scored against the answer key). Each shows why it matched, the cause recorded, what was done, whether a CAPA was opened, and whether the problem came back afterwards.

## Priority

A visible rule, not a model. Each open deviation is High, Medium or Low, and the reasons show on hover.

| Input | Source |
|---|---|
| Other batches exposed | Count of batches sharing the same material lot or equipment in the window, from `batch_usage` |
| Severity | The site's class: minor, major, critical |
| Time | Days left on the 30-day clock |
| Recurrence | Count of related past deviations, and whether an earlier fix failed |

Default rule (adjust after seeing it on the data): High if critical, or major with any other input raised, or five or fewer days left. Low if minor with no exposed batches, no recurrence and more than ten days left. Medium otherwise.

Cause type (person, equipment, material, procedure) is not an input here because it is unknown until step 2 is done. It is used in the CAPA tab, where a repeated "person" cause raises the rank, since FDA criticises investigations that close repeatedly on human error.

## QA review

Trace does not judge a deviation by the one batch or machine it was raised on. FDA's warning letters show why: of the 67 letters that cite the investigation rule (21 CFR 211.192), 34 criticise problems that kept coming back and 28 criticise investigations that were not extended to other batches. So Trace traces each deviation outward, to the other batches that share its materials or equipment and to the earlier deviations like it, and puts both in front of the QA reviewer before the deviation can be closed.

### Rating and two signals, no verdict

Trace does not decide whether a deviation is escalated. A QA reviewer weighs more than Trace can see, and many escalations have nothing to do with either signal below. What Trace does is put three things at the top of the QA review that are otherwise spread across systems and easy to miss:

- **Rating**: the deviation's priority (High, Medium or Low), the same value as the queue, with the reasons that produced it. See Priority.
- **Occurred before**: how many similar deviations, over how many months, the cause recorded each time, and whether a permanent fix was ever opened. From `cause_pattern`.
- **Other batches**: how many batches share the lot or equipment, and how many the investigation did not assess.

Each signal shows its count from the site's records, and the list behind it stays closed until the reviewer opens it. When a count is zero the line says so plainly ("First of its kind", "No other batches share the lot or equipment"). There is no "Escalate: recommended" and no "No escalation needed".

Why these two signals: they are the two investigation failures FDA cites most in the warning letters we read (51 of the 67 letters citing 21 CFR 211.192 mention one or both, by keyword count). That basis belongs in the pitch and on the results page. It is not repeated on each deviation, because it would say the same thing every time.

FDA appears on a deviation only as a linked FDA case, from check 3 below, and only when the QA reviewer presses the button. No linked case does not mean the deviation needs less review.

The button that opens a permanent fix reads "Escalate"; it means opening a CAPA.

### The three checks

The operator never sees the evaluator. It works for the QA reviewer, who decides whether an investigation is adequate. When a deviation reaches "Awaiting QA approval", the QA reviewer opens it and sees three checks, each answered from the records and not from the operator's write-up:

1. **Other batches**: the batches sharing the lot or equipment, and whether the operator's assessment covered them.
2. **Occurred before**: the related past deviations, the cause recorded each time, and whether it came back after the fix. Above the list, one line from `cause_pattern` states the pattern, for example "3 similar deviations in 18 months, all closed as operator error, no CAPA" or "3 similar deviations in 9 months, a different cause each time, no CAPA", followed by "Consider a CAPA" when there are at least two earlier similar deviations and no CAPA was opened or the problem came back after one. It is a count from the records, not a model's opinion; the QA reviewer decides. This is the paper's untested suggestion of similarity on root cause (see Sources).
3. **What FDA has said**: findings from the evaluator. It does not run by itself. The check shows a "Check FDA findings" button; the evaluator runs only when the QA reviewer presses it, and the result stays on the deviation until the investigation is submitted again.

The evaluator does not grade the investigation. It tells the QA reviewer whether anything in FDA's history bears on this deviation given what the site's records show, and "nothing related" is its normal answer. An FDA finding is shown only when a specific site fact mirrors what FDA criticised (for example three earlier deviations closed on the same cause with no CAPA); a shared topic is not enough. Its instructions are in `prompts/evaluator.md`, used by both the app and the tests.

Tested on the simulated site (`pipeline/site/evaluator_test.py`): with the site context it spoke on 27 of 44 deviations that repeat an earlier one and on 0 of 13 that are the first of their kind; without the context, 5 of 44 and 0 of 13. An earlier, looser version of the instructions spoke on 41 of 44 and 3 of 13, but paired some site facts with FDA quotes about a different kind of failure; the rule that FDA's words must fit the site fact trades coverage for fit.

How the evaluator produces the third check:

1. Search text = the deviation's description plus the operator's cause and correction.
2. `precedents_for_text` ranks the 1,188 FDA findings by keyword and by meaning, merges the two rankings by position, and keeps the top 8. Held-out letters are excluded.
3. Claude receives those 8 findings, the investigation, and the results of checks 1 and 2, and returns a challenge only where FDA's criticism applies to what this investigation did or left out. Each challenge carries the word-for-word FDA quote and the letter it came from.
4. At most three are shown. If nothing applies, the check says "No related FDA findings".

The QA reviewer then approves, or returns the investigation with the challenges they choose attached. The operator sees only what QA sent back. There is no gate on the operator and no browsable precedents panel.

Trade-off accepted: a gap is found at review and not while the operator is writing, so a weak investigation costs one return trip. In exchange the operator's work is not interrupted, and the judgement sits with the person the rule makes responsible for it.

## Tab 2: Library

A list of all deviations, newest first, searchable: ID, title, date, cause, actions taken, CAPA link, approver. Each row opens a single printable record page. At its top is a **timeline of how the deviation was handled**: raised, assigned, each of each stage completed, any return by QA with its challenges, and QA approval, each with the person and the date. Below it are the linked documents by source system and record number. The timeline is drawn as a line with a point per event, not written as a list.

For deviations worked in the app, the timeline comes from the action log. For the site's historical deviations only the dates the records hold are shown (raised, CAPA opened, effectiveness check, closed); no dates are invented to fill the gaps.

## Build order

Cut from the bottom if time runs out.

1. Deviations tab: sign-in, queue with priority, record map, progress line, see other deviations.
2. QA review with the evaluator.
3. Library.

Then: results page (what FDA criticises in investigations, the comparison with the paper from `paper_comparison`, retrieval scores, the site-context test, held-out letters), deploy, two rehearsals.

## What carries over

| Piece | State |
|---|---|
| FDA letters | 198 real warning letters, 1,188 verified findings with embeddings, 20 letters held out as tests |
| Simulated site | 150 deviations, 123 batch records, lab results, equipment, work orders, SOPs, people; eight recurring problems recorded in an answer key the app cannot read |
| Similar deviations search | `related_deviations` in `db/retrieval.sql`; finds a related deviation in the top 5 for 85% of the 36 recurring-problem deviations |
| FDA search | `precedents_for_deviation` and `precedents_for_text`; built, not yet scored |
| App code | Queue, record gathering (finds the four gaps), Challenge call and gate, QA approve and return: reused behind the new screens |

## Data changes for this design

- `deviations.title`: a short title for the queue, generated once from the existing description.
- `deviations.steps`: the four stages with person, time and the operator's cause and correction. Closed deviations are filled from their existing sections.
- `precedents_for_text` takes the search text as an argument, so the evaluator can include the cause and correction.
- `sop_sections` and `sop_sections_for_deviation`: the SOP section closest to a deviation's description.

## Decisions kept from earlier designs

| Area | Decision |
|---|---|
| Retrieval | Three methods, nothing trained: records, keyword, meaning, merged by rank position. Follows Salami et al. for the embedding method and their suggested additions (see Sources). |
| Real data | FDA drug CGMP warning letters since 2021 to prescription, biologic, ingredient, sterile over-the-counter and compounding manufacturers. FY2025 inspection observation counts. |
| Site data | Fully simulated and labelled "simulated" in the app. System names (Veeva, SAP, LabWare, Maximo) are examples, not a claim about any company's setup. |
| Email | Not a source and not an output. |
| Stack | Python scripts for data; Next.js app; Supabase (Postgres) as the only database. |

## Defaults I chose that were not discussed

Object to any of these and they change.

- The thresholds in the priority rule.
- The definition of FDA exposure in the CAPA tab.
- The record map has a training-records node.
- The live demo deviation stays the visible-particulates case, `DEV-2026-0070`.

## Claims to fix before the pitch

- Rule 211.192 is cited 236 times in our FY2025 count and 116 times in one published FY2024 figure. Reconcile the counting method before quoting either.
- Say "investigations", not "CAPAs", when describing what FDA cites: Part 211 does not use the term CAPA.
- The notice of inspection is Form 482. FDA writes the Form 483; responding within 15 business days is FDA policy, not law.
- No published figures exist for time per deviation or throughput gains. Present reluctance to use AI as first-hand observation.
- The retrieval scores are on simulated data, which flatters text search. Only the held-out letter test rests on real data.

## Sources

- **The paper Trace builds on.** Salami H, Smith-Goettler B, Yadav V, et al. (Merck & Co.). Preprint: "Can Foundational Large Language Models Assist with Conducting Pharmaceuticals Manufacturing Investigations?", [arXiv:2404.15578](https://arxiv.org/abs/2404.15578v1), April 2024 (full text read). Published as "How can language models assist with pharmaceuticals manufacturing deviations and investigations?", *International Journal of Pharmaceutics* 669:125100, 2025, doi:[10.1016/j.ijpharm.2024.125100](https://doi.org/10.1016/j.ijpharm.2024.125100) (abstract read only).

  What the preprint did:
  - 20 real investigation reports. GPT-3.5, GPT-4 and Claude-2 extracted five facts from each (date, site, batches, quality impact, root cause), scored by hand as accurate, acceptable or inaccurate. GPT-4 and Claude-2 did best; one Claude-2 answer inferred a site that the report never stated.
  - For similarity, a short paragraph describing each incident was embedded with OpenAI's ada-002 and every pair compared by cosine similarity. Pairs with high similarity had related descriptions when inspected by hand, but not always the same root cause, and many unrelated pairs also scored around 0.9 because all the text is from one narrow domain.
  - Suggested improvements, not tested: similarity on root cause, filtering on metadata such as product line, and keyword filters. Giving the retrieved cases to a generative model to help with a new investigation is proposed, not evaluated.

  How Trace relates:

  | Preprint | Trace |
  |---|---|
  | Embedding similarity on incident descriptions, inspected by hand on 20 real reports | The same method on 150 simulated deviations with known groupings, so it can be scored: a related deviation in the top 5 for 87% of cases |
  | Unrelated pairs also score high | Seen here too: embeddings alone grouped the particulates deviation with filter failures |
  | Suggests metadata and keyword search alongside | Built and scored: records (shared equipment, lots, step) and keyword search merged with embeddings |
  | Proposes passing retrieved cases to a generative model | Built and tested on the simulated site: with the retrieved site context the evaluator flagged 27 of 44 repeat deviations, without it 5 of 44 |
  | An evaluation study, no tool | A workflow for operators and QA reviewers |

  The preprint used real records without ground truth; Trace uses simulated records with ground truth. Neither is a test on real records with known answers.
- **21 CFR 211.192**, production record review: unexplained discrepancies must be investigated, the investigation must extend to other batches that may be affected, and the quality unit reviews it.

## Parked: CAPA management

Parked on 13 December so the Deviations and Library tabs can be finished properly. The database side exists (`recurring_problems`, `fda_exposure`, `deviations.problem_group`); no screen is built. The design is kept below, commented out.

<!--
## Tab 3: CAPA management

A ranked list of problems for managers. Two sources feed it:

- Deviations where the investigator ticked "Recommend a CAPA".
- Recurring problems Trace detects itself: groups of related deviations with no CAPA, or with a CAPA after which the problem came back.

A recurring problem is the same kind of event, in the same place, at least three times. Trace finds them by unsupervised clustering (HDBSCAN) of the deviation embeddings, restricted to deviations that share a process step or equipment, with a smallest group of three. No setting is chosen from the answer key; the key is used only to score the result (seven of the eight planted problems found).

Each row shows its inputs side by side and a rank built from them:

| Input | Meaning |
|---|---|
| Batches affected | Across all deviations in the group |
| Recurrence | How many times, and whether a past CAPA failed |
| Cause type | As recorded by investigators; repeated "person" causes raise the rank |
| FDA exposure | How many distinct warning letters contain a finding close in meaning to this problem, with the most-cited rule among them and its FY2025 citation count |

FDA exposure measures how often FDA has acted on this kind of failure at other firms. It is not a measure of patient harm; severity and batches affected stand for that.

Actions per row: **Open a CAPA** or **Decline with a reason**. Both are recorded with the manager's name. Each row also shows a count-per-month trend for its group. There is no forecast.
-->
