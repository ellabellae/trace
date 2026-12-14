-- Static content for the results page: how Trace relates to the paper it
-- builds on (Salami et al., arXiv:2404.15578; see docs/plan.md, Sources).
-- Safe to re-run.
create table if not exists paper_comparison (
  position int primary key,
  paper    text not null,     -- what the preprint did or said
  trace    text not null,     -- what Trace did
  result   text,              -- Trace's measured result, if any
  data     text               -- what the result was measured on
);
alter table paper_comparison enable row level security;
drop policy if exists "read paper_comparison" on paper_comparison;
create policy "read paper_comparison" on paper_comparison for select using (true);
delete from paper_comparison;
insert into paper_comparison values
 (1, 'Embedded a short description of each of 20 real deviations (OpenAI ada-002) and compared every pair by cosine similarity. Similar pairs were checked by eye.',
     'Same method on 150 deviations with known groupings, so the result can be scored.',
     'A related deviation in the top 5 for 87% of 36 recurring-problem deviations', 'Simulated site'),
 (2, 'Found that similar descriptions do not always share a root cause, and that many unrelated pairs also score about 0.9.',
     'Saw the same: on embeddings alone the particulates deviation was grouped with filter failures.',
     null, 'Simulated site'),
 (3, 'Suggested, without testing, adding metadata filters and keyword search.',
     'Built both and merged them with embeddings: shared equipment, material lots and process step, plus keyword search.',
     'Records alone 53%, keyword alone 79%, meaning alone 87%, all three 85% (top 5); all three find 99% in the top 10', 'Simulated site'),
 (4, 'Suggested, without testing, similarity based on root cause.',
     'Counts whether similar earlier deviations closed on the same recorded cause, and prompts the QA reviewer to consider a CAPA.',
     null, 'Simulated site'),
 (5, 'Proposed, without testing, passing the retrieved cases to a generative model to help with a new investigation.',
     'Built and tested: the evaluator sees the retrieved site history when checking a deviation against FDA findings.',
     'Flagged 27 of 44 repeat deviations with the site history, 5 of 44 without it; none of 13 first-of-a-kind deviations either way', 'Simulated site'),
 (6, 'Used generative models to extract five facts from each report, scored by hand.',
     'Extracted 1,196 findings from 198 real FDA warning letters, each checked word for word against the letter.',
     '1,188 of 1,196 quotes verified (99.3%)', 'Real FDA letters'),
 (7, 'An evaluation study on real records with no answer key. No tool.',
     'A working tool for operators and QA reviewers, tested on simulated records with an answer key.',
     null, null);
