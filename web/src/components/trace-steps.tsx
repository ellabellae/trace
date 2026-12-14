import { TRACE_FACTORS, type TraceCheck } from "@/lib/site/types";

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

// The things Trace compares, under step 3. While the call runs: the names
// alone, in view. Once it returns: each with what was found, all at once,
// behind "Show"; the ones the finding rests on are marked.
function Checklist({ checked }: { checked?: TraceCheck[] }) {
  const rows = checked ?? TRACE_FACTORS.map((factor) => ({ factor, finding: "", sets_apart: false }));
  return (
    <ul className="mt-1 space-y-0.5 pl-[22px] text-sm">
      {rows.map((r) => (
        <li key={r.factor} className={`grid grid-cols-[0.75rem_5.5rem_minmax(0,1fr)] items-baseline gap-x-1.5 ${r.sets_apart ? "" : "text-muted"}`}>
          <span aria-hidden className={r.sets_apart ? "text-accent" : "invisible"}>
            ●
          </span>
          <span className={r.sets_apart ? "font-medium" : ""}>{r.factor}</span>
          <span>{r.finding}</span>
        </li>
      ))}
    </ul>
  );
}

// earlier and records are filled in as each step's work returns. checked is
// the saved checklist; a run in flight has none yet and lists the names.
export function TraceSteps({ states, earlier, records, checked }: { states: [StepState, StepState, StepState]; earlier?: number; records?: { batches: number; work_orders: number }; checked?: TraceCheck[] }) {
  const lines: [string, string | null][] = [
    ["Has this happened before?", earlier === undefined ? null : `${earlier} earlier deviations`],
    ["Reading the site's records", records ? `${records.batches} batch records, ${records.work_orders} work orders` : null],
    ["What do these batches have in common?", null],
  ];
  return (
    <ol className="mt-1.5 space-y-1 text-sm">
      {lines.map(([label, count], i) => {
        const line = (
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
            <span>{label}</span>
            {states[i] === "done" && count && <span className="whitespace-nowrap text-xs text-muted tabular-nums">{count}</span>}
          </span>
        );
        // A saved result: the findings open from the step's own line.
        if (i === 2 && states[2] === "done" && checked)
          return (
            <li key={label}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                  <Mark state="done" />
                  <span className="min-w-0 flex-1">{label}</span>
                  <span className="text-xs font-medium text-accent group-open:hidden">Show</span>
                  <span className="hidden text-xs font-medium text-accent group-open:inline">Hide</span>
                </summary>
                <Checklist checked={checked} />
              </details>
            </li>
          );
        return (
          <li key={label} className={states[i] === "waiting" ? "text-muted" : ""}>
            <div className="flex items-center gap-2">
              <Mark state={states[i]} />
              {line}
            </div>
            {i === 2 && states[2] === "running" && <Checklist />}
          </li>
        );
      })}
    </ol>
  );
}
