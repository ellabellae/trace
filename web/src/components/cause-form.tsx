"use client";

import { useState } from "react";
import { SubmitButton } from "./submit-button";
import { CAUSE_TYPES, needsOtherBatches, type CauseType } from "@/lib/cause";

// The operator's cause and correction. A material or equipment cause leads on
// to the other batches that share it; any other cause goes straight to QA.
export function CauseForm({
  action,
  deviationId,
  text,
  causeType,
  capa,
}: {
  action: (formData: FormData) => void | Promise<void>;
  deviationId: string;
  text: string;
  causeType: CauseType | null;
  capa: { reason: string | null } | null;
}) {
  const [type, setType] = useState<CauseType | "">(causeType ?? "");
  return (
    <form action={action}>
      <input type="hidden" name="deviation_id" value={deviationId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label htmlFor="investigation" className="text-base font-semibold">
          Cause and correction
        </label>
        <label className="flex items-center gap-2 text-sm font-medium">
          Cause type
          <select
            name="cause_type"
            required
            value={type}
            onChange={(e) => setType(e.target.value as CauseType)}
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-sm font-normal"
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
      <textarea id="investigation" name="text" required rows={6} defaultValue={text} className="mt-2 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm" />
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex items-center gap-2 whitespace-nowrap text-sm font-medium">
          <input type="checkbox" name="recommend_capa" defaultChecked={Boolean(capa)} className="size-4 accent-[var(--color-accent)]" />
          Recommend a CAPA
        </label>
        <input
          name="capa_reason"
          aria-label="What the CAPA should fix"
          placeholder="What it should fix"
          defaultValue={capa?.reason ?? ""}
          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-1.5 text-sm"
        />
      </div>
      <div className="mt-3">
        <SubmitButton>{type && needsOtherBatches(type) ? "Next: other batches" : "Submit for QA approval"}</SubmitButton>
      </div>
    </form>
  );
}
