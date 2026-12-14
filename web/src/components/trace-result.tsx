import Link from "next/link";
import { SubmitButton } from "./submit-button";
import { UseAsCause } from "./use-as-cause";
import { formatDate } from "@/lib/format";
import type { Deviation, Site, Stages } from "@/lib/site/types";
import { traceSeries, type SeriesPoint } from "@/lib/trace";

const LABEL = "text-xs font-medium text-muted";
const ID = "whitespace-nowrap font-mono text-xs font-medium text-accent underline-offset-2 hover:underline";
const deviationHref = (d: Deviation) => (d.state === "Closed" ? `/library/${d.id}` : `/deviations/${d.id}`);
const batchHref = (batch: string, from: string) => `/records/sap/${batch}?from=${from}`;

// Deviation and batch numbers in Trace's text link to their records.
function withLinks(text: string, id: string, site: Site) {
  return text.split(/(DEV-\d{4}-\d{4}|B\d{2}-\d{4})/).map((part, i) => {
    const deviation = part.startsWith("DEV-") ? site.deviations.find((d) => d.id === part) : null;
    const batch = !deviation && site.batch_records.some((b) => b.id === part);
    const href = deviation ? deviationHref(deviation) : batch ? batchHref(part, id) : null;
    return href ? (
      <Link key={i} href={href} className={ID}>
        {part}
      </Link>
    ) : (
      part
    );
  });
}

// --- The picture: one column of the batch records, every batch in time order ---

// Readings: a dot per batch, with the limits as dashed lines. Affected
// batches are ringed; a reading outside its limits is amber.
function Readings({ id, points }: { id: string; points: SeriesPoint[] }) {
  const W = 480, H = 120, PAD = 8;
  const values = points.flatMap((p) => (p.value === null ? [] : [Number(p.value)]));
  const low = points.find((p) => p.low !== null)?.low ?? null;
  const high = points.find((p) => p.high !== null)?.high ?? null;
  const all = [...values, ...(low === null ? [] : [low]), ...(high === null ? [] : [high])];
  const min = Math.min(...all), max = Math.max(...all);
  const step = (W - 2 * PAD) / points.length;
  const x = (i: number) => PAD + step * (i + 0.5);
  const y = (v: number) => (max === min ? H / 2 : H - PAD - ((v - min) / (max - min)) * (H - 2 * PAD));
  const limit = (v: number | null) => v !== null && <line x1={0} x2={W} y1={y(v)} y2={y(v)} stroke="var(--color-warn)" strokeWidth={1} strokeDasharray="4 3" />;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 block w-full" role="img">
      {limit(low)}
      {limit(high)}
      {points.map((p, i) =>
        p.value === null ? null : (
          <a key={p.batch_id} href={batchHref(p.batch_id, id)}>
            <title>{`${p.batch_id} · ${p.value}`}</title>
            <rect x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent" />
            {p.affected && <circle cx={x(i)} cy={y(Number(p.value))} r={5.5} fill="none" stroke="var(--color-ink)" strokeWidth={1.5} />}
            <circle cx={x(i)} cy={y(Number(p.value))} r={2.5} fill={p.out_of_limit ? "var(--color-warn)" : "var(--color-muted)"} fillOpacity={p.out_of_limit ? 1 : 0.55} />
          </a>
        ),
      )}
    </svg>
  );
}

