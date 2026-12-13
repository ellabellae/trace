import "server-only";
import { db } from "./db";
import type { Role } from "./rules";

export type LoggedAction = {
  id: number;
  at: Date;
  seat: Role; // the person's role in Trace
  person_id: string;
  action: string;
  deviation_id: string | null;
  target: string | null;
  detail: Record<string, string>;
};

// Every action in Trace is appended here and never edited.
export async function logAction(entry: {
  seat: Role; // the person's role in Trace
  personId: string;
  action: string;
  deviationId: string | null;
  target: string;
  detail?: Record<string, string>;
}): Promise<void> {
  const sql = db();
  await sql`
    insert into action_log (seat, person_id, action, deviation_id, target, detail)
    values (${entry.seat}, ${entry.personId}, ${entry.action}, ${entry.deviationId}, ${entry.target},
            ${sql.json(entry.detail ?? {})})`;
}

// Everything done on an investigation, oldest first.
export async function historyFor(deviationId: string): Promise<LoggedAction[]> {
  return db()<LoggedAction[]>`
    select id, at, seat, person_id, action, deviation_id, target, detail
    from action_log where deviation_id = ${deviationId} order by at, id`;
}
