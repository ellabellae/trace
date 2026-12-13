// The rules about who may do what, and the 30-day clock. Pure functions with
// no imports at run time, so they can be tested directly with `npm test`.
import type { Deviation, Person } from "./site/types";

// Two roles. "Operator" is the label on screen for the investigator: the
// person who works a deviation. The role follows from the person's job at
// the site; people with any other job are named in records but do not sign in.
export type Role = "investigator" | "qa";

export const ROLE_LABEL: Record<Role, string> = {
  investigator: "Operator",
  qa: "QA reviewer",
};

const ROLE_FOR_JOB: Record<string, Role> = {
  "Operations engineer": "investigator",
  "QA specialist": "qa",
};

export const roleOf = (person: Pick<Person, "role">): Role | null => ROLE_FOR_JOB[person.role] ?? null;

const open = (d: Pick<Deviation, "state">) => d.state !== "Awaiting QA approval" && d.state !== "Closed";

// An operator can take a deviation nobody owns.
export function canAssign(deviation: Deviation, person: Person): boolean {
  return !deviation.owner && open(deviation) && roleOf(person) === "investigator";
}

// Only its owner works a deviation, and only until it is with QA.
export function canWork(deviation: Deviation, person: Person): boolean {
  return person.id === deviation.owner && open(deviation) && roleOf(person) === "investigator";
}

// The owner of an investigation can never approve it. Approval also needs a
// QA reviewer and an investigation that is awaiting QA approval.
export function approvalBlock(deviation: Deviation, person: Person): string | null {
  if (person.id === deviation.owner) return "You own this investigation, so you cannot approve it.";
  if (roleOf(person) !== "qa") return "Only a QA reviewer can approve or return an investigation.";
  if (deviation.state !== "Awaiting QA approval") return "This investigation is not awaiting QA approval.";
  return null;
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
