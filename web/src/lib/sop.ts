import "server-only";
import { db } from "./db";

export type SopSection = { sop_id: string; sop_title: string; number: string; heading: string; body: string };

// The one SOP section that governs what the deviation is about, chosen by
// the database function sop_sections_for_deviation (db/retrieval.sql) from
// the deviation's description, by keyword and by meaning.
export async function governingSection(deviationId: string): Promise<SopSection | null> {
  const rows = await db()<SopSection[]>`
    select sop_id, sop_title, number, heading, body from sop_sections_for_deviation(${deviationId}, 1)`;
  return rows[0] ?? null;
}
