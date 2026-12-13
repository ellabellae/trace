"use client";

import { useActionState } from "react";
import { saveSection, type SaveState } from "@/app/actions";

// The two sections the investigator writes. Saving is the only control.
export function SectionEditor({
  deviationId,
  section,
  text,
  label,
  placeholder,
}: {
  deviationId: string;
  section: string;
  text: string | null;
  label: string;
  placeholder: string;
}) {
  const [state, action, pending] = useActionState<SaveState, FormData>(saveSection, { savedAt: null });
  return (
    <form action={action}>
      <input type="hidden" name="deviation_id" value={deviationId} />
      <input type="hidden" name="section" value={section} />
      <label className="block">
        <span className="sr-only">{label}</span>
        <textarea
          name="text"
          defaultValue={text ?? ""}
          placeholder={placeholder}
          rows={5}
          className="block w-full rounded-md border border-line bg-surface px-3 py-2 placeholder:text-muted/70"
        />
      </label>
      <div className="mt-2 flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-surface hover:bg-ink/85 disabled:opacity-60"
        >
          {pending ? "Saving" : "Save"}
        </button>
        <span className="text-sm text-muted" aria-live="polite">
          {state.savedAt && !pending ? "Saved" : ""}
        </span>
      </div>
    </form>
  );
}
