import type { Classification } from "./site/types";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

// Site dates are calendar dates, read as UTC so they never shift a day. A
// moment something happened in Trace is shown in the server's own time zone.
const momentFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const formatDate = (iso: string | Date) =>
  iso instanceof Date ? momentFormat.format(iso) : dateFormat.format(siteTime(iso));
// Site times carry no time zone. Read them as UTC so they show as written.
export const siteTime = (iso: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso.length <= 10 ? `${iso}T00:00:00Z` : `${iso}Z`);
export const formatDateTime = (iso: string) => timeFormat.format(siteTime(iso));

export const CLASSIFICATION_LABEL: Record<Classification, string> = {
  minor: "Minor",
  major: "Major",
  critical: "Critical",
};

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
