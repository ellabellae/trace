# Trace

Trace helps the people who investigate manufacturing deviations at a pharmaceutical site. A deviation is a departure from an approved process or procedure. Each one has to be investigated, and FDA most often criticises investigations for two things: treating a recurring problem as a series of unrelated events, and not checking the other batches that could be affected.

Trace puts the site's own records and FDA's published findings in front of the investigator and the quality reviewer at the point they need them.

## What it does

| Screen | Who uses it | What Trace adds |
|---|---|---|
| Deviations | Operator | A prioritised queue. For each deviation: the linked records, the other batches that share its materials or equipment, and how similar past deviations were closed. |
| Trace button | Operator | For a deviation that has happened before, reads every batch record and the maintenance log and names what the affected batches have in common, or says it found nothing. |
| Quality review | QA reviewer | Three checks from the records: other batches, occurred before, and, on request, FDA findings that bear on this investigation, each with FDA's exact words and a link to the letter. |
| Library | Inspector | Every deviation with its timeline, documents and approvals on one page. |

Trace does not decide anything. The reviewer approves, returns or escalates.

## The data

**FDA findings are real.** 198 FDA drug manufacturing warning letters (January 2021 to November 2026) were downloaded from fda.gov. Claude split each letter into findings in a fixed format. A script kept a finding only if its quotes appear word for word in the letter: 1,188 kept, 8 rejected. Twenty letters (47 findings) are held out of the search and used only as test cases.

**The site is simulated.** No public source has a real plant's deviations, so `pipeline/site/generate_site.py` builds one: 123 batches, 150 deviations, 195 work orders, 732 lab results, 7 procedures, 31 people, 17 pieces of equipment. Eight recurring problems are planted in it, each with a cause that sits in a different kind of record (a supplier, a calibration interval, a shift). They account for 36 of the 150 deviations. The causes are written to an answer key that the app cannot read; only the test scripts use it. The reasoning is in [docs/adr/0001-simulated-site-real-fda-letters-as-tests.md](docs/adr/0001-simulated-site-real-fda-letters-as-tests.md).

## How it works

- **Finding similar deviations.** Three methods, nothing trained: shared records (equipment, material lots, process step), keyword search, and embedding similarity, merged by rank position. See `db/retrieval.sql`.
- **Grouping recurring problems.** HDBSCAN on embedding distance, with one rule: two deviations can only be grouped if they share a process step or a piece of equipment. See `pipeline/site/cluster_deviations.py`.
- **Trace button.** The database builds one table with a row per batch, plus the calibration and repair work orders. Claude reads it in one call with a fixed prompt (`prompts/trace.md`) and returns a structured answer.
- **FDA check.** The deviation and the investigator's stated cause are searched against the findings by keyword and by embedding. The top 8 go to Claude with the site's records (`prompts/evaluator.md`). It may raise at most three, and each must cite one of the 8, so every point links to a real letter.

## How it was tested

| Test | Result | Script |
|---|---|---|
| Grouping, against the planted problems | 32 of 36 planted deviations grouped correctly; 10 unrelated deviations pulled in | `pipeline/site/cluster_deviations.py` |
| Similar-deviation search | A related deviation in the top 5 for 85% of the 36 planted deviations | `pipeline/site/score_retrieval.py` |
| Trace button | 7 of 8 planted causes named; missed the freeze-dryer leak | `pipeline/site/trace_test.py` |
| FDA check on 47 held-out findings | Raised FDA's point in full for 20 and in part for 23. Claude with no findings library: 23 and 19 | `pipeline/fda/held_out_test.py` |
| FDA check, staying silent | Spoke on 27 of 44 repeat deviations and 0 of 13 first-of-their-kind deviations | `pipeline/site/evaluator_test.py` |

![The group found for each planted problem](docs/figures/cluster_recovery.png)

## Limits

- The site is simulated and its problems were planted by the same person who wrote the tests. Real deviations will be messier.
- On the held-out letters the findings library did not make the FDA check more accurate than Claude alone. Its value is that every point links to a real letter.
- The held-out cases are all known failures, and the stay-silent test is small and on simulated data. How often the check raises a point a real reviewer would not want is not known.
- The FDA library is a snapshot. FDA has no API for warning letters.
- The Trace button reads every batch in one call. That works for 123 batches and would not for a real site's thousands.
- No engineer has used it yet.

## Layout

| Folder | Contents |
|---|---|
| `web/` | The app: Next.js and TypeScript. See [web/README.md](web/README.md). |
| `pipeline/fda/` | Fetch, extract, verify, embed and load the warning letters; the held-out test. |
| `pipeline/site/` | Generate the site, group deviations, score the search, test the Trace button and the FDA check. |
| `db/` | Postgres schema and the search functions. |
| `prompts/` | The two prompts, shared by the app and the tests. |
| `data/fda/` | The letters, the extracted findings and the test results. |
| `data/site/` | The simulated site's records. |
| `docs/` | The build plan and the decision record. Terms are in [GLOSSARY.md](GLOSSARY.md). |

## Running it

You need a Supabase project (Postgres with the pgvector extension, and the function in `supabase/functions/embed`) and an Anthropic API key.

1. Copy `.env.example` to `.env` at the repository root and fill in the four values.
2. Create the tables and functions from the files in `db/`.
3. Load the data: `pip install -r requirements.txt`, then run the load, embed and grouping scripts in `pipeline/fda/` and `pipeline/site/`. The header of each script says what it reads, what it writes and when to run it.
4. Start the app: `cd web && npm install && npm run dev`.

The extracted findings and the simulated site are already in `data/`, so the letters do not need to be fetched or extracted again.

## Stack

Next.js 16 and TypeScript; Postgres on Supabase with pgvector; Claude Opus 5.5 for the Trace button and the FDA check; gte-small for embeddings; Python for the data pipeline.

Built with Claude Code as a coding assistant.
