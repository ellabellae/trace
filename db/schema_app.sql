-- App side of the data contract in docs/plan.md: what the investigator and
-- the QA approver do in Trace. Safe to re-run: it never drops, so the log
-- is kept.
--
-- Neither table has a foreign key. The FDA loader drops and recreates
-- findings, and a key pointing at it would make that drop fail; deviations
-- belongs to the site loader, which may do the same.

create table if not exists challenges (
  id           bigint generated always as identity primary key,
  deviation_id text not null,
  section      text not null,               -- which of the five investigation sections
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
  seat         text not null check (seat in ('investigator', 'qa')),
  person_id    text not null,
  action       text not null,               -- e.g. request_raised, gap_recorded_as_finding, section_saved
  deviation_id text,
  target       text,                        -- the record acted on, e.g. LabWare:B-PH-105:Particle identification
  detail       jsonb not null default '{}'
);

create index if not exists action_log_deviation_idx on action_log (deviation_id, at);

-- Row level security is on with no policy, so the public key can neither
-- read nor write these tables. The app writes from the server only.
alter table challenges enable row level security;
alter table action_log enable row level security;
