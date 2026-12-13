import assert from "node:assert/strict";
import { test } from "node:test";
import { approvalBlock, canAssign, canWork, clockFor, roleOf } from "./rules.ts";
import { priorityFor } from "./priority.ts";
import { stagesFor, statusOf } from "./stages.ts";
import { timelineFor, type Logged } from "./timeline.ts";
import type { Deviation, Person } from "./site/types.ts";

const engineer: Person = { id: "eng", name: "E", role: "Operations engineer", department: "operations", shift: "A", training: [] };
const qa: Person = { id: "qa", name: "Q", role: "QA specialist", department: "quality", shift: "A", training: [] };
const deviation = (over: Partial<Deviation>): Deviation =>
  ({ id: "D", raised_at: "2026-12-01T08:00:00", closed_at: null, owner: "eng", state: "Awaiting QA approval", ...over }) as Deviation;

test("a QA approver can approve someone else's submitted investigation", () => {
  assert.equal(approvalBlock(deviation({}), qa), null);
});

test("the author can never approve their own investigation, even from the quality unit", () => {
  assert.match(approvalBlock(deviation({ owner: "qa" }), qa)!, /You own this investigation/);
});

test("operations cannot approve, and nothing is approved before it is submitted", () => {
  const other: Person = { ...engineer, id: "other" };
  assert.match(approvalBlock(deviation({}), other)!, /Only a QA reviewer/);
  assert.match(approvalBlock(deviation({ state: "Investigating" }), qa)!, /not awaiting/);
});

test("only the owner works the steps, and only before QA approval", () => {
  assert.equal(canWork(deviation({ state: "Open" }), engineer), true);
  assert.equal(canWork(deviation({ state: "Open" }), qa), false);
  assert.equal(canWork(deviation({ state: "Awaiting QA approval" }), engineer), false);
});

test("a deviation nobody owns can be taken by an operator only", () => {
  const unowned = deviation({ state: "Open", owner: null });
  const fillingOperator: Person = { ...engineer, id: "op", role: "Filling operator" };
  assert.equal(canAssign(unowned, engineer), true);
  assert.equal(canAssign(unowned, qa), false);
  assert.equal(canAssign(deviation({ state: "Open" }), engineer), false);
  assert.equal(roleOf(fillingOperator), null);
});

test("status: Open with nobody on it is Unassigned; older states show as Investigating", () => {
  assert.equal(statusOf({ state: "Open", owner: null }), "Unassigned");
  assert.equal(statusOf({ state: "Open", owner: "eng" }), "Investigating");
  assert.equal(statusOf({ state: "Challenged", owner: "eng" }), "Investigating");
  assert.equal(statusOf({ state: "Closed", owner: "eng" }), "Closed");
});

test("a historical deviation's stages are read from its sections, with no dates invented", () => {
  const stages = stagesFor(
    deviation({
      state: "Closed",
      approver: "qa",
      closed_at: "2026-12-10",
      steps: null,
      sections: {
        event_and_containment: "Batch held.",
        root_cause_and_correction: "The chiller tripped at 0.5 bar. The flow switch was replaced.",
        impact_and_classification: "This batch only.",
        capa_decision: "No CAPA was opened.",
        occurred_before: null,
      },
    }),
  );
  assert.equal(stages.immediateAction, "Batch held.");
  assert.equal(stages.cause, "The chiller tripped at 0.5 bar.");
  assert.equal(stages.correction, "The flow switch was replaced.");
  assert.deepEqual(stages.assessed, { by: "eng", at: null, flagged: [], note: "This batch only." });
  assert.deepEqual(stages.approved, { by: "qa", at: "2026-12-10" });
});

test("stages written by the app are read back, including the earlier five-step shape", () => {
  const now = "2026-12-13T10:00:00.000Z";
  const fresh = stagesFor(deviation({ state: "Investigating", steps: { assessed: { by: "eng", at: now, flagged: ["B1"] }, investigated: { by: "eng", at: now, text: "Seal worn. Seal replaced." } } }));
  assert.deepEqual(fresh.assessed?.flagged, ["B1"]);
  assert.equal(fresh.cause, "Seal worn.");
  assert.equal(fresh.correction, "Seal replaced.");
  const older = stagesFor(
    deviation({
      state: "Awaiting QA approval",
      steps: {
        other_batches: { owner: "eng", status: "Done", note: "None affected.", at: now },
        cause: { owner: "eng", status: "Done", note: "Seal worn.", at: now },
        correction: { owner: "eng", status: "Done", note: "Seal replaced.", at: now },
      },
    }),
  );
  assert.equal(older.investigated?.text, "Seal worn. Seal replaced.");
  assert.equal(older.assessed?.by, "eng");
  assert.equal(older.approved, null);
});

test("priority follows the rule in the plan", () => {
  const base = { classification: "minor" as const, daysLeft: 20, exposedBatches: 0, releasedExposed: 0, relatedPast: 0, earlierFixFailed: false };
  assert.equal(priorityFor(base).level, "Low");
  assert.equal(priorityFor({ ...base, classification: "critical" }).level, "High");
  assert.equal(priorityFor({ ...base, classification: "major" }).level, "Medium");
  assert.equal(priorityFor({ ...base, classification: "major", relatedPast: 1 }).level, "High");
  assert.equal(priorityFor({ ...base, relatedPast: 3 }).level, "High");
  assert.equal(priorityFor({ ...base, daysLeft: 5 }).level, "High");
  assert.equal(priorityFor({ ...base, daysLeft: 9 }).level, "Medium");
  assert.equal(priorityFor({ ...base, exposedBatches: 2 }).level, "Medium");
});

