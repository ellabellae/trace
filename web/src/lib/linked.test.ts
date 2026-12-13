import assert from "node:assert/strict";
import { test } from "node:test";
import { linkedBy } from "./linked.ts";

test("linked by: the rarest shared records, without the generic ones or the counts", () => {
  const reasons = [
    "Same lot of bulk vaccine, varicella: DSB-2611-11 — 5 of 150 deviations",
    "Raised within 30 days of each other",
    "Same equipment: Automated visual inspection machine (AVI-01) — 12 of 150 deviations",
    "Lyophilisation Stopper from Kessler Polymer — 20 of 150 deviations",
    "Glass Vial from Stratum Glass — 119 of 150 deviations",
    "Similar description (71% alike)",
  ];
  assert.deepEqual(linkedBy(reasons), ["Same lot of bulk vaccine, varicella: DSB-2611-11", "Same equipment: Automated visual inspection machine (AVI-01)"]);
  assert.deepEqual(linkedBy(["Glass Vial from Stratum Glass — 119 of 150 deviations", "Shared words: jam"]), []);
});
