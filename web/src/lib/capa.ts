import "server-only";
import { db } from "./db";
import { allLinks, recurringGroups } from "./related";
import type { Capa, Deviation, Site } from "./site/types";
import { stepsFor } from "./steps";

// The CAPA management tab: the problems a manager should decide on, ranked.
// Two sources: deviations whose investigator recommended a CAPA, and groups
// of related deviations Trace detects itself that have no CAPA, or have one
// after which the problem came back.

export type Exposure = {
  letters: number; // distinct warning letters with a finding close in meaning
  findings: number;
  topRule: string | null; // the rule those findings cite most
  topRuleCitations: number | null; // times FDA cited that rule on inspections in FY2025
  closest: { firm: string; whatFailed: string; url: string } | null;
};

export type Decision = { decision: "opened" | "declined"; reason: string | null; manager: string; decided_at: Date };

export type Problem = {
  key: string;
  title: string;
  deviations: Deviation[]; // oldest first
  recommended: { deviation: Deviation; reason: string | null }[];
  detected: boolean;
  batches: string[]; // batches the deviations were raised against
  failedCapa: { capa: Capa; deviation: Deviation; cameBack: Deviation[] } | null;
  causes: { type: string; count: number }[];
  personCauses: number;
  exposure: Exposure;
  trend: { month: string; count: number }[]; // the last twelve months
  points: { batches: number; recurrence: number; cause: number; fda: number; total: number };
  decision: Decision | null;
};

// The rank is a sum of visible points, 0 to 3 per input (2 for cause type).
// The cut-offs are defaults, not validated.
const band = (value: number, cuts: [number, number, number]) => cuts.filter((c) => value >= c).length;
export const POINT_RULES = {
  batches: "1 point for one or two batches, 2 for three or four, 3 for five or more",
  recurrence: "1 point for two deviations, 2 for three, 3 for four or more or when a CAPA did not stop it",
  cause: "2 points when two or more were closed on a person cause",
  fda: "1 point for one to nine warning letters, 2 for ten to twenty-nine, 3 for thirty or more",
};

const PERSON_CAUSE = "Operator error";

