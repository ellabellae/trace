import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "./db";
import type { Deviation } from "./site/types";

// Puts the demo back to its starting point, the same way scripts/reset-demo.mjs
// does: every deviation that is open in the site files (data/site/deviations.json)
// goes back to how the file has it, with no stages (so no draft, no Trace
// result), no CAPA opened in the app, no evaluator results and no action-log
// entries. One that nobody has started goes back unassigned. Deviations that
// are closed in the site files are never touched.
export async function resetDemo(): Promise<number> {
  let dir = process.cwd();
  let file: string | null = null;
  for (let i = 0; i < 6 && !file; i++, dir = join(dir, "..")) {
    const candidate = join(dir, "data", "site", "deviations.json");
    if (existsSync(candidate)) file = candidate;
  }
  if (!file) throw new Error("The site files were not found, so the demo cannot be reset from here");
  const open = (JSON.parse(readFileSync(file, "utf8")) as Deviation[]).filter((d) => d.state !== "Closed");
  const ids = open.map((d) => d.id);
  await db().begin(async (tx) => {
    // A deviation added to a problem group from Trace goes back to the group it had.
    const moved = await tx<{ id: string; was: string | null }[]>`
      select g->>'id' as id, g->>'from' as was from deviations d, jsonb_array_elements(d.steps->'grouped') g where d.id = any(${ids})`;
    for (const m of moved) await tx`update deviations set problem_group = ${m.was} where id = ${m.id}`;
    for (const d of open)
      await tx`
        update deviations
        set state = ${d.state}, owner = ${d.state === "Open" ? null : d.owner}, approver = ${d.approver}, closed_at = ${d.closed_at}::date,
            classification = ${d.classification}, sections = ${tx.json(d.sections as never)}, capa = ${d.capa ? tx.json(d.capa as never) : null},
            steps = null, capa_recommended = false, capa_reason = null
        where id = ${d.id}`;
    await tx`delete from challenges where deviation_id = any(${ids})`;
    await tx`delete from action_log where deviation_id = any(${ids})`;
  });
  return open.length;
}
