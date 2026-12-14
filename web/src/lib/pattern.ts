// The line above the QA reviewer's "Occurred before" check: whether similar
// earlier deviations keep closing on the same recorded cause (docs/plan.md).
// A count from the records; no model is involved. Pure, tested with `npm test`.
export type CausePattern = {
  earlier: number;
  months: number;
  top_cause: string | null;
  top_cause_count: number | null;
  causes: Record<string, number>;
  with_capa: number;
  came_back_after_capa: boolean;
  consider_capa: boolean;
  earlier_ids: string[];
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function patternLine(p: CausePattern | null): string | null {
  if (!p || p.earlier === 0) return null;
  const kinds = Object.keys(p.causes).length;
  const top = (p.top_cause ?? "not recorded").toLowerCase();
  const causes =
    p.earlier === 1
      ? `closed as ${top}`
      : kinds === 1
        ? `all closed as ${top}`
        : kinds === p.earlier
          ? "a different cause each time"
          : `closed as ${Object.entries(p.causes)
              .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
              .map(([cause, n]) => `${cause.toLowerCase()} (${n})`)
              .join(", ")}`;
  const capa = p.with_capa === 0 ? "no escalation" : p.came_back_after_capa ? "came back after an escalation" : count(p.with_capa, "escalation", "escalations");
  return `${count(p.earlier, "similar deviation", "similar deviations")} in ${count(p.months, "month", "months")}, ${causes}, ${capa}`;
}

// The same pattern as the short headline of "Prior related deviations".
export function timesBeforeLine(p: CausePattern | null): string | null {
  if (!p || p.earlier === 0) return null;
  const kinds = Object.keys(p.causes).length;
  const top = p.top_cause ?? "No cause recorded";
  const causes =
    p.earlier === 1
      ? top
      : kinds === 1
        ? `${top} each time`
        : kinds === p.earlier
          ? "a different cause each time"
          : Object.entries(p.causes)
              .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
              .map(([cause, n]) => `${cause} (${n})`)
              .join(", ");
  return [p.earlier === 1 ? "Once before" : `${p.earlier} times before`, causes, p.with_capa === 0 ? "no escalation" : `${p.with_capa} escalated`].join(" · ");
}
