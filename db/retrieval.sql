-- Retrieval: how Trace finds deviations related to the one being investigated,
-- and the FDA findings that are precedents for it.
--
-- Three methods, nothing trained (docs/plan.md, Retrieval):
--   by records   what the two deviations share in the site's records
--   by keyword   words they share
--   by meaning   closeness of their embeddings
-- and one function that combines them by rank position.
--
-- The app and the scoring script call the same functions, so what is scored
-- is what is shown. Safe to re-run.

-- ---------------------------------------------------------------------------
-- By records
--
-- Every deviation is described by the things its records tie it to. Two
-- deviations are related by records when they share some of these. A shared
-- thing counts for more the rarer it is: sharing the filling line means
-- little because nearly every batch uses it; sharing a stopper supplier used
-- by a few batches means a lot. The weight is ln(deviations / deviations that
-- have it), so nothing is tuned by hand.
--
-- Only deviations at the same process step or on the same equipment are
-- considered. Without that limit this method mostly returns deviations on
-- neighbouring batches, which share many material lots whatever went wrong:
-- useful context for an investigation, but not "has this happened before".

create or replace view deviation_attributes as
  select d.id as deviation_id, 'equipment' as kind, d.equipment_id as value,
         'Same equipment: ' || e.name || ' (' || e.id || ')' as label
    from deviations d join equipment e on e.id = d.equipment_id
  union
  select d.id, 'step', d.step, 'Same process step: ' || replace(d.step, '_', ' ')
    from deviations d where d.step is not null
  union
  select d.id, 'lot', u.material_lot, 'Same lot of ' || lower(u.material) || ': ' || u.material_lot
    from deviations d join batch_usage u on u.batch_id = d.batch_id where u.material_lot is not null
  union
  select d.id, 'supplier', u.material || '|' || u.supplier, initcap(split_part(u.material, ',', 1)) || ' from ' || u.supplier
    from deviations d join batch_usage u on u.batch_id = d.batch_id where u.supplier is not null
  union
  select d.id, 'operator', u.operator, 'Same operator ran this step'
    from deviations d join batch_usage u on u.batch_id = d.batch_id and u.step = d.step where u.operator is not null
  union
  select d.id, 'shift', u.step || '|' || s.shift, 'This step ran on the same shift (' || s.shift || ')'
    from deviations d join batch_usage u on u.batch_id = d.batch_id and u.step = d.step
    cross join lateral (select case when extract(hour from u.started_at) >= 6 and extract(hour from u.started_at) < 14 then 'A'
                                    when extract(hour from u.started_at) >= 14 and extract(hour from u.started_at) < 22 then 'B'
                                    else 'C' end as shift) s;

create or replace function related_by_records(q_id text, max_results int default 20, only_earlier boolean default true)
returns table (id text, score double precision, reasons text[])
language sql stable as $$
  with n as (select count(*)::float as total from deviations),
  q as (select raised_at, step, equipment_id from deviations where deviations.id = q_id),
  df as (select kind, value, count(distinct deviation_id) as holders from deviation_attributes group by kind, value),
  shared as (
    select a.deviation_id, ln(n.total / df.holders) as weight,
           mine.label || ' — ' || df.holders || ' of ' || n.total::int || ' deviations' as reason
      from deviation_attributes mine
      join deviation_attributes a using (kind, value)
      join df using (kind, value), n
     where mine.deviation_id = q_id and a.deviation_id <> q_id and df.holders < n.total
  ),
  -- Raised within 30 days of each other, weighted by how unusual that is for this deviation.
  near as (
    select d.id as deviation_id,
           ln(n.total / greatest(1, (select count(*) from deviations x, q where abs(extract(epoch from x.raised_at - q.raised_at)) <= 30 * 86400))) as weight,
           'Raised within 30 days of each other' as reason
      from deviations d, q, n
     where d.id <> q_id and abs(extract(epoch from d.raised_at - q.raised_at)) <= 30 * 86400
  ),
  everything as (select * from shared union all select * from near)
  select e.deviation_id, sum(e.weight), array_agg(e.reason order by e.weight desc)
    from everything e join deviations d on d.id = e.deviation_id, q
   where e.weight > 0 and (not only_earlier or d.raised_at < q.raised_at)
     and (d.step = q.step or d.equipment_id = q.equipment_id)      -- same place in the process: see note above
   group by e.deviation_id
   order by 2 desc, 1
   limit max_results;
