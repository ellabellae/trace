import "server-only";
import { db } from "./db";

export type SopSection = { sop_id: string; sop_title: string; number: string; heading: string; body: string };

// The one SOP section that governs what the deviation is about, chosen by
// the database function sop_sections_for_deviation (db/retrieval.sql) from
// the deviation's description, by keyword and by meaning.
//
// Each product has its own SOP for the whole fill process and the two share
// most of their wording, so the search often puts the other product's copy of
// a section first. Sections of another product's SOP are left out.
const PRODUCT_SOP = /^SOP-FP-/;
export async function governingSection(deviationId: string, productSop: string | null): Promise<SopSection | null> {
  const rows = await db()<SopSection[]>`
    select sop_id, sop_title, number, heading, body from sop_sections_for_deviation(${deviationId}, 6)`;
  return rows.find((r) => !productSop || !PRODUCT_SOP.test(r.sop_id) || r.sop_id === productSop) ?? null;
}
