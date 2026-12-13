-- Simulated site side of the data contract in docs/plan.md.
-- Each table stands for one source system the app reads through its own connector:
--   people                      HR and training system
--   equipment, work_orders      IBM Maximo (work_orders is the equipment logbook)
--   sops, deviations            Veeva Vault
--   batch_records, batch_usage  SAP (batch_usage is derived from the batch record document)
--   lab_results                 LabWare
-- Record ids are the record numbers shown in the app.
-- Re-running the loader drops and recreates these tables, which resets any edits made in the app.

create extension if not exists vector;

drop table if exists batch_usage, lab_results, deviations, work_orders, batch_records, sops, equipment, people cascade;

create table people (
  id         text primary key,
  name       text not null,
  role       text not null,
  department text not null check (department in ('operations', 'quality')),
  shift      text not null,
  training   jsonb not null default '[]'      -- [{sop, completed_on}]
);

create table equipment (
  id   text primary key,
  name text not null,
  type text not null,
  area text not null
);

create table work_orders (
  id           text primary key,
  equipment_id text not null references equipment(id),
  date         date not null,
  type         text not null,                  -- Preventive, Corrective, Calibration
  technician   text references people(id),
  description  text not null,
  status       text not null,                  -- Completed, Open
  completed_on date
);
create index work_orders_equipment_idx on work_orders (equipment_id, date);

create table sops (
  id       text primary key,
  title    text not null,
  sections jsonb not null                      -- [{number, heading, text}]
);

create table batch_records (
  id            text primary key,
  product       text not null,
  process_order text not null,
  started_at    timestamp not null,
  ended_at      timestamp not null,
  status        text not null,                 -- Released, Rejected, Quarantined, Awaiting release
  released_on   date,
  document      jsonb not null                 -- materials and lots, steps with equipment, operator and readings, yield, signatures
);

create table lab_results (
  id         text primary key,
  batch_id   text not null references batch_records(id),
  test       text not null,
  value      text not null,
  unit       text,
  limit_text text,
  passed     boolean not null,
  analyst    text references people(id),
  tested_on  date not null,
  note       text
);
create index lab_results_batch_idx on lab_results (batch_id);

create table deviations (
  id             text primary key,
  raised_at      timestamp not null,
  raised_by      text references people(id),
  batch_id       text references batch_records(id),
  step           text,
  equipment_id   text references equipment(id),
  title          text,                         -- short title for the queue, from pipeline/site/write_titles.py
  description    text not null,
  classification text check (classification in ('minor', 'major', 'critical')),
  state          text not null check (state in ('Open', 'Investigating', 'Challenged', 'Awaiting QA approval', 'Closed')),
  stated_root_cause_category text,
  sections       jsonb not null default '{}',  -- event_and_containment, impact_and_classification, root_cause_and_correction, occurred_before, capa_decision
  capa           jsonb,                        -- null for most deviations
  owner          text references people(id),
  approver       text references people(id),
  closed_at      date,
  steps          jsonb,                        -- written by the app: contain, cause, other_batches, correction, qa_approval
  capa_recommended boolean not null default false,
  capa_reason    text,
  embedding      vector(384),                  -- of the description, same model as findings
  search tsvector generated always as (
    to_tsvector('english', description || ' ' ||
      coalesce(sections->>'event_and_containment', '') || ' ' ||
      coalesce(sections->>'root_cause_and_correction', ''))
  ) stored
);
create index deviations_search_idx    on deviations using gin (search);
create index deviations_embedding_idx on deviations using hnsw (embedding vector_cosine_ops);
create index deviations_batch_idx     on deviations (batch_id);
create index deviations_equipment_idx on deviations (equipment_id);

-- Which batch used which equipment, operator and material lot, and when.
create table batch_usage (
  batch_id     text not null references batch_records(id),
  step         text not null,
  equipment_id text references equipment(id),
  operator     text references people(id),
  material_lot text,
  material     text,
  supplier     text,
  started_at   timestamp not null,
  ended_at     timestamp not null
);
create index batch_usage_batch_idx     on batch_usage (batch_id);
create index batch_usage_equipment_idx on batch_usage (equipment_id, started_at);
create index batch_usage_lot_idx       on batch_usage (material_lot);
create index batch_usage_operator_idx  on batch_usage (operator);

-- The app reads everything with the public key. It has no login, so for the demo it may
-- also add and update deviations with that key. Nothing else can be written.
do $$
declare t text;
begin
  foreach t in array array['people','equipment','work_orders','sops','batch_records','lab_results','deviations','batch_usage'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "read %s" on %I for select using (true)', t, t);
  end loop;
end $$;
create policy "add deviations"    on deviations for insert with check (true);
create policy "update deviations" on deviations for update using (true) with check (true);
