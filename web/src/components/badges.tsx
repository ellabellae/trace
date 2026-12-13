import { CLOCK_DAYS, type Clock } from "@/lib/rules";
import { CLASSIFICATION_LABEL, STATE_LABEL } from "@/lib/format";
import type { Classification, DeviationState } from "@/lib/site/types";

const STATE_STYLE: Record<DeviationState, string> = {
  open: "bg-surface text-ink border-ink/30",
  investigating: "bg-accent-soft text-accent border-accent/20",
  challenged: "bg-warn-soft text-warn border-warn/20",
  awaiting_qa_approval: "bg-ink text-surface border-ink",
  closed: "bg-paper text-muted border-line",
};

export function StatePill({ state }: { state: DeviationState }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${STATE_STYLE[state]}`}>
      {STATE_LABEL[state]}
    </span>
  );
}

export function ClassificationText({ value }: { value: Classification | null }) {
  if (!value) return <span className="text-muted">Not yet classified</span>;
  return <span className={value === "minor" ? "" : "font-medium"}>{CLASSIFICATION_LABEL[value]}</span>;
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
