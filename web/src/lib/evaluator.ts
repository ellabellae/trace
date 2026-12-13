import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { gatherEvidence, SOURCES } from "./gather";
import { precedentsForText, type Precedent } from "./precedents";
import { affectedBatches } from "./scope";
import type { Deviation, Site, Steps } from "./site/types";
import { STEP_TITLE } from "./steps";

// The Evaluator, in two steps. First the database ranks the FDA findings
// closest to the investigation. Then Claude compares the investigation with
// only those. A challenge that does not name one of them is dropped.

const MODEL = "claude-opus-5-5"; // the same model that extracted the findings
const PRECEDENTS = 8;
export const MOST_CHALLENGES = 3;

const WRITTEN_STEPS = ["contain", "cause", "other_batches", "correction"] as const;

const Output = z.object({
  challenges: z.array(
    z.object({
      finding_id: z.string().describe("The id of the one precedent this challenge rests on, copied exactly"),
      step: z.enum(WRITTEN_STEPS).describe("The step of the investigation the gap is in"),
      gap: z.string().describe("The specific gap in this investigation, in one or two plain sentences addressed to the investigator"),
      would_answer: z.string().describe("The evidence or reasoning that would close the gap, in one sentence"),
      seriousness: z.enum(["high", "medium", "low"]),
    }),
  ),
});

const SYSTEM = `You evaluate a deviation investigation at a pharmaceutical manufacturing site before it goes to the quality unit for approval. The investigator is an operations engineer. Your job is to find where the investigation has the same weakness that FDA has criticised in another firm's investigation, so the engineer can close the gap now.

You are given the deviation, the investigation's steps as written so far, the records Trace found in the site's systems, and a small set of precedents. Each precedent is a finding from a real FDA warning letter to a different firm.

How to work:
- Compare the investigation with each precedent in turn. Raise a challenge only where FDA's criticism of that firm would also apply to something specific this investigation did or left out. If the investigation already deals with the point, raise nothing for it. Most precedents will not apply.
- A precedent is never evidence about this site. It can only prompt a question. Do not say or imply that this site did what the other firm did.
- Every challenge must rest on exactly one precedent and quote nothing from it; the app shows the precedent's own words beside your challenge.
- Be concrete. Name the batch, record, lot, earlier deviation or missing record from the material you were given that makes the gap real here. Do not invent facts, records or numbers.
- Say what would answer the challenge: a record to attach, a test to run, or reasoning to write down. The investigator may also disagree, so write a challenge they could fairly disagree with, not an accusation.
- The Evaluator runs when "Find the cause" is completed, so later steps may not be written yet. Never fault a step only for being unwritten. Fault what the written steps conclude or leave out, given the records.
- Name a step by its title.
- Use the site's words: deviation, investigation, batch, batch record, maintenance work order, correction, CAPA, effectiveness check.
- Rate seriousness by what it would mean for product already released or for the cause being wrong: high, medium or low.
- Raise at most three challenges in all, one per precedent, and none if the investigation holds up. An empty list is a good answer when it is true.`;

