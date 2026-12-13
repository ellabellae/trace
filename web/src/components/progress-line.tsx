import type { ReactNode } from "react";

export type Point = {
  key: string;
  label: string;
  done: boolean;
  who?: string | null;
  when?: string | null; // already formatted; absent where the record holds no date
  tone?: "returned"; // a return by QA
  below?: ReactNode; // hangs under the point, e.g. the challenges sent back
};

// A line with a point per stage or event, filled as each completes, with the
// person and date under each. It shows where a deviation is; it is not a form.
export function ProgressLine({ points, label }: { points: Point[]; label: string }) {
  const next = points.findIndex((p) => !p.done);
  return (
    <ol aria-label={label} className="flex">
      {points.map((p, i) => {
        const returned = p.tone === "returned";
        const dot = returned
          ? "border-warn bg-warn text-surface"
          : p.done
            ? "border-accent bg-accent text-surface"
            : i === next
              ? "border-accent bg-surface"
              : "border-line bg-surface";
        return (
          <li key={p.key} className="min-w-0 flex-1" aria-current={i === next ? "step" : undefined}>
            <div className="flex items-center" aria-hidden>
              <span className={`h-0.5 flex-1 ${i === 0 ? "invisible" : p.done ? "bg-accent" : "bg-line"}`} />
              <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 text-[11px] font-bold leading-none ${dot}`}>
                {returned ? "↩" : p.done ? "✓" : ""}
              </span>
              <span className={`h-0.5 flex-1 ${i === points.length - 1 ? "invisible" : points[i + 1].done ? "bg-accent" : "bg-line"}`} />
            </div>
            <div className="mt-1.5 px-1 text-center">
              <p className={`text-sm font-medium ${p.done ? "" : "text-muted"} ${returned ? "text-warn" : ""}`}>
                {p.label}
                <span className="sr-only">{p.done ? ", done" : ", not done"}</span>
              </p>
              {p.who && <p className="truncate text-xs text-muted">{p.who}</p>}
              {p.when && <p className="text-xs text-muted">{p.when}</p>}
            </div>
            {p.below && <div className="mt-2 px-1">{p.below}</div>}
          </li>
        );
      })}
    </ol>
  );
}
