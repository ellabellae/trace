import assert from "node:assert/strict";
import { test } from "node:test";
import { approvalBlock, canWrite, clockFor } from "./rules.ts";
import type { Deviation, Person } from "./site/types.ts";

const engineer: Person = { id: "eng", name: "E", role: "Operations engineer", department: "operations", shift: "A", training: [] };
const qa: Person = { id: "qa", name: "Q", role: "QA specialist", department: "quality", shift: "A", training: [] };
const deviation = (over: Partial<Deviation>): Deviation =>
  ({ id: "D", raised_at: "2026-12-01T08:00:00", closed_at: null, owner: "eng", state: "Awaiting QA approval", ...over }) as Deviation;

test("a QA approver can approve someone else's submitted investigation", () => {
  assert.equal(approvalBlock(deviation({}), qa), null);
});

test("the author can never approve their own investigation, even from the quality unit", () => {
  assert.match(approvalBlock(deviation({ owner: "qa" }), qa)!, /You wrote this investigation/);
});

test("operations cannot approve, and nothing is approved before it is submitted", () => {
  const other: Person = { ...engineer, id: "other" };
  assert.match(approvalBlock(deviation({}), other)!, /quality unit/);
  assert.match(approvalBlock(deviation({ state: "Investigating" }), qa)!, /not been submitted/);
});

test("only the owning investigator writes, and only before submission", () => {
  assert.equal(canWrite(deviation({ state: "Open" }), "investigator", engineer), true);
  assert.equal(canWrite(deviation({ state: "Open" }), "qa", qa), false);
  assert.equal(canWrite(deviation({ state: "Awaiting QA approval" }), "investigator", engineer), false);
});

test("the 30-day clock counts from the day raised", () => {
  const today = new Date("2026-12-12T15:00:00Z");
  assert.deepEqual(clockFor(deviation({ raised_at: "2026-12-12T09:30:00" }), today), { day: 1, daysLeft: 30, status: "on_track", closedInDays: null });
  assert.equal(clockFor(deviation({ raised_at: "2026-11-15T23:10:00" }), today).status, "due_soon");
  assert.equal(clockFor(deviation({ raised_at: "2026-11-01T01:00:00" }), today).daysLeft, -11);
  assert.equal(clockFor(deviation({ raised_at: "2026-11-01T01:00:00", closed_at: "2026-11-21" }), today).closedInDays, 20);
});
