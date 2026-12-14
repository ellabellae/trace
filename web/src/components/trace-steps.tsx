// The three steps of a Trace run, as lines with a state. Shared by the live
// run (trace-run.tsx) and the saved result, so both read the same.
export type StepState = "waiting" | "running" | "done";
export type TraceCounts = { earlier: number; batches: number; work_orders: number; affected: number };

function Mark({ state }: { state: StepState }) {
  if (state === "running") return <span role="status" aria-label="Running" className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-line border-t-accent" />;
  if (state === "done")
    return (
      <svg aria-label="Done" role="img" viewBox="0 0 14 14" className="size-3.5 shrink-0 text-ok">
        <path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return <span aria-label="Waiting" role="img" className="size-3.5 shrink-0 rounded-full border border-line" />;
}

// earlier and records are filled in as each step's work returns.
export function TraceSteps({ states, earlier, records }: { states: [StepState, StepState, StepState]; earlier?: number; records?: { batches: number; work_orders: number } }) {
  const lines: [string, string | null][] = [
    ["Has this happened before?", earlier === undefined ? null : `${earlier} earlier deviations`],
    ["Reading the site's records", records ? `${records.batches} batch records, ${records.work_orders} work orders` : null],
    ["What do these batches have in common?", null],
  ];
  return (
    <ol className="mt-1.5 space-y-1 text-sm">
      {lines.map(([label, count], i) => (
        <li key={label} className={`flex items-center gap-2 ${states[i] === "waiting" ? "text-muted" : ""}`}>
          <Mark state={states[i]} />
          <span>
            {label}
            {states[i] === "done" && count && <span className="ml-2 whitespace-nowrap text-xs text-muted tabular-nums">{count}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