$$;

-- ---------------------------------------------------------------------------
-- By keyword
--
-- Any word of the description may match (a strict all-words match finds
-- nothing for a full sentence). Postgres ranks by how many words match and how often.

create or replace function related_by_keyword(q_id text, max_results int default 20, only_earlier boolean default true)
returns table (id text, score double precision, reasons text[])
language sql stable as $$
  with q as (select raised_at, to_tsvector('english', description) as words from deviations where deviations.id = q_id),
  query as (select to_tsquery('english', string_agg(quote_literal(lexeme), ' | ')) as any_word from q, unnest(q.words))
  select d.id, ts_rank(d.search, query.any_word)::double precision,
         array['Shared words: ' || (select string_agg(w.lexeme, ', ' order by w.lexeme)
                                      from unnest(q.words) w join unnest(d.search) s on s.lexeme = w.lexeme)]
    from deviations d, q, query
   where d.id <> q_id and d.search @@ query.any_word and (not only_earlier or d.raised_at < q.raised_at)
   order by 2 desc, 1
   limit max_results;
$$;

-- ---------------------------------------------------------------------------
-- By meaning

create or replace function related_by_meaning(q_id text, max_results int default 20, only_earlier boolean default true)
returns table (id text, score double precision, reasons text[])
language sql stable as $$
  select d.id, 1 - (d.embedding <=> q.embedding),
         array['Similar description (' || round((100 * (1 - (d.embedding <=> q.embedding)))::numeric) || '% alike)']
    from deviations d, deviations q
   where q.id = q_id and d.id <> q_id and d.embedding is not null and q.embedding is not null
     and (not only_earlier or d.raised_at < q.raised_at)
   order by d.embedding <=> q.embedding, d.id
   limit max_results;
$$;

-- ---------------------------------------------------------------------------
-- Combined
--
-- Each chosen method ranks its own top 30. A deviation's combined score is the
-- sum of 1 / (60 + rank) over the methods that found it, so one ranked high by
-- several methods rises and no weights need tuning.

create or replace function related_deviations(q_id text, max_results int default 10, only_earlier boolean default true,
                                              methods text[] default array['records', 'keyword', 'meaning'])
returns table (id text, score double precision, records_rank int, keyword_rank int, meaning_rank int, reasons text[])
language sql stable as $$
  with r as (select x.id, x.reasons, row_number() over (order by x.score desc, x.id)::int as rank
               from related_by_records(q_id, 30, only_earlier) x where 'records' = any(methods)),
       k as (select x.id, x.reasons, row_number() over (order by x.score desc, x.id)::int as rank
               from related_by_keyword(q_id, 30, only_earlier) x where 'keyword' = any(methods)),
       m as (select x.id, x.reasons, row_number() over (order by x.score desc, x.id)::int as rank
               from related_by_meaning(q_id, 30, only_earlier) x where 'meaning' = any(methods)),
       ids as (select r.id from r union select k.id from k union select m.id from m)
  select ids.id,
         coalesce(1.0 / (60 + r.rank), 0) + coalesce(1.0 / (60 + k.rank), 0) + coalesce(1.0 / (60 + m.rank), 0),
         r.rank, k.rank, m.rank,
         coalesce(r.reasons, '{}') || coalesce(m.reasons, '{}') || coalesce(k.reasons, '{}')
    from ids left join r using (id) left join k using (id) left join m using (id)
   order by 2 desc, 1
   limit max_results;
$$;

-- ---------------------------------------------------------------------------
-- FDA precedents for a deviation: findings from the library (never from
-- held-out test letters), by keyword and by meaning, combined the same way.

create or replace function precedents_for_deviation(q_id text, max_results int default 8)
returns table (finding_id text, score double precision, keyword_rank int, meaning_rank int)
language sql stable as $$
  with q as (select embedding, to_tsvector('english', description) as words from deviations where deviations.id = q_id),
  query as (select to_tsquery('english', string_agg(quote_literal(lexeme), ' | ')) as any_word from q, unnest(q.words)),
  library as (select f.* from findings f join letters l on l.id = f.letter_id where not l.held_out),
  k as (select f.id, row_number() over (order by ts_rank(f.search, query.any_word) desc, f.id)::int as rank
          from library f, query where f.search @@ query.any_word
         order by 2 limit 30),
  m as (select f.id, row_number() over (order by f.embedding <=> q.embedding, f.id)::int as rank
          from library f, q where f.embedding is not null and q.embedding is not null
         order by 2 limit 30),
  ids as (select k.id from k union select m.id from m)
  select ids.id, coalesce(1.0 / (60 + k.rank), 0) + coalesce(1.0 / (60 + m.rank), 0), k.rank, m.rank
    from ids left join k using (id) left join m using (id)
   order by 2 desc, 1
   limit max_results;