function contextFor(site: Site, deviation: Deviation, steps: Steps, past: Deviation[], precedents: Precedent[]): string {
  const evidence = gatherEvidence(site, deviation);
  const affected = affectedBatches(site, deviation);
  const written = WRITTEN_STEPS.map(
    (k) =>
      `<step key="${k}" title="${STEP_TITLE[k]}" status="${steps[k].status}">${steps[k].note ?? "Not written yet."}${k === "cause" && steps.cause.cause_type ? ` Cause type recorded: ${steps.cause.cause_type}.` : ""}</step>`,
  ).join("\n");
  const records = evidence.records
    .map((r) => `- ${SOURCES[r.source].name} ${r.recordNumber}: ${r.title}. ${r.lines.map((l) => `${l.label}: ${l.value}`).join(" | ")}`)
    .join("\n");
  const gaps = evidence.gaps.map((g) => `- ${SOURCES[g.source].name} ${g.recordNumber}: ${g.what}`).join("\n") || "None found.";
  const batches = affected.map((a) => `- ${a.batch.id} (${a.batch.status}): ${a.reasons.join("; ")}`).join("\n") || "None found.";
  const earlier =
    past
      .map((d) => {
        const capa = d.capa ? `CAPA ${d.capa.id}: ${d.capa.action} (effectiveness check: ${d.capa.effectiveness_check?.result ?? "not recorded"})` : "No CAPA";
        return `- ${d.id}, raised ${d.raised_at.slice(0, 10)}, ${d.state}: ${d.description} Cause type recorded: ${d.stated_root_cause_category ?? "none"}. ${d.sections?.root_cause_and_correction ?? ""} ${capa}.`;
      })
      .join("\n") || "None found.";
  const library = precedents
    .map(
      (p) =>
        `<precedent id="${p.id}">\nFirm: ${p.firm}\nWhat failed: ${p.whatFailed}\nFDA's criticism: ${p.fdaCriticism ?? "Not stated."}\nFDA's words: ${p.quote}\n</precedent>`,
    )
    .join("\n");

  return `<deviation id="${deviation.id}" raised="${deviation.raised_at.slice(0, 10)}" classification="${deviation.classification ?? "not classified"}">
${deviation.description}
</deviation>

<investigation_steps>
${written}
</investigation_steps>

<records_found_by_trace>
${records}
</records_found_by_trace>

<missing_or_incomplete_records>
${gaps}
</missing_or_incomplete_records>

<other_batches_that_share_a_lot_or_equipment>
${batches}
</other_batches_that_share_a_lot_or_equipment>

<related_past_deviations_at_this_site>
${earlier}
</related_past_deviations_at_this_site>

<precedents>
${library}
</precedents>

Compare the investigation with these precedents and return the challenges.`;
}

export type RaisedChallenge = { section: string; finding_id: string; text: string };

export type Evaluation =
  | { ok: true; challenges: RaisedChallenge[]; precedents: number; dropped: number }
  | { ok: false; error: string };

export async function evaluate(site: Site, deviation: Deviation, steps: Steps, past: Deviation[]): Promise<Evaluation> {
  // Search on the description plus the recorded cause and correction, so what
  // the investigator concluded shapes which criticisms come back.
  const text = [deviation.description, steps.cause.note, steps.correction.note].filter(Boolean).join(" ");
  const precedents = await precedentsForText(text, PRECEDENTS);
  if (!precedents) return { ok: false, error: "Could not search the FDA findings just now. Try again." };
  if (precedents.length === 0) return { ok: true, challenges: [], precedents: 0, dropped: 0 };

  // Compare, against only those precedents.
  let message;
  try {
    message = await new Anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: "user", content: contextFor(site, deviation, steps, past, precedents) }],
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
    if (error instanceof Anthropic.APIError) return { ok: false, error: `Claude returned an error (${error.status}).` };
    throw error;
  }
  if (message.stop_reason === "refusal") return { ok: false, error: "Claude declined to evaluate this investigation." };
  if (!message.parsed_output) return { ok: false, error: "Claude's answer could not be read. Try again." };

  // A challenge with no retrieved precedent behind it is dropped. The three
  // most serious are kept, one per precedent.
  const known = new Set(precedents.map((p) => p.id));
  const raised = message.parsed_output.challenges;
  const grounded = raised.filter((c) => known.has(c.finding_id));
  const order = { high: 0, medium: 1, low: 2 };
  const seen = new Set<string>();
  const challenges = grounded
    .sort((a, b) => order[a.seriousness] - order[b.seriousness])
    .filter((c) => !seen.has(c.finding_id) && seen.add(c.finding_id))
    .slice(0, MOST_CHALLENGES)
    .map((c) => ({
      section: c.step,
      finding_id: c.finding_id,
      text: `${c.gap.trim()}\n\nWhat would answer it: ${c.would_answer.trim()}`,
    }));
  return { ok: true, challenges, precedents: precedents.length, dropped: raised.length - grounded.length };
}
