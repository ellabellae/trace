// Puts the demo back to its starting point: every deviation that is open in
// the site files (data/site/deviations.json) goes back to how the file has
// it, with no stages, no CAPA opened in the app, no evaluator results and no
// action-log entries. One that nobody has started ("Open") goes back
// unassigned, so it can be assigned in the app.
//
// Deviations that are closed in the site files are never touched. Safe to run
// as often as you like.
//   npm run reset-demo        (from web/)
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const here = dirname(fileURLToPath(import.meta.url));
let root = here;
for (let i = 0; i < 6 && !existsSync(join(root, "data", "site", "deviations.json")); i++) root = join(root, "..");
for (let dir = here, i = 0; i < 6; i++, dir = join(dir, "..")) {
  if (existsSync(join(dir, ".env"))) {
    process.loadEnvFile(join(dir, ".env"));
    break;
  }
}

const open = JSON.parse(readFileSync(join(root, "data", "site", "deviations.json"), "utf8")).filter((d) => d.state !== "Closed");
const ids = open.map((d) => d.id);
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
await sql.begin(async (tx) => {
  // A deviation added to a problem group from Trace goes back to the group it had.
  const moved = await tx`select g->>'id' as id, g->>'from' as was from deviations d, jsonb_array_elements(d.steps->'grouped') g where d.id = any(${ids})`;
  for (const m of moved) await tx`update deviations set problem_group = ${m.was} where id = ${m.id}`;
  for (const d of open)
    await tx`
      update deviations
      set state = ${d.state}, owner = ${d.state === "Open" ? null : d.owner}, approver = ${d.approver}, closed_at = ${d.closed_at}::date,
          classification = ${d.classification}, sections = ${tx.json(d.sections)}, capa = ${d.capa ? tx.json(d.capa) : null},
          steps = null, capa_recommended = false, capa_reason = null
      where id = ${d.id}`;
  const findings = await tx`delete from challenges where deviation_id = any(${ids}) returning id`;
  const log = await tx`delete from action_log where deviation_id = any(${ids}) returning id`;
  console.log(`Reset ${open.length} deviations; removed ${findings.length} evaluator results and ${log.length} action-log entries; ${moved.length} put back in their own problem group.`);
});
for (const r of await sql`select id, state, owner from deviations where id = any(${ids}) order by id`)
  console.log(`  ${r.id}  ${r.state}${r.owner ? `, ${r.owner}` : ", unassigned"}`);
await sql.end();
