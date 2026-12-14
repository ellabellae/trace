import { CLOCK_DAYS, type Clock } from "@/lib/rules";
import { DAYS_SOON, type Priority, type PriorityLevel } from "@/lib/priority";
import type { Status } from "@/lib/stages";

// Status is a mark and plain text; only priority is a filled badge. Each
// status has its own mark and colour, so it reads without the words: a hollow
// ring (nobody yet), a blue dot (being worked on), an amber chip with a return
// arrow (back with the owner), a half-filled ring (with QA), a green dot (done).
const STATUS_MARK: Record<Status, string> = {
  Unassigned: "border border-muted",
  Investigating: "bg-accent",
  "Returned by QA": "",
  "Awaiting QA approval": "border border-ink bg-[linear-gradient(90deg,var(--color-ink)_50%,transparent_50%)]",
  Closed: "bg-ok",
};

export function StatusPill({ status, dotOnly = false }: { status: Status; dotOnly?: boolean }) {
  const returned = status === "Returned by QA";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs ${returned ? "rounded bg-warn-soft px-1.5 font-medium text-warn" : ""}`}>
      {returned ? <span aria-hidden>↩</span> : <span className={`size-2 shrink-0 rounded-full ${STATUS_MARK[status]}`} aria-hidden />}
      {dotOnly ? <span className="sr-only">{status}</span> : status}
    </span>
  );
}

export const PRIORITY_STYLE: Record<PriorityLevel, string> = {
  High: "bg-danger text-surface",
  Medium: "bg-warn-soft text-warn",
  Low: "bg-paper text-muted",
};

// The priority, with the reasons behind it on hover or keyboard focus.
export function PriorityPill({ priority, align = "left" }: { priority: Priority; align?: "left" | "right" }) {
  return (
    <span className="group relative inline-block">
      <span
        tabIndex={0}
        className={`inline-block cursor-help whitespace-nowrap rounded px-1.5 text-xs font-medium ${PRIORITY_STYLE[priority.level]}`}
      >
        {priority.level}
      </span>
      <span
        role="tooltip"
        className={`pointer-events-none absolute top-full z-20 mt-1 hidden w-64 rounded-md border border-line bg-surface p-2.5 text-left text-xs font-normal text-ink shadow-md group-focus-within:block group-hover:block ${align === "right" ? "right-0" : "left-0"}`}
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
  // Red is for overdue only; a clock running short is amber.
  const soon = clock.daysLeft <= DAYS_SOON;
  const bar = over ? "bg-danger" : soon ? "bg-warn" : "bg-accent";
  const words = over ? "text-danger" : soon ? "text-warn" : "text-muted";
  return (
    <span className="flex items-center gap-2" title={`Day ${clock.day} of the ${CLOCK_DAYS} days allowed to close a deviation`}>
      <span className={`block h-1 w-20 overflow-hidden rounded-full ${over ? "bg-danger" : "bg-line"}`} aria-hidden>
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
    <span className="whitespace-nowrap rounded border border-dashed border-muted/60 px-1.5 text-xs text-muted">
      simulated connection
    </span>
  );
}
