import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { historyFor, logAction } from "./action-log";
import { replaceOpen } from "./challenge-store";
import { gatherEvidence, SOURCES } from "./gather";
import { precedentsForText, type Precedent } from "./precedents";
import type { Review } from "./review";
import type { Deviation, Site } from "./site/types";

// The evaluator works for the QA reviewer, in two steps. First the database
// ranks the FDA findings closest to the investigation. Then Claude compares
// the investigation with only those, knowing what the reviewer's other two
// checks found. A challenge that does not name one of them is dropped.

const MODEL = "claude-opus-5-5"; // the same model that extracted the findings
const PRECEDENTS = 8;
export const MOST_CHALLENGES = 3;

const Output = z.object({
  challenges: z.array(
    z.object({
      finding_id: z.string().describe("The id of the one precedent this challenge rests on, copied exactly"),
      gap: z.string().describe("The specific gap in this investigation, in one or two plain sentences"),
      would_answer: z.string().describe("The evidence or reasoning that would close the gap, in one sentence"),
      seriousness: z.enum(["high", "medium", "low"]),
    }),
  ),
});

const SYSTEM = `You help a QA reviewer at a pharmaceutical manufacturing site decide whether a deviation investigation is adequate before approving it. Your job is to find where the investigation has the same weakness that FDA has criticised in another firm's investigation, so the reviewer can return it with that gap named.

You are given the deviation, the operator's assessment of other batches, the operator's cause and correction, the records Trace found in the site's systems, the results of the reviewer's two other checks (which other batches share a lot or equipment, and whether this has occurred before), and a small set of precedents. Each precedent is a finding from a real FDA warning letter to a different firm.

How to work:
- Compare the investigation with each precedent in turn. Raise a challenge only where FDA's criticism of that firm would also apply to something specific this investigation did or left out. If the investigation already deals with the point, raise nothing for it. Most precedents will not apply.
- Use the two checks. A released batch that shares a lot and was not flagged, or an earlier deviation closed on a cause that did not stop the problem, is what makes a criticism apply here.
- A precedent is never evidence about this site. It can only prompt a question. Do not say or imply that this site did what the other firm did.
- Every challenge must rest on exactly one precedent and quote nothing from it; the app shows the precedent's own words beside your challenge.
- Be concrete. Name the batch, record, lot, earlier deviation or missing record from the material you were given that makes the gap real here. Do not invent facts, records or numbers.
- Say what would answer the challenge: a record to attach, a test to run, or reasoning to write down. Write it so it can be handed to the operator as it stands, and so they could fairly disagree with it.
- Use the site's words: deviation, investigation, batch, batch record, maintenance work order, correction, CAPA, effectiveness check.
- Rate seriousness by what it would mean for product already released or for the cause being wrong: high, medium or low.
- Raise at most three challenges in all, one per precedent, and none if the investigation holds up. An empty list is a good answer when it is true.`;

// Claude sees the precedents as P1 to P8. A long finding id copied by hand
// can come back with a digit wrong, and the challenge would then be dropped.
const shortId = (index: number) => `P${index + 1}`;

function contextFor(site: Site, deviation: Deviation, review: Review, precedents: Precedent[]): string {
  const evidence = gatherEvidence(site, deviation);
  const records = evidence.records
    .map((r) => `- ${SOURCES[r.source].name} ${r.recordNumber}: ${r.title}. ${r.lines.map((l) => `${l.label}: ${l.value}`).join(" | ")}`)
    .join("\n");
  const gaps = evidence.gaps.map((g) => `- ${SOURCES[g.source].name} ${g.recordNumber}: ${g.what}`).join("\n") || "None found.";
  const batches =
    review.batches.map((b) => `- ${b.id} (${b.status}): ${b.reasons.join("; ")}. ${b.flagged ? "Flagged by the operator." : "Not flagged by the operator."}`).join("\n") ||
    "No other batch shares a lot or ran next to this one on the equipment.";
  const before =
    review.before
      .map((b) => `- ${b.id}, raised ${b.raised}: ${b.title}. Cause recorded: ${b.causeType ?? "no type"}. ${b.cause ?? ""} Correction: ${b.correction ?? "none recorded"}. ${b.capa ?? "No CAPA."} ${b.cameBack ? `It came back: ${b.cameBack.id} followed ${b.cameBack.days} days later.` : ""}`)
      .join("\n") || "No related past deviation was found.";
  const library = precedents
    .map(
      (p, i) =>
        `<precedent id="${shortId(i)}">\nFirm: ${p.firm}\nWhat failed: ${p.whatFailed}\nFDA's criticism: ${p.fdaCriticism ?? "Not stated."}\nFDA's words: ${p.quote}\n</precedent>`,
    )
    .join("\n");

  return `<deviation id="${deviation.id}" raised="${deviation.raised_at.slice(0, 10)}" classification="${deviation.classification ?? "not classified"}">
${deviation.description}
${review.immediateAction ? `Immediate action in the record: ${review.immediateAction}` : ""}
</deviation>

<investigation>
Other batches: ${review.assessmentSummary}
Cause and correction, as the operator wrote them: ${review.investigation ?? "Not written."}
</investigation>

<records_found_by_trace>
${records}
</records_found_by_trace>

<missing_or_incomplete_records>
${gaps}
</missing_or_incomplete_records>

<check_1_other_batches>
${batches}
</check_1_other_batches>

<check_2_occurred_before>
${before}
</check_2_occurred_before>

<precedents>
${library}
</precedents>

Compare the investigation with these precedents and return the challenges.`;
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

  // A challenge with no retrieved precedent behind it is dropped. The three
  // most serious are kept, one per precedent.
  const byShortId = new Map(precedents.map((p, i) => [shortId(i), p.id]));
  const raised = message.parsed_output.challenges;
  const grounded = raised.flatMap((c) => {
    const id = byShortId.get(c.finding_id.trim());
    if (!id) console.warn(`Evaluator: dropped a challenge on ${deviation.id} citing "${c.finding_id}", which is not a precedent it was given`);
    return id ? [{ ...c, finding_id: id }] : [];
  });
  const order = { high: 0, medium: 1, low: 2 };
  const seen = new Set<string>();
  const challenges = grounded
    .sort((a, b) => order[a.seriousness] - order[b.seriousness])
    .filter((c) => !seen.has(c.finding_id) && seen.add(c.finding_id))
    .slice(0, MOST_CHALLENGES)
    .map((c) => ({ finding_id: c.finding_id, text: `${c.gap.trim()}\n\nWhat would answer it: ${c.would_answer.trim()}` }));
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