function describe(key: string, deviations: Deviation[], site: Site): Omit<Problem, "exposure" | "decision" | "points" | "detected" | "recommended"> {
  const latest = deviations[deviations.length - 1];
  const withCapa = deviations.filter((d) => d.capa).sort((a, b) => a.capa!.opened_on.localeCompare(b.capa!.opened_on))[0];
  const cameBack = withCapa ? deviations.filter((d) => d.raised_at.slice(0, 10) > withCapa.capa!.opened_on) : [];
  const counts = new Map<string, number>();
  for (const d of deviations) {
    const type = stepsFor(d).cause.cause_type;
    if (type) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  const months: { month: string; count: number }[] = [];
  const end = site.deviations.reduce((max, d) => (d.raised_at > max ? d.raised_at : max), "").slice(0, 7);
  let [year, month] = end.split("-").map(Number);
  for (let i = 0; i < 12; i++) {
    const m = `${year}-${String(month).padStart(2, "0")}`;
    months.unshift({ month: m, count: deviations.filter((d) => d.raised_at.startsWith(m)).length });
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return {
    key,
    title: latest.title ?? latest.description.slice(0, 80),
    deviations,
    batches: [...new Set(deviations.flatMap((d) => d.batch_id ?? []))],
    failedCapa: withCapa && cameBack.length ? { capa: withCapa.capa!, deviation: withCapa, cameBack } : null,
    causes: [...counts].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    personCauses: counts.get(PERSON_CAUSE) ?? 0,
    trend: months,
  };
}

// FDA exposure never changes while the app runs, so each answer is kept.
const kept = globalThis as unknown as { traceExposure?: Map<string, Exposure> };

async function exposureFor(deviationIds: string[]): Promise<Map<string, Exposure>> {
  const cache = (kept.traceExposure ??= new Map());
  const missing = deviationIds.filter((id) => !cache.has(id));
  if (missing.length) {
    const rows = await db()<
      { id: string; letters: number; findings: number; top_rule: string | null; citations: number | null; firm: string | null; what_failed: string | null; url: string | null }[]
    >`
      select d.id, e.letters, e.findings, e.top_rule,
             (select sum(c.frequency)::int from citation_counts c where c.fiscal_year = 2025 and c.rule = e.top_rule) as citations,
             l.firm, f.what_failed, l.url
      from deviations d
      cross join lateral fda_exposure(d.embedding) e
      left join findings f on f.id = e.closest_finding
      left join letters l on l.id = f.letter_id
      where d.id = any(${missing}::text[])`;
    for (const r of rows) {
      cache.set(r.id, {
        letters: r.letters,
        findings: r.findings,
        topRule: r.top_rule,
        topRuleCitations: r.citations,
        closest: r.firm && r.what_failed && r.url ? { firm: r.firm, whatFailed: r.what_failed, url: r.url } : null,
      });
    }
  }
  return cache;
}

const NO_EXPOSURE: Exposure = { letters: 0, findings: 0, topRule: null, topRuleCitations: null, closest: null };

export async function capaProblems(site: Site): Promise<Problem[]> {
  const [links, decisions] = await Promise.all([
    allLinks(),
    db()<(Decision & { problem: string })[]>`
      select distinct on (problem) problem, decision, reason, manager, decided_at
      from capa_decisions order by problem, decided_at desc`,
  ]);
  const groups = recurringGroups(site, links);
  const groupOf = new Map<string, Deviation[]>();
  for (const g of groups) for (const d of g) groupOf.set(d.id, g);

  const drafts = new Map<string, { deviations: Deviation[]; recommended: Problem["recommended"]; detected: boolean }>();
  for (const g of groups) drafts.set(`group:${g[0].id}`, { deviations: g, recommended: [], detected: true });
  for (const d of site.deviations.filter((d) => d.capa_recommended)) {
    const g = groupOf.get(d.id);
    const key = g ? `group:${g[0].id}` : `deviation:${d.id}`;
    if (!drafts.has(key)) drafts.set(key, { deviations: [d], recommended: [], detected: false });
    drafts.get(key)!.recommended.push({ deviation: d, reason: d.capa_reason });
  }

  const described = [...drafts].map(([key, draft]) => ({ ...draft, ...describe(key, draft.deviations, site) }));
  // A detected group belongs here only if it has no CAPA, or its CAPA did not
  // stop the problem. A recommendation always belongs here.
  const listed = described.filter((p) => p.recommended.length || !p.deviations.some((d) => d.capa) || p.failedCapa);
  const exposure = await exposureFor(listed.map((p) => p.deviations[p.deviations.length - 1].id));
  const decided = new Map(decisions.map((d) => [d.problem, d]));

  return listed
    .map((p) => {
      const e = exposure.get(p.deviations[p.deviations.length - 1].id) ?? NO_EXPOSURE;
      const points = {
        batches: band(p.batches.length, [1, 3, 5]),
        recurrence: p.failedCapa ? 3 : band(p.deviations.length, [2, 3, 4]),
        cause: p.personCauses >= 2 ? 2 : 0,
        fda: band(e.letters, [1, 10, 30]),
      };
      const d = decided.get(p.key);
      return {
        ...p,
        exposure: e,
        points: { ...points, total: points.batches + points.recurrence + points.cause + points.fda },
        decision: d ? { decision: d.decision, reason: d.reason, manager: d.manager, decided_at: d.decided_at } : null,
      };
    })
    .sort((a, b) => b.points.total - a.points.total || b.deviations.length - a.deviations.length || a.key.localeCompare(b.key));
}

export async function recordCapaDecision(problem: string, decision: "opened" | "declined", reason: string | null, manager: string) {
  await db()`insert into capa_decisions (problem, decision, reason, manager) values (${problem}, ${decision}, ${reason}, ${manager})`;
}

// The decision on the problem a deviation belongs to, for the Library.
export async function capaDecisions(): Promise<Map<string, Decision>> {
  const rows = await db()<(Decision & { problem: string })[]>`
    select distinct on (problem) problem, decision, reason, manager, decided_at
    from capa_decisions order by problem, decided_at desc`;
  return new Map(rows.map((r) => [r.problem, r]));
}
