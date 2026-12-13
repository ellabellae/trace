// The rules about who may do what, and the 30-day clock. Pure functions with
// no imports at run time, so they can be tested directly with `npm test`.
import type { Deviation, Person } from "./site/types";

// What a person does in Trace follows from their job at the site. People
// with any other job (operators, analysts, technicians) are named in records
// but do not use Trace.
export type Role = "investigator" | "qa" | "manager";

export const ROLE_LABEL: Record<Role, string> = {
  investigator: "Investigator",
  qa: "QA approver",
  manager: "Manager",
};

const ROLE_FOR_JOB: Record<string, Role> = {
  "Operations engineer": "investigator",
  "QA specialist": "qa",
  // The simulated site has no manager job. Shift supervisors are the people
  // who run the line, so they stand in as the managers who decide on CAPAs.
  "Shift supervisor": "manager",
};

export const roleOf = (person: Pick<Person, "role">): Role | null => ROLE_FOR_JOB[person.role] ?? null;

const open = (d: Pick<Deviation, "state">) => d.state !== "Awaiting QA approval" && d.state !== "Closed";

// Investigators and QA approvers can take a deviation nobody owns.
export function canAssign(deviation: Deviation, person: Person): boolean {
  const role = roleOf(person);
  return !deviation.owner && open(deviation) && (role === "investigator" || role === "qa");
}

// Only its owner works the steps of an investigation, and only until it is
// sent for QA approval.
export function canWork(deviation: Deviation, person: Person): boolean {
  const role = roleOf(person);
  return person.id === deviation.owner && open(deviation) && (role === "investigator" || role === "qa");
}

// The owner of an investigation can never approve it. Approval also needs a
// QA approver and an investigation that has been sent for approval.
export function approvalBlock(deviation: Deviation, person: Person): string | null {
  if (person.id === deviation.owner) return "You own this investigation, so you cannot approve it.";
  if (roleOf(person) !== "qa") return "Only a QA approver can approve or return an investigation.";
  if (deviation.state !== "Awaiting QA approval") return "This investigation has not been sent for QA approval.";
  return null;
}

// Investigators recommend a CAPA; managers decide.
export const canDecideCapa = (person: Person): boolean => roleOf(person) === "manager";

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
