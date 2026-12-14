import Link from "next/link";
import { SubmitButton } from "./submit-button";
import type { Deviation, Site, Stages } from "@/lib/site/types";
import { stagesFor } from "@/lib/stages";
import { traceSeries, type SeriesPoint } from "@/lib/trace";

// The Trace result as a link diagram, in the record map's box and line
// styles: each deviation of this recurring problem, the batch it was raised
// on, and the one thing those batches have in common. The boxes and values
// come from the site's records (trace_series in db/retrieval.sql); only the
// choice of column and the deviations filed separately come from the model.

const BOX = "block min-w-0 rounded-md border px-3 py-2";
const PLAIN = "border-line bg-surface hover:bg-paper";
const LINE = { stroke: "var(--color-muted)", strokeOpacity: 0.45, strokeWidth: 1, vectorEffect: "non-scaling-stroke" as const };
const deviationHref = (d: Deviation) => (d.state === "Closed" ? `/library/${d.id}` : `/deviations/${d.id}`);
const batchHref = (batch: string, from: string) => `/records/sap/${batch}?from=${from}`;
const monthYear = (at: string) => new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(at));
const isNumber = (v: string) => v.trim() !== "" && Number.isFinite(Number(v));

// Readings over time: a dot per batch, with the limits as dashed lines.
// Affected batches are ringed; a reading outside its limits is amber.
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
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 block w-full max-w-xl" role="img">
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

export async function TraceDiagram({
  site,
  deviation,
  trace,
  earlier,
  addToGroup,
}: {
  site: Site;
  deviation: Deviation;
  trace: NonNullable<Stages["trace"]>;
  earlier: Deviation[]; // the earlier deviations in this one's group
  addToGroup?: (formData: FormData) => Promise<void>; // given only to the operator working the investigation
}) {
  const id = deviation.id;
  const column = trace.column ?? "";
  const series = column ? await traceSeries(id, column) : [];
  const drawn = series.some((p) => p.value !== null); // a column that matched nothing draws no third box
  const numeric = drawn && series.every((p) => p.value === null || isNumber(p.value));
  const point = (batch: string | null) => series.find((p) => p.batch_id === batch) ?? null;

  // Rows: the earlier deviations oldest first, this one, then any filed separately.
  const grouped = [...earlier].sort((a, b) => a.raised_at.localeCompare(b.raised_at));
  const separate = (trace.filed_separately ?? []).flatMap((other) => site.deviations.find((d) => d.id === other && d.id !== id && !grouped.some((g) => g.id === d.id)) ?? []);
  const rows = [...grouped.map((d) => ({ d, kind: "earlier" as const })), { d: deviation, kind: "this" as const }, ...separate.map((d) => ({ d, kind: "separate" as const }))];
  const centre = (i: number) => ((i + 0.5) / rows.length) * 100;

  // The third box: what the batches of this group share.
  const affected = series.filter((p) => p.affected && p.value !== null);
  const shared = !numeric && affected.length > 0 && affected.every((p) => p.value === affected[0].value) ? affected[0].value : null;
  const low = series.find((p) => p.low !== null)?.low ?? null;
  const high = series.find((p) => p.high !== null)?.high ?? null;
  const limit = low !== null && high !== null ? `${low} to ${high}` : high !== null ? `≤ ${high}` : low !== null ? `≥ ${low}` : null;

  return (
    <section className="border-t border-line pt-4">
      <h2 className="text-base font-semibold">Trace</h2>
      <div className={`mt-3 grid items-stretch ${drawn ? "grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)_4rem_minmax(0,1fr)]" : "grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] max-w-2xl"}`} style={{ gridAutoRows: "1fr" }}>
        {rows.map(({ d, kind }, i) => {
          const p = point(d.batch_id);
          const cause = stagesFor(d).cause ?? undefined; // shown on hover
          const lines = (
            <>
              <span className={`block font-mono text-sm font-semibold ${kind === "separate" ? "text-accent underline-offset-2 group-hover:underline" : ""}`}>{d.id}</span>
              <span className="block text-xs text-muted">{monthYear(d.raised_at)}</span>
              <span className="block text-sm">{kind === "this" ? "this deviation" : (d.stated_root_cause_category ?? "No cause recorded")}</span>
            </>
          );
          return [
            <div key={d.id} className="py-1.5" style={{ gridColumn: 1, gridRow: i + 1 }}>
              {kind === "separate" ? (
                <div className={`${BOX} flex h-full flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-dashed border-muted/70 bg-surface`}>
                  <Link href={deviationHref(d)} className="group block">
                    {lines}
                  </Link>
                  {addToGroup && (
                    <form action={addToGroup}>
                      <input type="hidden" name="deviation_id" value={id} />
                      <input type="hidden" name="other_id" value={d.id} />
                      <SubmitButton kind="plain">Add to this group</SubmitButton>
                    </form>
                  )}
                </div>
              ) : (
                <Link href={deviationHref(d)} title={cause} className={`${BOX} h-full ${kind === "this" ? "border-accent bg-accent-soft" : PLAIN}`}>
                  {lines}
                </Link>
              )}
            </div>,
            d.batch_id && (
              <svg key={`${d.id}-line`} aria-hidden className="h-full w-full" style={{ gridColumn: 2, gridRow: i + 1 }} preserveAspectRatio="none" viewBox="0 0 100 100">
                <line x1="0" y1="50" x2="100" y2="50" {...LINE} strokeDasharray={kind === "separate" ? "4 3" : undefined} />
              </svg>
            ),
            d.batch_id && (
              <div key={`${d.id}-batch`} className="flex items-center py-1.5" style={{ gridColumn: 3, gridRow: i + 1 }}>
                <Link href={batchHref(d.batch_id, id)} className={`${BOX} w-full ${kind === "separate" ? "border-dashed border-muted/70 bg-surface hover:bg-paper" : PLAIN}`}>
                  <span className="block font-mono text-sm font-semibold">{d.batch_id}</span>
                  {p?.value != null && <span className={`block text-sm ${p.out_of_limit ? "font-medium text-warn" : ""}`}>{p.value}</span>}
                </Link>
              </div>
            ),
          ];
        })}
        {drawn && (
          <>
            {/* From each batch of the group to what they share; dashed for one filed separately. */}
            <svg aria-hidden className="h-full w-full" style={{ gridColumn: 4, gridRow: `1 / span ${rows.length}` }} preserveAspectRatio="none" viewBox="0 0 100 100">
              {rows.map(({ d, kind }, i) => {
                const p = point(d.batch_id);
                if (!d.batch_id || !(p?.affected || kind === "separate")) return null;
                return <line key={d.id} x1="0" y1={centre(i)} x2="100" y2="50" {...LINE} strokeDasharray={kind === "separate" ? "4 3" : undefined} />;
              })}
            </svg>
            <div className="flex items-center" style={{ gridColumn: 5, gridRow: `1 / span ${rows.length}` }}>
              <div className={`${BOX} w-full border-ink bg-ink text-surface`}>
                <span className="block text-xs text-surface/80">{column}</span>
                {numeric ? (
                  limit && <span className="block text-sm font-semibold">{limit}</span>
                ) : (
                  shared && (
                    <>
                      <span className="block text-sm font-semibold">{shared}</span>
                      <span className="block text-xs text-surface/80 tabular-nums">
                        {series.filter((p) => p.value === shared).length} of {series.length} batches
                      </span>
                    </>
                  )
                )}
              </div>
            </div>
          </>
        )}
      </div>
      {numeric && <Readings id={id} points={series} />}
    </section>
  );
}
