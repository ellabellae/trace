-- App side of the data contract in docs/plan.md: what investigators, QA
-- approvers and managers do in Trace. Safe to re-run: it never drops, so the log
-- is kept.
--
-- Neither table has a foreign key. The FDA loader drops and recreates
-- findings, and a key pointing at it would make that drop fail; deviations
-- belongs to the site loader, which may do the same.

create table if not exists challenges (
  id           bigint generated always as identity primary key,
  deviation_id text not null,
  section      text not null,               -- which of the five steps it is about (older rows: a section key)
  finding_id   text not null,               -- the precedent behind it: findings.id
  text         text not null,
  answer       text,
  answer_type  text check (answer_type in ('evidence', 'disagreement')),
  status       text not null default 'open' check (status in ('open', 'answered', 'collapsed')),
  created_at   timestamptz not null default now()
);

create index if not exists challenges_deviation_idx on challenges (deviation_id);

-- Every action taken in Trace, appended and never edited. The contract
-- lists time, seat, action and target record. Three columns are added:
-- person_id (who sat in the seat), deviation_id (so an investigation's
-- history is one indexed lookup) and detail (the words that went with the
-- action, such as the text of a request).
create table if not exists action_log (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  seat         text not null,               -- the person's role in Trace: investigator, qa or manager
  person_id    text not null,
  action       text not null,               -- e.g. request_raised, gap_recorded_as_finding, section_saved
  deviation_id text,
  target       text,                        -- the record acted on, e.g. LabWare:B-PH-105:Particle identification
  detail       jsonb not null default '{}'
);

create index if not exists action_log_deviation_idx on action_log (deviation_id, at);

-- The check on seat dates from the two-seat design; managers act now too.
alter table action_log drop constraint if exists action_log_seat_check;
alter table action_log add constraint action_log_seat_check check (seat in ('investigator', 'qa', 'manager'));

-- A manager's decision on a problem in the CAPA management tab. A problem is
-- either one deviation whose investigator recommended a CAPA
-- ("deviation:DEV-...") or a group of related deviations Trace detected
-- ("group:" plus the earliest deviation in it). The latest row per problem is
-- the decision that stands.
create table if not exists capa_decisions (
  id          bigint generated always as identity primary key,
  problem     text not null,
  decision    text not null check (decision in ('opened', 'declined')),
  reason      text,                          -- required when declined
  manager     text not null,                 -- people.id
  decided_at  timestamptz not null default now()
);
create index if not exists capa_decisions_problem_idx on capa_decisions (problem, decided_at);

-- A stored copy of what related_deviations (db/retrieval.sql) returns for
-- every deviation: its ten closest, earlier or later. One call takes about a
-- third of a second, so the queue and the CAPA tab read this copy instead of
-- making 150 calls. The page for one deviation still calls the function
-- itself. Refresh after the site data or the function changes:
--   select refresh_related_links();
create table if not exists related_links (
  deviation_id  text not null,
  related_id    text not null,
  records_rank  int,
  keyword_rank  int,
  meaning_rank  int,
  reasons       text[] not null,
  primary key (deviation_id, related_id)
);

create or replace function refresh_related_links() returns int
language plpgsql as $$
declare n int;
begin
  delete from related_links where true;
  insert into related_links
    select d.id, r.id, r.records_rank, r.keyword_rank, r.meaning_rank, r.reasons
      from deviations d cross join lateral related_deviations(d.id, 10, false) r;
  get diagnostics n = row_count;
  return n;
end $$;

-- Row level security is on with no policy, so the public key can neither
-- read nor write these tables. The app writes from the server only.
alter table challenges enable row level security;
alter table action_log enable row level security;
alter table capa_decisions enable row level security;
alter table related_links enable row level security;
