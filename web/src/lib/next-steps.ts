import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { gatherEvidence, SOURCES } from "./gather";
import type { Related } from "./related";
import type { Deviation, NextStep, Site } from "./site/types";
import type { SopSection } from "./sop";
import { stagesFor } from "./stages";

// Recommended action: what the operator could check next, when they ask for
// it. Two limits (agreed with Ella, 13 Dec):
// - next steps only. It never proposes a cause; the cause is the operator's.
// - every step rests on one source from the site's own records (an SOP
//   section, an earlier related deviation, or a record Trace gathered). A
//   step naming a source it was not given is dropped.

const MODEL = "claude-opus-5-5";
const MOST = 4;

const SYSTEM = `You help an operator at a pharmaceutical manufacturing site who has just been given a deviation to investigate. They have asked what to do next. Suggest the next things to check or do, drawn only from the sources you are given.

You are given the deviation, and a set of sources from this site's own records: SOP sections, earlier related deviations with the cause recorded and what was done, and records Trace gathered from the site's systems (with anything missing or out of range).

Rules:
- Suggest steps, not conclusions. Do not state or guess the cause of this deviation; finding the cause is the operator's job. "Compare the seal lot with the one used in DEV-2025-0036" is a step. "The cause is the seal lot" is not.
- Each step rests on exactly one source. Give its id, copied exactly. If no source supports a step, leave the step out.
- Use what the sources say: what the SOP section requires to be checked or recorded, what an earlier deviation found or tried (especially a fix that did not stop the problem coming back), a record that is missing or out of range.
- An earlier deviation shows what was recorded then. It is not evidence about this one.
- Be concrete: name the record, batch, lot, equipment or section. One sentence per step, written to the operator, starting with a verb.
- Use the site's words: deviation, investigation, batch, batch record, maintenance work order, correction, CAPA.
- Give at most four steps, most useful first. If the sources do not cover this deviation (for example, no SOP section is about it), set covered to false and give only the steps the sources do support, which may be none.`;

const Output = z.object({
  covered: z.boolean().describe("False when the sources given do not cover what this deviation is about"),
  steps: z.array(
    z.object({
      step: z.string().describe("One sentence to the operator, starting with a verb"),
      source_id: z.string().describe("The id of the one source this step rests on, copied exactly"),
    }),
  ),
});

type Source = { id: string; label: string; href: string; text: string };

function sourcesFor(site: Site, deviation: Deviation, section: SopSection | null, related: Related[]): Source[] {
  const from = `?from=${deviation.id}`;
  const evidence = gatherEvidence(site, deviation);
  const step = evidence.step;
  const sop = site.sops.find((s) => s.id === step?.sop);
  const sections = new Map<string, { sop: string; number: string; heading: string; text: string }>();
  if (section) sections.set(`${section.sop_id} ${section.number}`, { sop: section.sop_id, number: section.number, heading: section.heading, text: section.body });
  // The step's own section of the product SOP, and the SOP's rules on deviations.
  for (const s of sop?.sections ?? []) {
    const ofStep = step?.sop_section && (s.number === step.sop_section || s.number.startsWith(`${step.sop_section}.`));
    if (ofStep || s.number.startsWith("9.")) sections.set(`${sop!.id} ${s.number}`, { sop: sop!.id, number: s.number, heading: s.heading, text: s.text });
  }
  const out: Source[] = [];
  [...sections.values()].forEach((s, i) =>
    out.push({ id: `S${i + 1}`, label: `${s.sop} ${s.number}`, href: `/records/veeva/${s.sop}${from}&section=${s.number}#section-${s.number}`, text: `SOP section ${s.sop} ${s.number}, ${s.heading}: ${s.text}` }),
  );
  related.slice(0, 5).forEach(({ deviation: d, reasons }, i) => {
    const s = stagesFor(d);
    out.push({
      id: `D${i + 1}`,
      label: d.id,
      href: d.state === "Closed" ? `/library/${d.id}` : `/deviations/${d.id}`,
      text: `Earlier deviation ${d.id}, raised ${d.raised_at.slice(0, 10)}: ${d.title ?? d.description}. Related because: ${reasons.join("; ")}. Cause recorded: ${d.stated_root_cause_category ?? "none"}. ${s.cause ?? ""} What was done: ${s.correction ?? "not recorded"}. ${d.capa ? `CAPA ${d.capa.id}: ${d.capa.action}` : "No CAPA."}`,
    });
  });
  let n = 0;
  for (const g of evidence.gaps)
    out.push({ id: `R${++n}`, label: `${SOURCES[g.source].name} ${g.recordNumber}`, href: `/records/${g.source}/${encodeURIComponent(g.recordNumber)}${from}`, text: `${g.kind} in ${SOURCES[g.source].name}, ${g.recordNumber}: ${g.what}` });
  for (const r of evidence.records.filter((r) => r.source !== "veeva" && r.source !== "hr"))
    out.push({
      id: `R${++n}`,
      label: `${SOURCES[r.source].name} ${r.recordNumber}`,
      href: `/records/${r.source}/${encodeURIComponent(r.recordNumber)}${from}`,
      text: `Record in ${SOURCES[r.source].name}, ${r.recordNumber} (${r.title}; ${r.why}): ${r.lines.map((l) => `${l.label}: ${l.value}${l.flag ? " [flagged]" : ""}`).join(" | ")}`,
    });
  return out;
}

export type NextSteps = { ok: true; covered: boolean; steps: NextStep[] } | { ok: false; error: string };

export async function nextStepsFor(site: Site, deviation: Deviation, section: SopSection | null, related: Related[]): Promise<NextSteps> {
  const sources = sourcesFor(site, deviation, section, related);
  const stages = stagesFor(deviation);
  const content = `<deviation id="${deviation.id}" raised="${deviation.raised_at.slice(0, 10)}" batch="${deviation.batch_id ?? "none"}" equipment="${deviation.equipment_id ?? "none"}">
${deviation.description}
${stages.immediateAction ? `Immediate action in the record: ${stages.immediateAction}` : ""}
</deviation>

<sources>
${sources.map((s) => `<source id="${s.id}">\n${s.text}\n</source>`).join("\n")}
</sources>`;

  let message;
  try {
    message = await new Anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      system: SYSTEM,
      messages: [{ role: "user", content }],
      output_config: { effort: "low", format: betaZodOutputFormat(Output) },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      console.error(`Recommended action: Claude returned ${error.status}: ${error.message}`);
      if (/credit balance/i.test(error.message)) return { ok: false, error: "The Claude API account is out of credit." };
      return { ok: false, error: "Claude could not be reached. Try again." };
    }
    throw error;
  }
  if (message.stop_reason === "refusal" || !message.parsed_output) return { ok: false, error: "Claude gave no answer. Try again." };

  const byId = new Map(sources.map((s) => [s.id, s]));
  const steps = message.parsed_output.steps
    .flatMap((s) => {
      const source = byId.get(s.source_id.trim());
      if (!source) console.warn(`Recommended action: dropped a step on ${deviation.id} citing "${s.source_id}", which is not a source it was given`);
      return source ? [{ text: s.step.trim(), source: source.label, href: source.href }] : [];
    })
    .slice(0, MOST);
  return { ok: true, covered: message.parsed_output.covered, steps };
}
