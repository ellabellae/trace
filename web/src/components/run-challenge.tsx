"use client";

import { useActionState } from "react";
import { challengeDraft, type ChallengeState } from "@/app/actions";

// Runs Challenge live. It takes a while, so the button says what is happening.
export function RunChallenge({ deviationId, hasRun, hasDraft }: { deviationId: string; hasRun: boolean; hasDraft: boolean }) {
  const [state, action, pending] = useActionState<ChallengeState, FormData>(challengeDraft, { error: null, note: null });
  return (
    <form action={action}>
      <input type="hidden" name="deviation_id" value={deviationId} />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || !hasDraft}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Challenging the draft" : hasRun ? "Challenge the draft again" : "Challenge the draft"}
        </button>
        <span className="text-sm text-muted" aria-live="polite">
          {pending
            ? "Finding the closest precedents, then comparing the draft with each. This takes up to a minute."
            : !hasDraft
              ? "Write and save the root cause and correction first."
              : hasRun
                ? "Answered challenges are kept. Unanswered ones are replaced."
                : ""}
        </span>
      </div>
      {state.error && !pending && <p className="mt-2 text-sm font-medium text-danger">{state.error}</p>}
      {state.note && !pending && <p className="mt-2 text-sm">{state.note}</p>}
    </form>
  );
}
