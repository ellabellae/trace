// Writes results.html: how Trace was tested, as one file for a presentation.
// It is not part of the app. Reads the results tables the pipeline filled.
//   node scripts/write-results.mjs        (from web/)
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const here = dirname(fileURLToPath(import.meta.url));
for (let dir = here, i = 0; i < 6; i++, dir = join(dir, "..")) {
  if (existsSync(join(dir, ".env"))) {
    process.loadEnvFile(join(dir, ".env"));
    break;
  }
}
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
const [themes, paper, scores, context] = await Promise.all([
  sql`select * from letter_analysis order by position`,
  sql`select * from paper_comparison order by position`,
  sql`select * from retrieval_scores order by array_length(string_to_array(methods, '+'), 1), found_in_top_5`,
  sql`select * from evaluator_context_test`,
]);
await sql.end();

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const pct = (n) => `${Math.round(Number(n) * 100)}%`;
const cell = (arm, expected) => {
  const r = context.find((c) => c.arm === arm && c.expected === expected);
  return r ? `<td><b>${r.spoke} of ${r.total}</b></td>` : "<td></td>";
};
const METHOD = { records: "Records", keyword: "Keyword", meaning: "Meaning" };
const methods = (m) => m.split("+").map((x) => METHOD[x] ?? x).join(" + ");
const t = themes[0];

const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Trace: results</title>
<style>
  :root { --ink: #1c1b19; --muted: #6b6860; --line: #dedbd3; --paper: #f4f2ed; --accent: #1f5a55; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--paper); color: var(--ink); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 1060px; margin: 0 auto; padding: 40px 28px 64px; }
  h1 { font-size: 26px; margin: 0 0 4px; }
  h2 { font-size: 18px; margin: 0 0 2px; }
  section { background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 22px 24px; margin-top: 20px; break-inside: avoid; }
  .note { color: var(--muted); font-size: 13px; margin: 0 0 12px; }
  .tag { display: inline-block; border: 1px solid var(--line); border-radius: 999px; padding: 0 9px; font-size: 12px; color: var(--muted); margin-left: 8px; font-weight: 400; vertical-align: middle; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 12px; font-weight: 600; color: var(--muted); padding: 7px 14px 7px 0; border-bottom: 1px solid var(--line); }
  td { padding: 10px 14px 10px 0; border-bottom: 1px solid var(--line); vertical-align: top; }
  tr:last-child td { border-bottom: 0; }
  td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .muted { color: var(--muted); }
  blockquote { margin: 0; border-left: 2px solid var(--ink); padding-left: 10px; }
  .firm { color: var(--muted); font-size: 12px; }
  .grid td, .grid th { padding: 14px 18px; border: 1px solid var(--line); text-align: center; }
  .grid th { background: var(--paper); font-size: 13px; color: var(--ink); }
  .grid td b { font-size: 20px; }
  .best td { background: #eef5f4; }
  a { color: var(--accent); }
</style>
<main>
<h1>Trace: results</h1>
<p class="note">How Trace was tested. Written ${new Date().toISOString().slice(0, 10)} from the project's results tables.</p>

<section>
<h2>What FDA criticises in investigations <span class="tag">real FDA letters</span></h2>
<p class="note">Of about ${t.total_findings} findings on investigations, in about ${t.total_letters} of ${t.library_letters} warning letters. Counts are approximate: the themes were assigned by a model and not checked by hand.</p>
<table>
<tr><th>Theme</th><th class="num">Findings</th><th class="num">Letters</th><th>Example</th></tr>
${themes.map((r) => `<tr><td><b>${esc(r.label)}</b></td><td class="num">about ${r.findings} of ${r.total_findings}</td><td class="num">about ${r.letters} of ${r.total_letters}</td><td><blockquote>“${esc(r.example_quote)}”</blockquote><span class="firm">${esc(r.example_firm)}</span></td></tr>`).join("\n")}
</table>
</section>

<section>
<h2>Does the site's own history change what the evaluator says? <span class="tag">simulated site</span></h2>
<p class="note">Deviations the evaluator flagged with at least one FDA finding. It should flag a repeat of an earlier problem and stay silent on a first of its kind.</p>
<table class="grid">
<tr><th></th><th>Repeat of an earlier problem<br><span class="muted">should be flagged</span></th><th>First of its kind<br><span class="muted">should not be flagged</span></th></tr>
<tr><th>With site records</th>${cell("with_context", "should speak")}${cell("with_context", "should stay silent")}</tr>
<tr><th>Without site records</th>${cell("without_context", "should speak")}${cell("without_context", "should stay silent")}</tr>
</table>
</section>

<section>
<h2>Finding related past deviations <span class="tag">simulated site</span></h2>
<p class="note">Share of truly related deviations found, over ${scores[0]?.queries} deviations that belong to a recurring problem. Trace uses all three methods together.</p>
<table>
<tr><th>Methods</th><th class="num">Found in top 5</th><th class="num">Found in top 10</th></tr>
${scores.map((r) => `<tr${r.methods === "records+keyword+meaning" ? ' class="best"' : ""}><td>${esc(methods(r.methods))}</td><td class="num">${pct(r.found_in_top_5)}</td><td class="num">${pct(r.found_in_top_10)}</td></tr>`).join("\n")}
</table>
</section>

<section>
<h2>How this builds on the paper</h2>
<p class="note">Salami et al., <a href="https://arxiv.org/abs/2404.15578">arXiv:2404.15578</a></p>
<table>
<tr><th style="width:31%">Paper</th><th style="width:31%">Trace</th><th>Result</th><th>Data</th></tr>
${paper.map((r) => `<tr><td class="muted">${esc(r.paper)}</td><td>${esc(r.trace)}</td><td><b>${esc(r.result)}</b></td><td class="muted">${esc(r.data)}</td></tr>`).join("\n")}
</table>
</section>
</main>
</html>
`;
const out = join(here, "..", "results.html");
writeFileSync(out, html);
console.log("wrote", out, `(${themes.length} themes, ${context.length} test cells, ${scores.length} score rows, ${paper.length} paper rows)`);
