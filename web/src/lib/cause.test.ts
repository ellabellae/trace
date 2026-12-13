import assert from "node:assert/strict";
import { test } from "node:test";
import { batchesForCause, needsOtherBatches } from "./cause.ts";

const found = [
  { id: "B1", reasons: ["Same stopper lot, ST-1", "The batch run on CP-01 just before this one, 3 days earlier"] },
  { id: "B2", reasons: ["Same seal lot, AS-1"] },
  { id: "B3", reasons: ["The batch run on CP-01 just after this one, 2 days later"] },
];

test("only a material or equipment cause brings up other batches", () => {
  assert.equal(needsOtherBatches("material"), true);
  assert.equal(needsOtherBatches("equipment"), true);
  assert.equal(needsOtherBatches("person"), false);
  assert.equal(needsOtherBatches("procedure"), false);
  assert.deepEqual(batchesForCause(found, "person"), []);
  assert.deepEqual(batchesForCause(found, null), []);
});

test("a material cause lists the batches sharing a lot; an equipment cause, the neighbouring runs", () => {
  assert.deepEqual(batchesForCause(found, "material").map((b) => b.id), ["B1", "B2"]);
  assert.deepEqual(batchesForCause(found, "material")[0].reasons, ["Same stopper lot, ST-1"]);
  assert.deepEqual(batchesForCause(found, "equipment").map((b) => b.id), ["B1", "B3"]);
  assert.deepEqual(batchesForCause(found, "equipment")[0].reasons, ["The batch run on CP-01 just before this one, 3 days earlier"]);
});
