import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { gatherEvidence, SOURCES } from "./gather";
import { embedText, findPrecedents, type Precedent } from "./precedents";
import { affectedBatches } from "./scope";
import { similarPastDeviations } from "./similar";
import { SECTION_KEYS, type Deviation, type SectionKey, type Site } from "./site/types";

// Challenge, in two steps. First retrieve the FDA findings closest to the
// draft. Then have Claude compare the draft against only those. A challenge
// that does not name one of the retrieved precedents is dropped.

const MODEL = "claude-opus-5-5"; // the same model that extracted the findings
const PRECEDENTS = 6;
export const MOST_SERIOUS = 3; // shown open; the rest are collapsed

const SECTION_TITLE: Record<SectionKey, string> = {
  event_and_containment: "Event and containment",
  impact_and_classification: "Impact and classification",
  root_cause_and_correction: "Root cause and correction",
  occurred_before: "Has it occurred before",
  capa_decision: "CAPA decision",
};
const WRITTEN_BY_INVESTIGATOR: SectionKey[] = ["root_cause_and_correction", "capa_decision"];

const Output = z.object({
  challenges: z.array(
    z.object({
      finding_id: z.string().describe("The id of the one precedent this challenge rests on, copied exactly"),
      section: z.enum(SECTION_KEYS).describe("The section of the investigation the gap is in"),
      gap: z.string().describe("The specific gap in this draft, in one or two plain sentences addressed to the investigator"),
      would_answer: z.string().describe("The evidence or reasoning that would close the gap, in one sentence"),
      seriousness: z.enum(["high", "medium", "low"]),
    }),
  ),
});

const SYSTEM = `You review a draft deviation investigation at a pharmaceutical manufacturing site before it goes to the quality unit for approval. The investigator is an operations engineer. Your job is to find where the draft has the same weakness that FDA has criticised in another firm's investigation, so the engineer can close the gap now.

You are given the deviation, the draft, the records Trace gathered from the site's systems, and a small set of precedents. Each precedent is a finding from a real FDA warning letter to a different firm.

How to work:
- Compare the draft against each precedent in turn. Raise a challenge only where FDA's criticism of that firm would also apply to something specific in this draft or in the gathered records. If the draft already deals with the point, raise nothing for it.
- A precedent is never evidence about this site. It can only prompt a question. Do not say or imply that this site did what the other firm did.
- Every challenge must rest on exactly one precedent and quote nothing from it; the app shows the precedent's own words beside your challenge.
- Be concrete. Name the batch, record, lot, earlier deviation or missing record from the material you were given that makes the gap real here. Do not invent facts, records or numbers.
- Say what would answer the challenge: a record to attach, a test to run, or reasoning to write down. The investigator may also disagree, so write a challenge they could fairly disagree with, not an accusation.
- The investigator writes two sections: root cause and correction, and the CAPA decision. Trace fills the other three from the records you are shown, so never fault the investigator for one of those being unwritten. Fault the draft for what its two sections conclude or leave out, given those records.
- In your wording, name a section by its title, never by its key.
- Use the site's words: deviation, investigation, batch, batch record, maintenance work order, correction, CAPA, effectiveness check.
- Rate seriousness by what it would mean for product already released or for the cause being wrong: high, medium or low.
- Raise at most one challenge per precedent, and none at all if the draft holds up. An empty list is a good answer when it is true.`;

