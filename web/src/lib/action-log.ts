import "server-only";
import { db } from "./db";
import type { Seat } from "./rules";

export type LoggedAction = {
  id: number;
  at: Date;
  seat: Seat;
  person_id: string;
  action: string;
  deviation_id: string | null;
  target: string | null;
  detail: Record<string, string>;
};

// Every action in Trace is appended here and never edited.
export async function logAction(entry: {
  seat: Seat;
  personId: string;
  action: string;
  deviationId: string;
  target: string;
  detail?: Record<string, string>;
}): Promise<void> {
  const sql = db();
  await sql`
    insert into action_log (seat, person_id, action, deviation_id, target, detail)
    values (${entry.seat}, ${entry.personId}, ${entry.action}, ${entry.deviationId}, ${entry.target},
            ${sql.json(entry.detail ?? {})})`;
}

// What has been done about each missing record on an investigation: the
// latest request or finding per record, read back from the log.
export async function gapActions(deviationId: string): Promise<Map<string, LoggedAction>> {
  const rows = await db()<LoggedAction[]>`
    select id, at, seat, person_id, action, deviation_id, target, detail
    from action_log
    where deviation_id = ${deviationId}
      and action in ('request_raised', 'gap_recorded_as_finding')
    order by at`;
  return new Map(rows.map((r) => [r.target ?? "", r]));
}

// Everything done on an investigation, oldest first.
export async function historyFor(deviationId: string): Promise<LoggedAction[]> {
  return db()<LoggedAction[]>`
    select id, at, seat, person_id, action, deviation_id, target, detail
    from action_log where deviation_id = ${deviationId} order by at, id`;
}
