"use client";

import { useState, useTransition } from "react";
import { TraceSteps, type StepState } from "./trace-steps";

// The Trace button and its run. Pressing it does three real pieces of work,
// one after another, and each line ticks only when its own call has
// returned: the earlier deviations, the site's records, then Claude's
// reading of them. When the last returns, the page shows the saved result.
export function TraceRun({
  deviationId,
  earlier,
  records,
  ask,
}: {
  deviationId: string;
  earlier: (id: string) => Promise<number>;
  records: (id: string) => Promise<{ batches: number; work_orders: number }>;
  ask: (id: string) => Promise<string | null>; // an error message, or null once saved
}) {
  const [step, setStep] = useState<number | null>(null); // the step running; null before a run
  const [found, setFound] = useState<{ earlier?: number; records?: { batches: number; work_orders: number } }>({});
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const run = () =>
    start(async () => {
      setError(null);
      setFound({});
      try {
        setStep(0);
        const n = await earlier(deviationId);
        setFound({ earlier: n });
        setStep(1);
        const r = await records(deviationId);
        setFound({ earlier: n, records: r });
        setStep(2);
        const problem = await ask(deviationId);
        if (problem) {
          setError(problem);
          setStep(null);
        } else setStep(3); // saved: the page re-renders with the result
      } catch {
        setError("Trace could not finish. Try again.");
        setStep(null);
      }
    });
  if (step === null)
    return (
      <div className="mt-1.5">
        {error && <p className="mb-2 text-sm font-medium text-warn">{error}</p>}
        <button type="button" onClick={run} className="rounded border border-line bg-surface px-3 py-1 text-sm font-medium hover:bg-paper">
          Trace
        </button>
      </div>
    );
  const state = (i: number): StepState => (i < step ? "done" : i === step ? "running" : "waiting");
  return <TraceSteps states={[state(0), state(1), state(2)]} earlier={found.earlier} records={found.records} />;
}
