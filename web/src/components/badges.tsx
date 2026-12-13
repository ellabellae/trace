import { CLOCK_DAYS, type Clock } from "@/lib/rules";
import type { Priority, PriorityLevel } from "@/lib/priority";
import type { Status } from "@/lib/steps";

const STATUS_STYLE: Record<Status, string> = {
  Unassigned: "bg-surface text-ink border-ink/40 border-dashed",
  Investigating: "bg-accent-soft text-accent border-accent/20",
  "Awaiting QA approval": "bg-ink text-surface border-ink",
  Closed: "bg-paper text-muted border-line",
};

export function StatusPill({ status }: { status: Status }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>
      {status}
    </span>
  );
}

const PRIORITY_STYLE: Record<PriorityLevel, string> = {
  High: "bg-danger text-surface border-danger",
  Medium: "bg-warn-soft text-warn border-warn/40",
  Low: "bg-paper text-muted border-line",
};

// The priority, with the reasons behind it on hover or keyboard focus.
export function PriorityPill({ priority, align = "left" }: { priority: Priority; align?: "left" | "right" }) {
  return (
    <span className="group relative inline-block">
      <span
        tabIndex={0}
        className={`inline-block cursor-help whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${PRIORITY_STYLE[priority.level]}`}
      >
        {priority.level}
      </span>
      <span
        role="tooltip"
        className={`pointer-events-none absolute top-full z-20 mt-1 hidden w-64 rounded-lg border border-line bg-surface p-3 text-left text-xs font-normal text-ink shadow-lg group-focus-within:block group-hover:block ${align === "right" ? "right-0" : "left-0"}`}
      >
        <span className="block font-semibold">Why {priority.level}</span>
        {priority.reasons.map((r) => (
          <span key={r} className="mt-1 block">
            {r}
          </span>
        ))}
      </span>
    </span>
  );
}

// The 30-day clock: a bar that fills as the days pass, and the days left in words.
export function ClockBar({ clock }: { clock: Clock }) {
  if (clock.status === "closed") {
    return <span className="text-sm text-muted">Closed in {clock.closedInDays} days</span>;
  }
  const filled = Math.min(100, Math.max(4, (Math.min(clock.day, CLOCK_DAYS) / CLOCK_DAYS) * 100));
  const tone =
    clock.status === "overdue" ? "bg-danger" : clock.status === "due_soon" ? "bg-warn" : "bg-accent";
  const text =
    clock.status === "overdue"
      ? `${-clock.daysLeft} days overdue`
      : clock.daysLeft === 0
        ? "Due today"
        : `${clock.daysLeft} days left`;
  return (
    <div className="w-36">
      <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${filled}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-xs">
        <span className={clock.status === "overdue" ? "font-medium text-danger" : clock.status === "due_soon" ? "font-medium text-warn" : ""}>
          {text}
        </span>
        <span className="text-muted">
          day {clock.day} of {CLOCK_DAYS}
        </span>
      </div>
    </div>
  );
}

// Every record gathered from a source system carries this label.
export function SimulatedConnection() {
  return (
    <span className="whitespace-nowrap rounded border border-dashed border-muted/60 px-1.5 py-0.5 text-[11px] text-muted">
      simulated connection
    </span>
  );
}