// Anything else (a supplier, a shift, a person): one row per value, with a
// bar filled to the share of that value's batches that had this deviation.
// Highest share first; past five values, the rest are counted together.
function Shares({ points }: { points: SeriesPoint[] }) {
  const counts = new Map<string, { batches: number; affected: number }>();
  for (const p of points) {
    if (p.value === null) continue;
    const c = counts.get(p.value) ?? { batches: 0, affected: 0 };
    counts.set(p.value, { batches: c.batches + 1, affected: c.affected + (p.affected ? 1 : 0) });
  }
  const all = [...counts.entries()]
    .map(([value, c]) => ({ value, ...c }))
    .sort((x, y) => y.affected / y.batches - x.affected / x.batches || y.batches - x.batches || x.value.localeCompare(y.value));
  const rest = all.length > 5 ? all.slice(4) : [];
  const rows = rest.length
    ? [...all.slice(0, 4), { value: `${rest.length} other values`, batches: rest.reduce((n, r) => n + r.batches, 0), affected: rest.reduce((n, r) => n + r.affected, 0) }]
    : all;
  return (
    <ul className="mt-1.5 space-y-1.5">
      {rows.map((r, i) => (
        <li key={r.value} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-x-3">
          <span className="truncate" title={r.value}>
            {r.value}
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="h-2 min-w-8 flex-1 overflow-hidden rounded-sm bg-line">
              <span className="block h-full bg-accent" style={{ width: `${(r.affected / r.batches) * 100}%` }} />
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted">
              {r.affected} of {r.batches}
              {i === 0 ? " had this deviation" : ""}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

async function Picture({ id, column }: { id: string; column: string }) {
  const points = await traceSeries(id, column);
  const present = points.filter((p) => p.value !== null);
  if (present.length === 0) return null;
  const numeric = present.every((p) => p.value!.trim() !== "" && Number.isFinite(Number(p.value)));
  return (
    <figure>
      <figcaption className={LABEL}>{column}</figcaption>
      {numeric ? <Readings id={id} points={points} /> : <Shares points={points} />}
    </figure>
  );
}

// What the Trace call found across the earlier occurrences: a lead, never a
// cause. The picture and the earlier investigations come from the site's
// records; the operator still writes the cause. actions are the operator's:
// copying the line into the Cause field, and adding a deviation that was
// filed on its own to this one's group.
export async function TraceResult({
  site,
  deviation,
  trace,
  earlier,
  addToGroup,
}: {
  site: Site;
  deviation: Deviation;
  trace: NonNullable<Stages["trace"]>;
  earlier: Deviation[];
  addToGroup?: (formData: FormData) => Promise<void>; // given only to the operator working the investigation
}) {
  if (!trace.found) return <p className="mt-2 text-sm text-muted">Nothing in the records sets these batches apart.</p>;
  const id = deviation.id;
  const evidence = trace.evidence.slice(0, 3);
  // Filed separately: only deviations that exist and are not already in the group.
  const separate = (trace.filed_separately ?? []).flatMap((other) => site.deviations.find((d) => d.id === other && d.id !== id && !earlier.some((e) => e.id === d.id)) ?? []);
  return (
    <div className="mt-3 space-y-3 text-sm">
      <div>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">Trace</span>
          <span className="text-xs text-muted">A lead to check, not a confirmed cause</span>
        </p>
        <p className={`mt-1.5 ${LABEL}`}>In common</p>
        <p className="mt-0.5 font-medium">{withLinks(trace.common_factor, id, site)}</p>
        <p className={`mt-2 ${LABEL}`}>Check next</p>
        <p className="mt-0.5">{withLinks(trace.check_next, id, site)}</p>
      </div>
      {trace.column ? <Picture id={id} column={trace.column} /> : null}
      {earlier.length > 0 && (
        <div>
          <p className={LABEL}>Earlier investigations</p>
          <ul className="mt-1 divide-y divide-line">
            {earlier.map((d) => (
              <li key={d.id} className="flex flex-wrap items-baseline gap-x-3 py-1">
                <Link href={deviationHref(d)} className={ID}>
                  {d.id}
                </Link>
                <span className="text-xs text-muted">{formatDate(d.raised_at)}</span>
                <span className="font-medium">{d.stated_root_cause_category ?? "No cause recorded"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {evidence.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-medium text-accent">Show evidence</summary>
          <ul className="mt-1 space-y-1 text-muted">
            {evidence.map((line) => (
              <li key={line}>{withLinks(line, id, site)}</li>
            ))}
          </ul>
        </details>
      )}
      {addToGroup && <UseAsCause text={trace.common_factor} />}
      {separate.length > 0 && (
        <div>
          <p className={LABEL}>Filed separately</p>
          <ul className="mt-1 divide-y divide-line">
            {separate.map((d) => (
              <li key={d.id} className="flex items-baseline gap-x-3 py-1">
                <Link href={deviationHref(d)} className={ID}>
                  {d.id}
                </Link>
                <span className="min-w-0 flex-1">{d.title}</span>
                {addToGroup && (
                  <form action={addToGroup}>
                    <input type="hidden" name="deviation_id" value={id} />
                    <input type="hidden" name="other_id" value={d.id} />
                    <SubmitButton kind="plain">Add to this group</SubmitButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