$$;

-- The same search for any text, such as a description plus the recorded cause
-- and correction. The caller embeds the text with the same model as the
-- findings and passes both.
create or replace function precedents_for_text(q_text text, q_embedding vector(384), max_results int default 8)
returns table (finding_id text, score double precision, keyword_rank int, meaning_rank int)
language sql stable as $$
  with query as (select to_tsquery('english', string_agg(quote_literal(lexeme), ' | ')) as any_word
                   from unnest(to_tsvector('english', q_text))),
  library as (select f.* from findings f join letters l on l.id = f.letter_id where not l.held_out),
  k as (select f.id, row_number() over (order by ts_rank(f.search, query.any_word) desc, f.id)::int as rank
          from library f, query where f.search @@ query.any_word
         order by 2 limit 30),
  m as (select f.id, row_number() over (order by f.embedding <=> q_embedding, f.id)::int as rank
          from library f where f.embedding is not null and q_embedding is not null
         order by 2 limit 30),
  ids as (select k.id from k union select m.id from m)
  select ids.id, coalesce(1.0 / (60 + k.rank), 0) + coalesce(1.0 / (60 + m.rank), 0), k.rank, m.rank
    from ids left join k using (id) left join m using (id)
   order by 2 desc, 1
   limit max_results;
$$;

-- FDA exposure for the CAPA tab: how many distinct warning letters hold a
-- finding close in meaning to the given text, and the rule those findings cite
-- most (regulations only; the general adulteration statute is in nearly every
-- letter and says nothing). A count of regulatory attention, not a measure of patient harm. The
-- count is sensitive to the cut-off: over the 150 site deviations the median is
-- 10 letters at 0.84, 1 at 0.86 and 0 at 0.88. The cut-off has not been validated.
create or replace function fda_exposure(q_embedding vector(384), min_similarity double precision default 0.86)
returns table (letters int, findings int, top_rule text, closest_finding text)
language sql stable as $$
  with close as (select f.id, f.letter_id, f.rules_cited, 1 - (f.embedding <=> q_embedding) as similarity
                   from findings f join letters l on l.id = f.letter_id
                  where not l.held_out and f.embedding is not null and 1 - (f.embedding <=> q_embedding) >= min_similarity),
  rules as (select rule, count(*) as n from close, unnest(rules_cited) as rule where rule like '21 CFR%' group by rule order by n desc, rule limit 1)
  select count(distinct letter_id)::int, count(*)::int, (select rule from rules),
         (select id from close order by similarity desc, id limit 1)
    from close;
$$;

-- ---------------------------------------------------------------------------
-- Recurring problems, for the CAPA management tab.
--
-- The grouping is done by pipeline/site/cluster_deviations.py: unsupervised
-- clustering (HDBSCAN) of the deviation embeddings, limited to deviations that
-- share a step or equipment, smallest group 3, written
-- to deviations.problem_group. A deviation with no group is a one-off.
-- The rank is a visible sum: 1 per minor, 3 per major and 6 per critical
-- deviation, plus 5 when a deviation was raised after a CAPA was opened in the
-- same group (an earlier fix did not hold).
alter table deviations add column if not exists problem_group text;
drop function if exists recurring_problems(double precision, int);
create or replace function recurring_problems()
returns table (problem_id text, deviation_ids text[], size int, minor int, major int, critical int, batches int,
               cause_categories text[], has_capa boolean, capa_failed boolean, first_raised date, last_raised date,
               raised_dates date[], rank_score int, fda_letters int, fda_top_rule text, fda_closest_finding text)
