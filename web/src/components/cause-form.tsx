"use client";

import { useState } from "react";
import { SubmitButton } from "./submit-button";
import { CAUSE_TYPES, needsOtherBatches, type CauseType } from "@/lib/cause";

const BOX = "mt-2 block w-full rounded border border-line bg-surface px-2.5 py-1.5 text-sm";

// The operator's cause and correction, written separately. A material or
// equipment cause leads on to the other batches that share it; any other
// cause goes straight to QA.
export function CauseForm({
  action,
  deviationId,
  cause,
  correction,
  causeType,
}: {
  action: (formData: FormData) => void | Promise<void>;
  deviationId: string;
  cause: string;
  correction: string;
  causeType: CauseType | null;
}) {
  const [type, setType] = useState<CauseType | "">(causeType ?? "");
  return (
    <form action={action}>
      <input type="hidden" name="deviation_id" value={deviationId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label htmlFor="cause" className="text-base font-semibold">
          Cause
        </label>
        <label className="flex items-center gap-2 text-sm font-medium">
          Cause type
          <select
            name="cause_type"
            required
            value={type}
            onChange={(e) => setType(e.target.value as CauseType)}
            className="rounded border border-line bg-surface px-2 py-1 text-sm font-normal"
          >
            <option value="" disabled />
            {CAUSE_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <textarea id="cause" name="cause" required rows={3} defaultValue={cause} className={BOX} />
      <label htmlFor="correction" className="mt-4 block text-base font-semibold">
        Correction
      </label>
      <textarea id="correction" name="correction" required rows={3} defaultValue={correction} className={BOX} />
      <div className="mt-3">
        <SubmitButton>{type && needsOtherBatches(type) ? "Next: other batches" : "Submit for QA approval"}</SubmitButton>
      </div>
    </form>
  );
}
