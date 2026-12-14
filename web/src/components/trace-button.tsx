"use client";

import { useActionState } from "react";

// Runs the Trace call for a deviation that has occurred before. It takes 10
// to 25 seconds, so the button says what is happening while it waits; an
// error is shown with the button, so it can be tried again.
export function TraceButton({ action, deviationId }: { action: (previous: string | null, formData: FormData) => Promise<string | null>; deviationId: string }) {
  const [error, run, pending] = useActionState(action, null);
  return (
    <form action={run} className="mt-1.5">
      <input type="hidden" name="deviation_id" value={deviationId} />
      {error && !pending && <p className="mb-2 text-sm font-medium text-warn">{error}</p>}
      <button type="submit" disabled={pending} aria-busy={pending} className="rounded border border-line bg-surface px-3 py-1 text-sm font-medium hover:bg-paper disabled:cursor-progress disabled:text-muted disabled:hover:bg-surface">
        {pending ? "Reading the site's records" : "Trace"}
      </button>
    </form>
  );
}
