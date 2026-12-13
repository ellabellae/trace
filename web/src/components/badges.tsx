import { CLOCK_DAYS, type Clock } from "@/lib/rules";
import { DAYS_SOON, DAYS_URGENT, type Priority, type PriorityLevel } from "@/lib/priority";
import type { Status } from "@/lib/stages";

const STATUS_STYLE: Record<Status, string> = {
  Unassigned: "bg-surface text-ink border-ink/40 border-dashed",
  Investigating: "bg-accent-soft text-accent border-accent/20",
  "Returned by QA": "bg-warn-soft text-warn border-warn/40",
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

// Time left on the 30-day clock: a bar that is full at 30 days and empties as
// the clock runs down, coloured by urgency, with the number of days beside it.
export function ClockBar({ clock }: { clock: Clock }) {
  if (clock.status === "closed") {
    return <span className="text-sm text-muted">Closed in {clock.closedInDays} days</span>;
  }
  const over = clock.daysLeft < 0;
  const left = Math.min(100, Math.max(0, (clock.daysLeft / CLOCK_DAYS) * 100));
  const urgent = clock.daysLeft <= DAYS_URGENT;
  const soon = clock.daysLeft <= DAYS_SOON;
  const bar = urgent ? "bg-danger" : soon ? "bg-warn" : "bg-accent";
  const words = urgent ? "text-danger" : soon ? "text-warn" : "text-ink";
  return (
    <span className="flex items-center gap-2" title={`Day ${clock.day} of the ${CLOCK_DAYS} days allowed to close a deviation`}>
      <span className={`block h-1.5 w-24 overflow-hidden rounded-full ${over ? "bg-danger/25" : "bg-line"}`} aria-hidden>
        <span className={`block h-full rounded-full ${bar}`} style={{ width: `${left}%` }} />
      </span>
      <span className={`whitespace-nowrap text-xs font-medium tabular-nums ${words}`}>
        {over ? `${-clock.daysLeft} days overdue` : clock.daysLeft === 1 ? "1 day left" : `${clock.daysLeft} days left`}
      </span>
    </span>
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
