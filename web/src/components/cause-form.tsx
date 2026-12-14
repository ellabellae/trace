"use client";

import { useEffect, useRef, useState } from "react";
import { SubmitButton } from "./submit-button";
import { CAUSE_TYPES, type CauseType } from "@/lib/cause";

const BOX = "mt-2 block w-full rounded border border-line bg-surface px-2.5 py-1.5 text-sm";

// The operator's cause and correction, written separately, with the type of
// cause. Submitting sends the investigation to QA.
export function CauseForm({
  action,
  saveDraft,
  deviationId,
  cause,
  correction,
  causeType,
}: {
  action: (formData: FormData) => void | Promise<void>;
  saveDraft: (formData: FormData) => Promise<boolean>;
  deviationId: string;
  cause: string;
  correction: string;
  causeType: CauseType | null;
}) {
  const [type, setType] = useState<CauseType | "">(causeType ?? "");
  // The draft saves itself: when a field loses focus, and a second after typing stops.
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const last = useRef("");
  const [saved, setSaved] = useState(false);
  const save = async () => {
    if (timer.current) clearTimeout(timer.current);
    if (!form.current) return;
    const data = new FormData(form.current);
    const now = JSON.stringify([...data.entries()]);
    if (now === last.current) return;
    last.current = now;
    if (await saveDraft(data).catch(() => false)) setSaved(true);
  };
  const later = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 1000);
  };
  useEffect(() => {
    if (form.current) last.current = JSON.stringify([...new FormData(form.current).entries()]);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  return (
    <form ref={form} action={action} onBlur={save} onInput={later} onSubmit={() => timer.current && clearTimeout(timer.current)}>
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
      <div className="mt-3 flex items-center gap-3">
        <SubmitButton>Submit for QA approval</SubmitButton>
        {saved && (
          <span role="status" className="text-xs text-muted">
            Saved
          </span>
        )}
      </div>
    </form>
  );
}
