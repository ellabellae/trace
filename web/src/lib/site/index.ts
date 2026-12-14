import "server-only";
import { db } from "../db";
import type {
  BatchRecord,
  BatchUsage,
  Capa,
  Classification,
  Deviation,
  DeviationState,
  Equipment,
  LabResult,
  MaintenanceWorkOrder,
  Person,
  Stages,
  Site,
  Sop,
} from "./types";

// The one place the app reads and writes the simulated site. Each table
// stands for a source system (see db/schema_site.sql). The site is small, so
// the records that never change in the app are read whole and kept in memory
// for a few minutes; deviations are read fresh on every request because the
// app edits them.
type Reference = Omit<Site, "deviations">;
const KEEP_MS = 5 * 60 * 1000;
const cache = globalThis as unknown as { traceReference?: { at: number; data: Promise<Reference> } };

async function table<T>(name: string, order: string): Promise<T[]> {
  const sql = db();
  const rows = await sql<{ row: T }[]>`select to_jsonb(t) as row from ${sql(name)} t order by ${sql(order)}`;
  return rows.map((r) => r.row);
}

async function loadReference(): Promise<Reference> {
  const [people, equipment, workOrders, sops, batch_records, lab_results, batch_usage] = await Promise.all([
    table<Person>("people", "id"),
    table<Omit<Equipment, "logbook">>("equipment", "id"),
    table<MaintenanceWorkOrder>("work_orders", "date"),
    table<Sop>("sops", "id"),
    table<BatchRecord>("batch_records", "started_at"),
    table<LabResult>("lab_results", "id"),
    table<BatchUsage>("batch_usage", "started_at"),
  ]);
  return {
    people,
    equipment: equipment.map((e) => ({ ...e, logbook: workOrders.filter((w) => w.equipment_id === e.id) })),
    sops,
    batch_records,
    lab_results,
    batch_usage,
  };
}

export async function getSite(): Promise<Site> {
  if (!cache.traceReference || Date.now() - cache.traceReference.at > KEEP_MS) {
    const data = loadReference();
    cache.traceReference = { at: Date.now(), data };
    data.catch(() => (cache.traceReference = undefined));
  }
  const sql = db();
  const [reference, deviations] = await Promise.all([
    cache.traceReference.data,
    sql<{ row: Deviation }[]>`
      select to_jsonb(d) - 'embedding' - 'search' as row from deviations d order by raised_at`,
  ]);
  return { ...reference, deviations: deviations.map((d) => d.row) };
}

// Changes only the fields given.
export async function updateDeviation(
  id: string,
  change: { state?: DeviationState; classification?: Classification; approver?: string; closed_at?: string; owner?: string },
) {
  await db()`
    update deviations
    set state = coalesce(${change.state ?? null}, state),
        classification = coalesce(${change.classification ?? null}, classification),
        approver = coalesce(${change.approver ?? null}, approver),
        owner = coalesce(${change.owner ?? null}, owner),
        closed_at = coalesce(${change.closed_at ?? null}::date, closed_at)
    where id = ${id}`;
}

// Opens a CAPA on a deviation that has none, numbered after the site's latest
// for the year. Returns its id, or null if the deviation already has one.
export async function openCapa(id: string, capa: Omit<Capa, "id">): Promise<string | null> {
  const sql = db();
  const year = capa.opened_on.slice(0, 4);
  const rows = await sql<{ id: string }[]>`
    with next as (
      select 'CAPA-' || ${year} || '-' || lpad((coalesce(max(split_part(capa->>'id', '-', 3)::int), 0) + 1)::text, 3, '0') as id
      from deviations where capa->>'id' like ${`CAPA-${year}-%`})
    update deviations d set capa = ${sql.json(capa)}::jsonb || jsonb_build_object('id', next.id)
    from next where d.id = ${id} and d.capa is null
    returning next.id`;
  return rows[0]?.id ?? null;
}

// Writes the stages whole.
// Sets some stages and removes others, in the database, leaving the rest as
// they are. Never written whole: a Trace result or a draft saved by another
// request in the meantime must not be overwritten by a copy read earlier.
export async function mergeStages(id: string, set: Partial<Stages>, remove: (keyof Stages)[] = []) {
  const sql = db();
  await sql`update deviations set steps = (coalesce(steps, '{}'::jsonb) || ${sql.json(set)}) - ${remove as string[]}::text[] where id = ${id}`;
}

// "Today" for the 30-day clock. The site was generated to end on
// 2026-12-12. Set TRACE_TODAY (YYYY-MM-DD) to hold the clocks at a fixed date.
// Today as a calendar date, in the server's own time zone.
export function siteTodayDate(): string {
  const d = siteToday();
  const pad = (n: number) => String(n).padStart(2, "0");
  return process.env.TRACE_TODAY ?? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function siteToday(): Date {
  const fixed = process.env.TRACE_TODAY;
  return fixed ? new Date(`${fixed}T12:00:00Z`) : new Date();
}
