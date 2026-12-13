import assert from "node:assert/strict";
import { test } from "node:test";
import { approvalBlock, canAssign, canDecideCapa, canWork, clockFor, roleOf } from "./rules.ts";
import { priorityFor } from "./priority.ts";
import { statusOf, stepsFor } from "./steps.ts";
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
  assert.match(approvalBlock(deviation({}), other)!, /Only a QA approver/);
  assert.match(approvalBlock(deviation({ state: "Investigating" }), qa)!, /not been sent/);
});

test("only the owner works the steps, and only before QA approval", () => {
  assert.equal(canWork(deviation({ state: "Open" }), engineer), true);
  assert.equal(canWork(deviation({ state: "Open" }), qa), false);
  assert.equal(canWork(deviation({ state: "Awaiting QA approval" }), engineer), false);
});

test("a deviation nobody owns can be taken by an investigator or QA approver, not by a manager or an operator", () => {
  const unowned = deviation({ state: "Open", owner: null });
  const supervisor: Person = { ...engineer, id: "sup", role: "Shift supervisor" };
  const operator: Person = { ...engineer, id: "op", role: "Filling operator" };
  assert.equal(canAssign(unowned, engineer), true);
  assert.equal(canAssign(unowned, qa), true);
  assert.equal(canAssign(unowned, supervisor), false);
  assert.equal(canAssign(deviation({ state: "Open" }), engineer), false);
  assert.equal(roleOf(operator), null);
  assert.equal(canDecideCapa(supervisor), true);
  assert.equal(canDecideCapa(qa), false);
});

test("status: Open with nobody on it is Unassigned; older states show as Investigating", () => {
  assert.equal(statusOf({ state: "Open", owner: null }), "Unassigned");
  assert.equal(statusOf({ state: "Open", owner: "eng" }), "Investigating");
  assert.equal(statusOf({ state: "Challenged", owner: "eng" }), "Investigating");
  assert.equal(statusOf({ state: "Closed", owner: "eng" }), "Closed");
});

test("a closed deviation's steps are read from its sections", () => {
  const steps = stepsFor(
    deviation({
      state: "Closed",
      approver: "qa",
      closed_at: "2026-12-10",
      stated_root_cause_category: "Equipment",
      steps: null,
      sections: {
        event_and_containment: "Batch held.",
        root_cause_and_correction: "The chiller tripped. The flow switch was replaced.",
        impact_and_classification: "This batch only.",
        capa_decision: "No CAPA was opened.",
        occurred_before: null,
      },
    }),
  );
  assert.equal(steps.cause.note, "The chiller tripped.");
  assert.equal(steps.cause.cause_type, "Equipment");
  assert.equal(steps.correction.note, "The flow switch was replaced. No CAPA was opened.");
  assert.equal(steps.qa_approval.owner, "qa");
  assert.ok(Object.values(steps).every((s) => s.status === "Done"));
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
