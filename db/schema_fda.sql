-- FDA side of the data contract in docs/plan.md.
-- Safe to re-run: the loader drops and recreates these three tables.

create extension if not exists vector;

drop table if exists findings;
drop table if exists letters;
drop table if exists citation_counts;

create table letters (
  id             text primary key,          -- the letter's slug on fda.gov
  firm           text not null,
  issue_date     date,
  posted_date    date,
  subject        text,
  issuing_office text,
  kind           text,                      -- kind of manufacturer, from letter_kinds.jsonl
  url            text not null,
  full_text      text not null,
  held_out       boolean not null default false   -- test letters, kept out of precedent search
);

create table findings (
  id               text primary key,        -- <letter id>#<n>
  letter_id        text not null references letters(id) on delete cascade,
  violation_number int,
  section_heading  text,
  rules_cited      text[] not null default '{}',
  failure_type     text,
  what_failed      text not null,
  firm_response    text,
  fda_criticism    text,
  fda_requested    text,
  failure_quote    text not null,           -- copied word for word from the letter
  criticism_quote  text,
  embedding        vector(384),             -- gte-small, filled by pipeline/fda/embed_findings.py
  -- keyword search over the parts an investigator's wording could match
  search tsvector generated always as (
    to_tsvector('english',
      coalesce(failure_type, '') || ' ' || what_failed || ' ' ||
      coalesce(fda_criticism, '') || ' ' || failure_quote)
  ) stored
);

create index findings_letter_idx on findings (letter_id);
create index findings_search_idx on findings using gin (search);
create index findings_rules_idx  on findings using gin (rules_cited);
create index findings_embedding_idx on findings using hnsw (embedding vector_cosine_ops);

create table citation_counts (
  fiscal_year       int  not null,
  cite_id           int  not null,
  rule              text not null,          -- e.g. 21 CFR 211.192
  short_description text,
  long_description  text,
  frequency         int  not null,          -- inspection reports (483s) citing it that year
  primary key (fiscal_year, cite_id)
);

-- The app reads these with the public key; nothing may write with it.
alter table letters         enable row level security;
alter table findings        enable row level security;
alter table citation_counts enable row level security;
create policy "read letters"         on letters         for select using (true);
create policy "read findings"        on findings        for select using (true);
create policy "read citation counts" on citation_counts for select using (true);