test("the 30-day clock counts from the day raised", () => {
  const today = new Date(2026, 11, 12, 15);
  assert.deepEqual(clockFor(deviation({ raised_at: "2026-12-12T09:30:00" }), today), { day: 1, daysLeft: 30, status: "on_track", closedInDays: null });
  assert.equal(clockFor(deviation({ raised_at: "2026-11-15T23:10:00" }), today).status, "due_soon");
  assert.equal(clockFor(deviation({ raised_at: "2026-11-01T01:00:00" }), today).daysLeft, -11);
  assert.equal(clockFor(deviation({ raised_at: "2026-11-01T01:00:00", closed_at: "2026-11-21" }), today).closedInDays, 20);
});

test("a historical deviation's timeline shows only the dates its records hold", () => {
  const d = deviation({
    state: "Closed",
    owner: "eng",
    approver: "qa",
    raised_by: "eng",
    raised_at: "2026-03-02T08:00:00",
    closed_at: "2026-03-20",
    sections: { root_cause_and_correction: "A seal wore out. It was replaced." },
    capa: { id: "CAPA-1", action: "Replace seals yearly", opened_on: "2026-03-10", effectiveness_check: { plan: "Check rejects.", result: "Effective", performed_on: "2026-06-01" } },
  });
  const line = timelineFor(d, []);
  assert.deepEqual(line.map((e) => e.label), ["Raised", "Investigated", "Other batches", "CAPA opened", "QA approved", "Effectiveness check"]);
  assert.deepEqual(line.map((e) => e.at), ["2026-03-02T08:00:00", null, null, "2026-03-10", "2026-03-20", "2026-06-01"]);
});

test("a timeline from the action log has a point per event, returns included", () => {
  const at = (day: number) => new Date(2026, 11, day);
  const d = deviation({ state: "Closed", owner: "eng", approver: "qa", closed_at: "2026-12-13" });
  const log: Logged[] = [
    { at: at(8), person_id: "eng", action: "assigned_to_self", target: d.id, detail: {} },
    { at: at(9), person_id: "eng", action: "assessed", target: d.id, detail: {} },
    { at: at(9), person_id: "eng", action: "investigated", target: d.id, detail: {} },
    { at: at(9), person_id: "Trace", action: "evaluator_run", target: d.id, detail: {} },
    { at: at(10), person_id: "qa", action: "investigation_returned", target: d.id, detail: { challenges: "4, 6", reason: "See the lot." } },
    { at: at(11), person_id: "eng", action: "investigated", target: d.id, detail: {} },
    { at: at(12), person_id: "qa", action: "investigation_approved", target: d.id, detail: {} },
  ];
  const line = timelineFor(d, log);
  assert.deepEqual(line.map((e) => e.label), ["Raised", "Assigned", "Other batches", "Investigated", "Returned by QA", "Investigated", "QA approved"]);
  assert.deepEqual(line[4].challenges, [4, 6]);
  assert.equal(line[4].note, "See the lot.");
});

test("a deviation QA sent back shows as Returned by QA until it is resubmitted", () => {
  const sent = { by: "qa", at: "2026-12-10T10:00:00.000Z", note: null, challenges: [] };
  const first = { by: "eng", at: "2026-12-09T10:00:00.000Z", text: "x" };
  assert.equal(statusOf(deviation({ state: "Investigating", owner: "eng", steps: { investigated: first, returns: [sent] } })), "Returned by QA");
  assert.equal(statusOf(deviation({ state: "Investigating", owner: "eng", steps: { investigated: { ...first, at: "2026-12-11T10:00:00.000Z" }, returns: [sent] } })), "Investigating");
  assert.equal(statusOf(deviation({ state: "Investigating", owner: "eng" })), "Investigating");
});

test("a CAPA opened in Trace sits on the timeline where it happened, once", () => {
  const d = {
    id: "D", raised_at: "2026-12-01T08:00", raised_by: "sup", state: "Closed", owner: "eng", approver: "qa", closed_at: "2026-12-13",
    sections: {}, steps: { approved: { by: "qa", at: "2026-12-13T10:00:00Z" } },
    capa: { id: "CAPA-2026-015", action: "Fix it", opened_on: "2026-12-13", effectiveness_check: null },
  } as unknown as Deviation;
  const log = (action: string, at: string, target: string | null = null): Logged => ({ at: new Date(at), person_id: "qa", action, target, detail: {} });
  const kinds = timelineFor(d, [log("capa_opened", "2026-12-13T09:00:00Z", "CAPA-2026-015"), log("investigation_approved", "2026-12-13T10:00:00Z")]).map((e) => e.kind);
  assert.equal(kinds.filter((k) => k === "capa").length, 1);
  assert.ok(kinds.indexOf("capa") < kinds.indexOf("approved"));
});
