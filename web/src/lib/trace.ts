import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { logAction } from "./action-log";
import { db } from "./db";
import type { Role } from "./rules";
import { TRACE_FACTORS, type TraceResult } from "./site/types";

// Trace: for a deviation that has occurred before, Claude reads the site's
// batch records and work orders and names what the affected batches share.
// The text it reads is built by the database (trace_context in
// db/retrieval.sql) and the prompt is prompts/trace.md; both are the ones the
// pipeline tested (pipeline/site/trace_test.py).

const MODEL = "claude-opus-5-5";
const SYSTEM = process.env.TRACE_TRACE_PROMPT ?? ""; // prompts/trace.md, set in next.config.ts

const Output = z.object({
  found: z.boolean(),
  common_factor: z.string(),
  evidence: z.array(z.string()),
  earlier_investigations: z.string(),
  check_next: z.string(),
  column: z.string(),
  filed_separately: z.array(z.string()),
  checked: z.array(z.object({ factor: z.enum(TRACE_FACTORS), finding: z.string(), sets_apart: z.boolean() })),
});

// One column of the batch table Claude was given, for every batch, oldest
// first (trace_series in db/retrieval.sql). The picture is drawn from these
// records, not from what the model wrote.
export type SeriesPoint = { batch_id: string; started_at: string; value: string | null; out_of_limit: boolean; low: number | null; high: number | null; affected: boolean };
export async function traceSeries(deviationId: string, column: string): Promise<SeriesPoint[]> {
  return db()<SeriesPoint[]>`
    select batch_id, started_at::text, value, out_of_limit, low, high, affected from trace_series(${deviationId}, ${column})`;
}

// What a Trace run reads, counted from the same records the model is given:
// the earlier deviations of the group, every batch made up to the day the
// deviation was raised (and how many of them had this problem), and the
// calibration and corrective work orders up to that day.
export type TraceCounts = { earlier: number; batches: number; work_orders: number; affected: number };
export async function traceEarlier(deviationId: string): Promise<number> {
  const [row] = await db()<{ n: number }[]>`select coalesce(cardinality(earlier_ids), 0)::int as n from cause_pattern(${deviationId})`;
  return row?.n ?? 0;
}
export async function traceRecords(deviationId: string): Promise<{ batches: number; work_orders: number; affected: number }> {
  const sql = db();
  const [[batches], [orders]] = await Promise.all([
    sql<{ n: number; affected: number }[]>`select count(*)::int as n, (count(*) filter (where affected))::int as affected from trace_series(${deviationId}, 'product')`,
    sql<{ n: number }[]>`
      select count(*)::int as n from work_orders w, deviations d
      where d.id = ${deviationId} and w.date <= d.raised_at::date and w.type <> 'Preventive'`,
  ]);
  return { batches: batches.n, work_orders: orders.n, affected: batches.affected };
}

// True when there is something to trace: the deviation has at least two
// earlier deviations of the same kind.
export async function canTrace(deviationId: string): Promise<boolean> {
  const [row] = await db()<{ ok: boolean }[]>`select trace_context(${deviationId}) is not null as ok`;
  return row?.ok ?? false;
}

async function ask(deviationId: string): Promise<{ ok: true; result: TraceResult } | { ok: false; error: string }> {
  const [row] = await db()<{ context: string | null }[]>`select trace_context(${deviationId}) as context`;
  if (!row?.context) return { ok: false, error: "This deviation has not occurred often enough to trace." };
  let message;
  try {
    message = await new Anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 6000,
      system: SYSTEM,
      messages: [{ role: "user", content: row.context }],
      output_config: { format: betaZodOutputFormat(Output) },
      // If a safety classifier declines, retry on the model Anthropic
      // recommends instead of failing the run.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, error: "The Claude API key was rejected." };
    if (error instanceof Anthropic.RateLimitError) return { ok: false, error: "Claude is rate limited just now. Try again in a minute." };
    if (error instanceof Anthropic.APIConnectionError) return { ok: false, error: "Could not reach Claude. Check the connection and try again." };
    if (error instanceof Anthropic.APIError) {
      console.error(`Trace: Claude returned ${error.status}: ${error.message}`);
      if (/credit balance/i.test(error.message)) return { ok: false, error: "The Claude API account is out of credit." };
      return { ok: false, error: `Claude returned an error (${error.status}).` };
    }
    throw error;
  }
  if (message.stop_reason === "refusal") return { ok: false, error: "Claude declined to read these records." };
  if (!message.parsed_output) return { ok: false, error: "Claude's answer could not be read. Try again." };
  const out = message.parsed_output;
  return { ok: true, result: { ...out, evidence: out.evidence.slice(0, 3) } };
}

// Two presses at once share one run, and a deviation is traced once: the
// saved result is kept until the demo reset.
const running = globalThis as unknown as { traceRuns?: Map<string, Promise<string | null>> };

// Resolves to an error message, or null when the result is saved.
export function ensureTrace(deviationId: string, by: { id: string; role: Role }): Promise<string | null> {
  const inFlight = (running.traceRuns ??= new Map());
  const existing = inFlight.get(deviationId);
  if (existing) return existing;
  const run = (async () => {
    const sql = db();
    const [saved] = await sql<{ done: boolean }[]>`select steps ? 'trace' as done from deviations where id = ${deviationId}`;
    if (saved?.done) return null;
    const answer = await ask(deviationId);
    if (!answer.ok) return answer.error;
    // Merged into the stages, not written whole: the operator's draft may
    // have been saved while Claude was reading.
    const [earlier, records] = await Promise.all([traceEarlier(deviationId), traceRecords(deviationId)]);
    const trace = { ...answer.result, counts: { earlier, ...records }, by: by.id, at: new Date().toISOString() };
    await sql`update deviations set steps = coalesce(steps, '{}'::jsonb) || ${sql.json({ trace })} where id = ${deviationId}`;
    await logAction({ seat: by.role, personId: by.id, action: "trace_run", deviationId, target: deviationId, detail: { found: String(answer.result.found) } });
    return null;
  })().finally(() => inFlight.delete(deviationId));
  inFlight.set(deviationId, run);
  return run;
}