language sql stable as $$
  with labelled as (select id, problem_group as problem_id from deviations where problem_group is not null),
  groups as (
    select l.problem_id,
           array_agg(d.id order by d.raised_at) as deviation_ids,
           count(*)::int as size,
           count(*) filter (where d.classification = 'minor')::int as minor,
           count(*) filter (where d.classification = 'major')::int as major,
           count(*) filter (where d.classification = 'critical')::int as critical,
           count(distinct d.batch_id)::int as batches,
           array_agg(distinct d.stated_root_cause_category) filter (where d.stated_root_cause_category is not null) as cause_categories,
           bool_or(d.capa is not null) as has_capa,
           max(d.raised_at) > min((d.capa->>'opened_on')::date) as capa_failed,
           min(d.raised_at)::date as first_raised, max(d.raised_at)::date as last_raised,
           array_agg(d.raised_at::date order by d.raised_at) as raised_dates,
           avg(d.embedding) as centre
      from labelled l join deviations d on d.id = l.id
     group by l.problem_id)
  select g.problem_id, g.deviation_ids, g.size, g.minor, g.major, g.critical, g.batches, g.cause_categories, g.has_capa,
         coalesce(g.capa_failed, false), g.first_raised, g.last_raised, g.raised_dates,
         g.minor + 3 * g.major + 6 * g.critical + case when coalesce(g.capa_failed, false) then 5 else 0 end,
         e.letters, e.top_rule, e.closest_finding
    from groups g, fda_exposure(g.centre) e
   order by 14 desc, g.problem_id;
$$;

-- ---------------------------------------------------------------------------
-- The SOP sections that govern what a deviation is about, by keyword and by
-- meaning over the deviation's description. The deviation-management SOP is
-- left out: it governs every deviation and says nothing about this one.
-- The table is filled by pipeline/site/embed_sops.py.
create table if not exists sop_sections (
  sop_id text not null, sop_title text not null, number text not null, heading text not null, body text not null,
  embedding vector(384),
  search tsvector generated always as (to_tsvector('english', sop_title || ' ' || heading || ' ' || body)) stored,
  primary key (sop_id, number));

create or replace function sop_sections_for_deviation(q_id text, max_results int default 2)
returns table (sop_id text, sop_title text, number text, heading text, body text, score double precision)
language sql stable as $$
  with q as (select embedding, to_tsvector('english', description) as words from deviations where deviations.id = q_id),
  query as (select to_tsquery('english', string_agg(quote_literal(lexeme), ' | ')) as any_word from q, unnest(q.words)),
  library as (select * from sop_sections where sop_sections.sop_id <> 'SOP-QA-010'),
  k as (select s.sop_id, s.number, row_number() over (order by ts_rank(s.search, query.any_word) desc, s.sop_id, s.number)::int as rank
          from library s, query where s.search @@ query.any_word),
  m as (select s.sop_id, s.number, row_number() over (order by s.embedding <=> q.embedding, s.sop_id, s.number)::int as rank
          from library s, q where s.embedding is not null and q.embedding is not null)
  select s.sop_id, s.sop_title, s.number, s.heading, s.body,
         coalesce(1.0 / (60 + k.rank), 0) + coalesce(1.0 / (60 + m.rank), 0)
    from library s left join k using (sop_id, number) left join m using (sop_id, number)
   where k.rank is not null or m.rank is not null
   order by 6 desc, 1, 3
   limit max_results;
$$;

-- ---------------------------------------------------------------------------
-- For the QA review's "Occurred before" check: do similar deviations keep
-- closing on the same root cause? Looks at earlier deviations in the same
-- recurring-problem group (deviations.problem_group) and counts them by the
-- cause the site recorded. A count from the records; no model is involved.
-- consider_capa is true when there are at least two earlier similar deviations
-- and either no CAPA was ever opened for them or the problem came back after one.
create or replace function cause_pattern(q_id text)
returns table (earlier int, months int, top_cause text, top_cause_count int, causes jsonb,
               with_capa int, came_back_after_capa boolean, consider_capa boolean, earlier_ids text[])
language sql stable as $$
  with q as (select id, raised_at, problem_group from deviations where id = q_id),
  prior as (select d.* from deviations d, q
             where q.problem_group is not null and d.problem_group = q.problem_group and d.raised_at < q.raised_at),
  by_cause as (select coalesce(stated_root_cause_category, 'Not recorded') as cause, count(*)::int as n
                 from prior group by 1),
  totals as (select count(*)::int as earlier,
                    coalesce(ceil(extract(epoch from (select raised_at from q) - min(raised_at)) / 2629800.0), 0)::int as months,
                    count(*) filter (where capa is not null)::int as with_capa,
                    coalesce((select raised_at from q)::date > min((capa->>'opened_on')::date), false) as came_back,
                    array_agg(id order by raised_at) as ids
               from prior)
  select t.earlier, t.months,
         (select cause from by_cause order by n desc, cause limit 1),
         (select n from by_cause order by n desc, cause limit 1),
         coalesce((select jsonb_object_agg(cause, n) from by_cause), '{}'::jsonb),
         t.with_capa, t.came_back,
         t.earlier >= 2 and (t.with_capa = 0 or t.came_back),
         coalesce(t.ids, '{}')
    from totals t;
