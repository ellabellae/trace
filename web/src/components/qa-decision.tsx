import { approveInvestigation, returnInvestigation } from "@/app/actions";
import { CLASSIFICATION_LABEL } from "@/lib/format";
import type { Classification } from "@/lib/site/types";

// The QA approver's decision: classify, then approve or return.
export function QaDecision({
  deviationId,
  current,
  proposed,
  block,
}: {
  deviationId: string;
  current: Classification | null;
  proposed: Classification;
  block: string | null;
}) {
  if (block) {
    return <p className="mt-5 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{block}</p>;
  }
  return (
    <section className="mt-5 rounded-xl border border-ink/20 bg-surface p-5">
      <h2 className="text-base font-semibold">QA decision</h2>
      <p className="mt-1 text-sm text-muted">
        Read the investigation and the challenges below, then classify and approve it, or return it to the investigator.
      </p>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <form action={approveInvestigation} className="space-y-3">
          <input type="hidden" name="deviation_id" value={deviationId} />
          <fieldset>
            <legend className="text-sm font-medium">Classification</legend>
            <div className="mt-1 flex flex-wrap gap-4 text-sm">
              {(["minor", "major", "critical"] as const).map((c) => (
                <label key={c} className="flex items-center gap-1.5">
                  <input type="radio" name="classification" value={c} defaultChecked={(current ?? proposed) === c} required />
                  {CLASSIFICATION_LABEL[c]}
                  {c === proposed && <span className="text-xs text-muted">(Trace proposes)</span>}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface hover:bg-accent/90">
            Approve and close
          </button>
        </form>
        <form action={returnInvestigation} className="space-y-2">
          <input type="hidden" name="deviation_id" value={deviationId} />
          <label className="block text-sm">
            <span className="font-medium">Or return it</span>
            <textarea
              name="reason"
              required
              rows={2}
              placeholder="What the investigator needs to address."
              className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 placeholder:text-muted/70"
            />
          </label>
          <button type="submit" className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 text-sm font-medium hover:bg-paper">
            Return to the investigator
          </button>
        </form>
      </div>
    </section>
  );
}