function contextFor(site: Site, deviation: Deviation, similar: Awaited<ReturnType<typeof similarPastDeviations>>, precedents: Precedent[]): string {
  const evidence = gatherEvidence(site, deviation);
  const affected = affectedBatches(site, deviation);
  const sections = SECTION_KEYS.map((k) => {
    const filledByTrace = !WRITTEN_BY_INVESTIGATOR.includes(k);
    const text = deviation.sections[k] ?? (filledByTrace ? "Filled by Trace from the records below." : "Not written.");
    return `<section key="${k}" title="${SECTION_TITLE[k]}" written_by="${filledByTrace ? "Trace" : "the investigator"}">${text}</section>`;
  }).join("\n");
  const records = evidence.records
    .map((r) => `- ${SOURCES[r.source].name} ${r.recordNumber}: ${r.title}. ${r.lines.map((l) => `${l.label}: ${l.value}`).join(" | ")}`)
    .join("\n");
  const gaps = evidence.gaps.map((g) => `- ${SOURCES[g.source].name} ${g.recordNumber}: ${g.what}`).join("\n") || "None found.";
  const batches = affected.map((a) => `- ${a.batch.id} (${a.batch.status}): ${a.reasons.join("; ")}`).join("\n") || "None found.";
  const past =
    similar
      .map((s) => {
        const d = s.deviation;
        const capa = d.capa ? `CAPA ${d.capa.id}: ${d.capa.action} (effectiveness check: ${d.capa.effectiveness_check?.result ?? "not recorded"})` : "No CAPA";
        return `- ${d.id}, raised ${d.raised_at.slice(0, 10)}, ${d.state}: ${d.description} Root cause recorded: ${d.stated_root_cause_category ?? "none"}. ${d.sections.root_cause_and_correction ?? ""} ${capa}. Linked because: ${s.reasons.join("; ")}.`;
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

<draft_investigation>
${sections}
</draft_investigation>

<records_gathered_by_trace>
${records}
</records_gathered_by_trace>

<missing_or_incomplete_records>
${gaps}
</missing_or_incomplete_records>

<other_batches_that_may_be_affected>
${batches}
</other_batches_that_may_be_affected>

<similar_past_deviations_at_this_site>
${past}
</similar_past_deviations_at_this_site>

<precedents>
${library}
</precedents>

Compare the draft against these precedents and return the challenges.`;
}

export type RaisedChallenge = { section: SectionKey; finding_id: string; text: string; status: "open" | "collapsed" };

export type ChallengeRun =
  | { ok: true; challenges: RaisedChallenge[]; precedents: number; dropped: number }
  | { ok: false; error: string };

export async function runChallenge(site: Site, deviation: Deviation): Promise<ChallengeRun> {
  const draft = [deviation.description, deviation.sections.root_cause_and_correction, deviation.sections.capa_decision]
    .filter(Boolean)
    .join(" ");
  // Step 1: retrieve. Search on the draft itself, so what the investigator
  // concluded shapes which criticisms come back.
  const [vector, similar] = await Promise.all([embedText(draft), similarPastDeviations(site, deviation)]);
  const precedents = await findPrecedents({ text: draft, vector: vector ?? undefined, deviationId: deviation.id }, PRECEDENTS);
  if (precedents.length === 0) return { ok: true, challenges: [], precedents: 0, dropped: 0 };

  // Step 2: compare, against only those precedents.
  let message;
  try {
    message = await new Anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: "user", content: contextFor(site, deviation, similar, precedents) }],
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
  if (message.stop_reason === "refusal") return { ok: false, error: "Claude declined to review this draft." };
  if (!message.parsed_output) return { ok: false, error: "Claude's answer could not be read. Try again." };

  // A challenge with no retrieved precedent behind it is dropped.
  const known = new Set(precedents.map((p) => p.id));
  const raised = message.parsed_output.challenges;
  const grounded = raised.filter((c) => known.has(c.finding_id));
  const order = { high: 0, medium: 1, low: 2 };
  const seen = new Set<string>();
  const challenges = grounded
    .sort((a, b) => order[a.seriousness] - order[b.seriousness])
    .filter((c) => !seen.has(c.finding_id) && seen.add(c.finding_id))
    .map((c, i) => ({
      section: c.section,
      finding_id: c.finding_id,
      text: `${c.gap.trim()}\n\nWhat would answer it: ${c.would_answer.trim()}`,
      status: i < MOST_SERIOUS ? ("open" as const) : ("collapsed" as const),
    }));
  return { ok: true, challenges, precedents: precedents.length, dropped: raised.length - grounded.length };
}