$$;

-- ---------------------------------------------------------------------------
-- Where the scoring script stores its results, for the app's results page.

create table if not exists retrieval_scores (
  methods            text primary key,      -- e.g. records, records+keyword, records+keyword+meaning
  found_in_top_5     numeric not null,      -- share of truly related deviations found in the top 5
  found_in_top_10    numeric not null,
  related_in_top_5   numeric not null,      -- share of the top 5 shown that are truly related
  queries            int not null,
  scored_at          timestamptz not null default now()
);
alter table retrieval_scores enable row level security;
drop policy if exists "read retrieval scores" on retrieval_scores;
create policy "read retrieval scores" on retrieval_scores for select using (true);

-- Everything the Trace call reads for one deviation, as text: this deviation, the earlier
-- deviations in its problem group with the cause each investigation recorded, one row per
-- batch (material suppliers, who ran this deviation's step and when, every reading), and
-- the calibration and corrective work orders. Only records dated up to the day the
-- deviation was raised. The app and pipeline/site/trace_test.py both send exactly this,
-- with prompts/trace.md. Returns null when there are fewer than two earlier deviations.
create or replace function trace_context(q_id text)
returns text language sql stable as $$
  with me as (select * from deviations where id = q_id),
  earlier as (select d.* from deviations d
               where d.id in (select unnest(earlier_ids) from cause_pattern(q_id))),
  affected as (select batch_id from me union select batch_id from earlier),
  b as (select r.* from batch_records r, me where r.started_at <= me.raised_at),
  mats as (select distinct regexp_replace(m->>'material', ',.*', '') as name
             from b, jsonb_array_elements(b.document->'materials') m),
  params as (select distinct r->>'parameter' as name
               from b, jsonb_array_elements(b.document->'steps') s, jsonb_array_elements(s->'readings') r),
  header as (
    select 'batch | product | start | deviations raised on this batch | '
        || (select string_agg(name || ' supplier', ' | ' order by name) from mats)
        || coalesce((select format(' | %1$s equipment | %1$s operator | %1$s shift | %1$s start | %1$s end | %1$s verified at', step)
                       from me where step is not null), '')
        || ' | ' || (select string_agg(name, ' | ' order by name) from params) as line),
  batch_rows as (
    select b.started_at,
           case when b.id in (select batch_id from affected) then 'AFFECTED ' else '' end || b.id
        || ' | ' || b.product || ' | ' || to_char(b.started_at, 'YYYY-MM-DD')
        || ' | ' || coalesce((select string_agg(d.id || ' ' || coalesce(d.title, ''), '; ' order by d.id)
                                from deviations d, me
                               where d.batch_id = b.id and d.raised_at <= me.raised_at), '-')
        || ' | ' || (select string_agg(coalesce(
                              (select m->>'supplier' from jsonb_array_elements(b.document->'materials') m
                                where regexp_replace(m->>'material', ',.*', '') = mats.name limit 1), '-'),
                            ' | ' order by mats.name) from mats)
        || coalesce((select ' | ' || coalesce(
                              (select format('%s | %s | %s | %s | %s | %s', s->>'equipment', s->>'operator',
                                        case when extract(hour from (s->>'start')::timestamp) between 6 and 13 then 'A'
                                             when extract(hour from (s->>'start')::timestamp) between 14 and 21 then 'B' else 'C' end,
                                        substr(s->>'start', 6), substr(s->>'end', 6), coalesce(substr(s->>'verified_at', 6), '-'))
                                 from jsonb_array_elements(b.document->'steps') s where s->>'step' = me.step limit 1),
                              '- | - | - | - | - | -')
                       from me where me.step is not null), '')
        || ' | ' || (select string_agg(coalesce(
                              (select (r->>'value') || case when (r->>'in_spec')::boolean then '' else '!' end
                                 from jsonb_array_elements(b.document->'steps') s, jsonb_array_elements(s->'readings') r
                                where r->>'parameter' = params.name limit 1), '-'),
                            ' | ' order by params.name) from params) as line
      from b)
  select case when (select count(*) from earlier) < 2 then null else
       (select format(E'THIS DEVIATION %s, raised %s, batch %s, step %s, equipment %s\n%s',
                      id, to_char(raised_at, 'YYYY-MM-DD'), coalesce(batch_id, 'none'), coalesce(step, 'none'),
                      coalesce(equipment_id, 'none'), description) from me)
    || E'\n\nEARLIER DEVIATIONS OF THE SAME KIND\n'
    || (select string_agg(format(E'%s, raised %s, batch %s\n  What happened: %s\n  Cause recorded (%s): %s\n  Looked back: %s',
                                 id, to_char(raised_at, 'YYYY-MM-DD'), coalesce(batch_id, 'none'), description,
                                 coalesce(stated_root_cause_category, 'not recorded'),
                                 coalesce(sections->>'root_cause_and_correction', 'not recorded'),
                                 coalesce(sections->>'occurred_before', 'not recorded')), E'\n' order by raised_at) from earlier)
    || E'\n\nALL BATCHES, oldest first, one row each. AFFECTED marks the batches of this deviation and the earlier ones. '
    || E'A reading followed by ! was outside its limit. Shifts: A 06:00-14:00, B 14:00-22:00, C 22:00-06:00.\n'
    || (select line from header) || E'\n'
    || (select string_agg(line, E'\n' order by started_at) from batch_rows)
    || E'\n\nWORK ORDERS, calibration and corrective (routine preventive maintenance left out)\n'
    || coalesce((select string_agg(format('%s %s %s [%s]: %s', w.date, w.equipment_id, w.type, w.status, w.description), E'\n' order by w.date)
                   from work_orders w, me where w.date <= me.raised_at::date and w.type <> 'Preventive'), 'none')
  end;
$$;

-- One column of the batch table that trace_context sends, for every batch, so the app can
-- draw what the Trace call found from the records instead of quoting the model. col is a
-- column name exactly as in that table's header row: "<material> supplier", a reading's
-- name, "product", or "<this deviation's step> equipment / operator / shift / start / end /
-- verified at" (start, end and verified at come back as the time of day). low and high are
-- the reading's limits. A name that matches nothing returns every value as null.
create or replace function trace_series(q_id text, col text)
returns table (batch_id text, started_at timestamp, value text, out_of_limit boolean,
               low double precision, high double precision, affected boolean)
language sql stable as $$
  with me as (select * from deviations where id = q_id),
  affected as (select batch_id from me
               union select d.batch_id from deviations d
                      where d.id in (select unnest(earlier_ids) from cause_pattern(q_id))),
  b as (select r.* from batch_records r, me where r.started_at <= me.raised_at)
  select b.id, b.started_at, v.value, coalesce(v.out_of_limit, false), v.low, v.high,
         b.id in (select a.batch_id from affected a)
    from b left join lateral (
      select x.* from (
        select b.product as value, false as out_of_limit, null::double precision as low, null::double precision as high
         where col = 'product'
        union all
        select m->>'supplier', false, null, null
          from jsonb_array_elements(b.document->'materials') m
         where col = regexp_replace(m->>'material', ',.*', '') || ' supplier'
        union all
        select r->>'value', not (r->>'in_spec')::boolean, (r->>'low')::double precision, (r->>'high')::double precision
          from jsonb_array_elements(b.document->'steps') s, jsonb_array_elements(s->'readings') r
         where r->>'parameter' = col
        union all
        select case substr(col, length(me.step) + 2)
                 when 'equipment' then s->>'equipment'
                 when 'operator' then s->>'operator'
                 when 'shift' then case when extract(hour from (s->>'start')::timestamp) between 6 and 13 then 'A'
                                        when extract(hour from (s->>'start')::timestamp) between 14 and 21 then 'B' else 'C' end
                 when 'start' then substr(s->>'start', 12)
                 when 'end' then substr(s->>'end', 12)
                 when 'verified at' then substr(s->>'verified_at', 12) end, false, null, null
          from jsonb_array_elements(b.document->'steps') s, me
         where me.step is not null and s->>'step' = me.step and col like me.step || ' %'
           and substr(col, length(me.step) + 2) in ('equipment', 'operator', 'shift', 'start', 'end', 'verified at')
      ) x limit 1) v on true
   order by b.started_at;
$$;
