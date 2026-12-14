import assert from "node:assert/strict";
import { test } from "node:test";
import { patternLine, type CausePattern } from "./pattern.ts";

const base: CausePattern = { earlier: 3, months: 18, top_cause: "Operator error", top_cause_count: 3, causes: { "Operator error": 3 }, with_capa: 0, came_back_after_capa: false, consider_capa: true, earlier_ids: [] };

test("the pattern line states the count, the causes and the escalations", () => {
  assert.equal(patternLine(base), "3 similar deviations in 18 months, all closed as operator error, no escalation");
  assert.equal(
    patternLine({ ...base, months: 9, top_cause_count: 1, causes: { Unknown: 1, Equipment: 1, "Operator error": 1 } }),
    "3 similar deviations in 9 months, a different cause each time, no escalation",
  );
  assert.equal(
    patternLine({ ...base, top_cause: "Material", top_cause_count: 2, causes: { Material: 2, Equipment: 1 }, with_capa: 1, came_back_after_capa: true }),
    "3 similar deviations in 18 months, closed as material (2), equipment (1), came back after an escalation",
  );
});

test("no earlier similar deviation gives no line", () => {
  assert.equal(patternLine(null), null);
  assert.equal(patternLine({ ...base, earlier: 0, causes: {} }), null);
});
