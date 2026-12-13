// The rules about who may do what, and the 30-day clock. Pure functions with
// no imports at run time, so they can be tested directly with `npm test`.
import type { Deviation, Person } from "./site/types";

export type Seat = "investigator" | "qa";

export const SEAT_LABEL: Record<Seat, string> = {
  investigator: "Investigator",
  qa: "QA approver",
};

// The author of an investigation can never approve it, whatever seat they
// are in. Approval also needs a member of the quality unit and an
// investigation that has been submitted.
export function approvalBlock(deviation: Deviation, person: Person): string | null {
  if (person.id === deviation.owner) return "You wrote this investigation, so you cannot approve it.";
  if (person.department !== "quality") return "Only a member of the quality unit can approve an investigation.";
  if (deviation.state !== "Awaiting QA approval") return "This investigation has not been submitted for QA approval.";
  return null;
}

// Only the investigator who owns it may write an investigation, and only
// until it is submitted.
export function canWrite(deviation: Deviation, seat: Seat, person: Person): boolean {
  return (
    seat === "investigator" &&
    person.id === deviation.owner &&
    deviation.state !== "Awaiting QA approval" &&
    deviation.state !== "Closed"
  );
}

export const CLOCK_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export type Clock = {
  day: number; // day 1 is the day the deviation was raised
  daysLeft: number; // negative when overdue
  status: "on_track" | "due_soon" | "overdue" | "closed";
  closedInDays: number | null;
};

// The calendar date where the server runs, so "today" does not flip at UTC midnight.
const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayNumber = (iso: string) => Math.floor(Date.parse(iso.slice(0, 10)) / DAY);

export function clockFor(deviation: Pick<Deviation, "raised_at" | "closed_at">, today: Date): Clock {
  const raised = dayNumber(deviation.raised_at);
  if (deviation.closed_at) {
    const taken = dayNumber(deviation.closed_at) - raised;
    return { day: taken + 1, daysLeft: CLOCK_DAYS - taken, status: "closed", closedInDays: taken };
  }
  const elapsed = dayNumber(localDate(today)) - raised;
  const daysLeft = CLOCK_DAYS - elapsed;
  const status = daysLeft < 0 ? "overdue" : daysLeft <= 7 ? "due_soon" : "on_track";
  return { day: elapsed + 1, daysLeft, status, closedInDays: null };
}
