import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { historyFor, logAction } from "./action-log";
import { replaceOpen } from "./challenge-store";
import { RELEVANCE } from "./challenge-text";
import { gatherEvidence, SOURCES } from "./gather";
import { precedentsForText, type Precedent } from "./precedents";
import type { Review } from "./review";
import type { Deviation, Site } from "./site/types";

// The evaluator works for the QA reviewer, in two steps. First the database
// ranks the FDA findings closest to the investigation. Then Claude says which
// of those bear on this deviation, given what the reviewer's other two checks
// found in the site's records. A finding it was not given is dropped.
//
// The prompt and the layout of what Claude is given are the ones the pipeline
// tested (prompts/evaluator.md; gather() in pipeline/site/evaluator_test.py).

const MODEL = "claude-opus-5-5"; // the same model that extracted the findings
const PRECEDENTS = 8;
export const MOST_CHALLENGES = 3;

const SYSTEM = process.env.TRACE_EVALUATOR_PROMPT ?? ""; // prompts/evaluator.md, set in next.config.ts

const Output = z.object({
  findings: z.array(
    z.object({
      finding_id: z.string().describe("The id of the FDA finding, copied exactly"),
      site_fact: z.string().describe("The specific records at this site that make it relevant, in one sentence"),
      relevance: z.string().describe("What the QA reviewer should look at before approving, in one sentence"),
    }),
  ),
});

// Claude sees the findings as P1 to P8. A long finding id copied by hand
// can come back with a digit wrong, and the finding would then be dropped.
const shortId = (index: number) => `P${index + 1}`;
const oneLine = (s: string) => s.trim().replace(/\s*\n\s*/g, " ");

// The site context: the records Trace gathered, what is missing from them,
// and the reviewer's two checks (other batches, occurred before).
function contextFor(site: Site, deviation: Deviation, review: Review, precedents: Precedent[]): string {
  const evidence = gatherEvidence(site, deviation);
  const records = evidence.records
    .map((r) => `- ${SOURCES[r.source].name} ${r.recordNumber}: ${r.title}. ${r.lines.map((l) => `${l.label}: ${l.value}`).join(" | ")}`)
    .join("\n") || "None found.";
  const gaps = evidence.gaps.map((g) => `- ${SOURCES[g.source].name} ${g.recordNumber}: ${g.what}`).join("\n") || "None found.";
  const past =
    review.before
      .map((b) => `- ${b.id}, raised ${b.raised}: ${b.title}. Cause recorded: ${b.causeType ?? "none"}. ${[b.cause, b.correction].filter(Boolean).join(" ")} ${b.capa ? `CAPA: ${b.capa}` : "No CAPA."}${b.cameBack ? ` Followed ${b.cameBack.days} days later by ${b.cameBack.id}.` : ""}`)
      .join("\n") || "None found.";
  // As in the tested layout: batches that used one of this batch's material
  // lots at the step the deviation was raised at, not at any step.
  const lotsAtStep = new Set(
    site.batch_usage.filter((u) => u.batch_id === deviation.batch_id && u.step === deviation.step && u.material_lot).map((u) => u.material_lot),
  );
  const atStep = new Set(site.batch_usage.filter((u) => u.step === deviation.step && lotsAtStep.has(u.material_lot)).map((u) => u.batch_id));
  const batches =
    review.batches
      .filter((b) => atStep.has(b.id))
      .map((b) => `${b.id} (${b.status}${b.flagged ? ", flagged by the operator" : b.listed ? ", not flagged by the operator" : ""})`)
      .join(", ") || "None found.";
  const capa = deviation.capa ? `${deviation.capa.id} opened: ${deviation.capa.action}` : review.capaRecommended ? "The operator recommends a CAPA." : "No CAPA recommended.";
  const library = precedents
    .map((p, i) => `<finding id="${shortId(i)}">\nWhat failed: ${p.whatFailed}\nFDA's criticism: ${p.fdaCriticism ?? "Not stated."}\nFDA's words: ${p.quote}\n</finding>`)
    .join("\n");

  return `<deviation id="${deviation.id}" raised="${deviation.raised_at.slice(0, 10)}" classification="${deviation.classification ?? "not classified"}" batch="${deviation.batch_id ?? "none"}">
${deviation.description}
</deviation>

<investigation>
Impact: ${review.assessmentSummary}
Root cause and correction: ${review.investigation ?? "Not written."}
CAPA decision: ${capa}
</investigation>

<site_context>
<related_past_deviations>
${past}
</related_past_deviations>
<other_batches_sharing_a_material_lot_at_this_step>
${batches}
</other_batches_sharing_a_material_lot_at_this_step>
<records_found>
${records}
</records_found>
<missing_or_incomplete_records>
${gaps}
</missing_or_incomplete_records>
</site_context>

<fda_findings>
${library}
</fda_findings>`;
}

