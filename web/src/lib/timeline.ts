// The Library's timeline: a point per event in how a deviation was handled.
// For a deviation worked in Trace the events come from the action log. For
// the site's historical deviations only the dates the records hold are shown;
// a stage with no recorded date carries none.
import type { Deviation } from "./site/types.ts";
import { stagesFor } from "./stages.ts";

export type TimelineEvent = {
  kind: "raised" | "assigned" | "assessed" | "investigated" | "returned" | "capa" | "effectiveness" | "approved";
  label: string;
  done: boolean;
  by: string | null; // a person id
  at: string | Date | null;
  note?: string | null;
  challenges?: number[]; // on a return
};

export type Logged = { at: Date; person_id: string; action: string; target: string | null; detail: Record<string, string> };

const LOGGED: Record<string, [TimelineEvent["kind"], string]> = {
  assigned_to_self: ["assigned", "Assigned"],
  investigated: ["investigated", "Investigated"],
  sent_for_qa_approval: ["investigated", "Investigated"], // the five-step design
  submitted_for_qa_approval: ["investigated", "Investigated"],
  investigation_returned: ["returned", "Returned by QA"],
  capa_opened: ["capa", "Escalated"],
  investigation_approved: ["approved", "QA approved"],
};

export function timelineFor(d: Deviation, history: Logged[]): TimelineEvent[] {
  const stages = stagesFor(d);
  const events: TimelineEvent[] = [{ kind: "raised", label: "Raised", done: true, by: d.raised_by, at: d.raised_at }];

  for (const h of history) {
    const known = LOGGED[h.action]; // the batch check is part of the investigation, not a point of its own
    if (!known) continue;
    const [kind, label] = known;
    const event: TimelineEvent = { kind, label, done: true, by: h.person_id, at: h.at };
    if (kind === "returned") {
      event.note = h.detail.reason ?? null;
      event.challenges = (h.detail.challenges ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    }
    if (kind === "capa") event.note = h.target;
    events.push(event);
  }

  // Stages the log does not hold: from the record, with its date if it has one.
  const has = (kind: TimelineEvent["kind"]) => events.some((e) => e.kind === kind);
  // It goes before the reviewer's decision, wherever the log put that.
  if (!has("investigated")) {
    const decision = events.findIndex((e) => e.kind === "capa" || e.kind === "approved");
    const investigated: TimelineEvent = { kind: "investigated", label: "Investigated", done: Boolean(stages.investigated), by: stages.investigated?.by ?? null, at: stages.investigated?.at ?? null };
    events.splice(decision < 0 ? events.length : decision, 0, investigated);
  }

  // What the site's records date: a CAPA, its effectiveness check, the closure.
  const dated: TimelineEvent[] = [];
  if (d.capa) {
    if (!has("capa")) dated.push({ kind: "capa", label: "Escalated", done: true, by: null, at: d.capa.opened_on, note: d.capa.id });
    const check = d.capa.effectiveness_check;
    if (check?.performed_on) dated.push({ kind: "effectiveness", label: "Effectiveness check", done: true, by: null, at: check.performed_on, note: check.result });
  }
  if (!has("approved")) dated.push({ kind: "approved", label: "QA approved", done: Boolean(stages.approved), by: stages.approved?.by ?? null, at: stages.approved?.at ?? null });
  const day = (e: TimelineEvent) => (!e.done || !e.at ? "9999" : typeof e.at === "string" ? e.at.slice(0, 10) : e.at.toISOString().slice(0, 10)); // not done yet: last
  return [...events, ...dated.sort((a, b) => day(a).localeCompare(day(b)))];
}
