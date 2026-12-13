import type { Classification, DeviationState } from "./site/types";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

// Site dates are calendar dates, read as UTC so they never shift a day. A
// moment something happened in Trace is shown in the server's own time zone.
const momentFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const formatDate = (iso: string | Date) =>
  iso instanceof Date ? momentFormat.format(iso) : dateFormat.format(new Date(iso));
export const formatDateTime = (iso: string | Date) => timeFormat.format(new Date(iso));

export const STATE_LABEL: Record<DeviationState, string> = {
  open: "Open",
  investigating: "Investigating",
  challenged: "Challenged",
  awaiting_qa_approval: "Awaiting QA approval",
  closed: "Closed",
};

export const CLASSIFICATION_LABEL: Record<Classification, string> = {
  minor: "Minor",
  major: "Major",
  critical: "Critical",
};

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