export type RaisedChallenge = { finding_id: string; text: string };

export type Evaluation =
  | { ok: true; challenges: RaisedChallenge[]; precedents: number; dropped: number }
  | { ok: false; error: string };

export async function evaluate(site: Site, deviation: Deviation, review: Review): Promise<Evaluation> {
  // Search on the description plus the operator's cause and correction, so
  // what they concluded shapes which criticisms come back.
  const text = [deviation.description, review.investigation].filter(Boolean).join(" ");
  const precedents = await precedentsForText(text, PRECEDENTS);
  if (!precedents) return { ok: false, error: "The FDA findings could not be searched." };
  if (precedents.length === 0) return { ok: true, challenges: [], precedents: 0, dropped: 0 };

  // Compare, against only those precedents.
  let message;
  try {
    message = await new Anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: "user", content: contextFor(site, deviation, review, precedents) }],
      output_config: { effort: "medium", format: betaZodOutputFormat(Output) },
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
      console.error(`Evaluator: Claude returned ${error.status}: ${error.message}`);
      if (/credit balance/i.test(error.message)) return { ok: false, error: "The Claude API account is out of credit." };
      return { ok: false, error: `Claude returned an error (${error.status}).` };
    }
    throw error;
  }
  if (message.stop_reason === "refusal") return { ok: false, error: "Claude declined to evaluate this investigation." };
  if (!message.parsed_output) return { ok: false, error: "Claude's answer could not be read. Try again." };

  // A finding Claude was not given is dropped. At most three are kept, one
  // per finding, in the order Claude gave them (strongest first).
  const byShortId = new Map(precedents.map((p, i) => [shortId(i), p.id]));
  const raised = message.parsed_output.findings;
  const grounded = raised.flatMap((c) => {
    const id = byShortId.get(c.finding_id.trim());
    if (!id) console.warn(`Evaluator: dropped a finding on ${deviation.id} citing "${c.finding_id}", which is not one it was given`);
    return id ? [{ ...c, finding_id: id }] : [];
  });
  const seen = new Set<string>();
  const challenges = grounded
    .filter((c) => !seen.has(c.finding_id) && seen.add(c.finding_id))
    .slice(0, MOST_CHALLENGES)
    .map((c) => ({ finding_id: c.finding_id, text: `${oneLine(c.site_fact)}${RELEVANCE}${oneLine(c.relevance)}` }));
  return { ok: true, challenges, precedents: precedents.length, dropped: raised.length - grounded.length };
}

// The evaluator runs once for each time an investigation is submitted: when
// the operator submits, after the response has gone, and failing that when
// the QA reviewer opens it. Both callers share one run.
const running = globalThis as unknown as { traceEvaluations?: Map<string, Promise<string | null>> };

export async function hasEvaluation(deviationId: string): Promise<boolean> {
  const history = await historyFor(deviationId);
  const submitted = history.findLast((h) => h.action === "investigated" || h.action === "sent_for_qa_approval");
  const run = history.findLast((h) => h.action === "evaluator_run");
  return Boolean(run && (!submitted || run.id > submitted.id));
}

// Resolves to an error message, or null when the challenges are stored.
export function ensureEvaluation(site: Site, deviation: Deviation, review: Review): Promise<string | null> {
  const inFlight = (running.traceEvaluations ??= new Map());
  const existing = inFlight.get(deviation.id);
  if (existing) return existing;
  const run = (async () => {
    if (await hasEvaluation(deviation.id)) return null;
    const result = await evaluate(site, deviation, review);
    if (!result.ok) return result.error;
    await replaceOpen(deviation.id, result.challenges);
    await logAction({
      seat: "qa",
      personId: "Trace",
      action: "evaluator_run",
      deviationId: deviation.id,
      target: deviation.id,
      detail: { precedents: String(result.precedents), challenges: String(result.challenges.length), dropped: String(result.dropped) },
    });
    return null;
  })().finally(() => inFlight.delete(deviation.id));
  inFlight.set(deviation.id, run);
  return run;
}
