"use client";

import { useFormStatus } from "react-dom";

function Button() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="rounded border border-line px-2 py-0.5 text-sm text-muted hover:bg-paper hover:text-ink disabled:opacity-60">
      {pending ? "Resetting" : "Reset demo"}
    </button>
  );
}

// Puts every open deviation back to its starting point. It asks first: one
// press clears everything done in the app since the last reset.
export function ResetDemo({ action }: { action: () => Promise<void> }) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm("Reset the demo? Every open deviation goes back to its starting point. Drafts, Trace results, FDA checks, decisions and escalations made in the app are cleared.")) e.preventDefault();
      }}
      className="ml-auto print:hidden"
    >
      <Button />
    </form>
  );
}
