"use client";

import { useActionState } from "react";

// The one way the evaluator runs: the QA reviewer presses this. While it runs
// the button gives way to "Checking…"; an error is shown with the button, so
// the reviewer can try again.
export function FdaCheck({ action, deviationId }: { action: (previous: string | null, formData: FormData) => Promise<string | null>; deviationId: string }) {
  const [error, run, pending] = useActionState(action, null);
  if (pending) return <p className="mt-1 text-sm text-muted">Checking…</p>;
  return (
    <form action={run} className="mt-2">
      <input type="hidden" name="deviation_id" value={deviationId} />
      {error && <p className="mb-2 text-sm font-medium text-danger">{error}</p>}
      <button type="submit" className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 text-sm font-medium hover:bg-paper">
        Check FDA findings
      </button>
    </form>
  );
}
