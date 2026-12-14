import Link from "next/link";
import { StatusPill } from "@/components/badges";
import { formatDate } from "@/lib/format";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";
import { sentences, stagesFor, statusOf } from "@/lib/stages";

export const dynamic = "force-dynamic";

// Every deviation, newest first.
export default async function Library({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ q = "" }, , site] = await Promise.all([searchParams, requireSession(), getSite()]);
  const name = (id: string | null) => site.people.find((p) => p.id === id)?.name ?? null;

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = site.deviations
    .map((d) => {
      const stages = stagesFor(d);
      const haystack = [d.id, d.title, d.description, d.stated_root_cause_category, stages.investigated?.text, d.batch_id, d.equipment_id, name(d.owner), name(d.approver), d.capa?.id]
        .join(" ")
        .toLowerCase();
      return { d, stages, haystack };
    })
    .filter((r) => terms.every((t) => r.haystack.includes(t)))
    .sort((a, b) => b.d.raised_at.localeCompare(a.d.raised_at));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">
          Library{" "}
          <span className="text-base font-normal text-muted">
            {rows.length === site.deviations.length ? rows.length : `${rows.length} of ${site.deviations.length}`}
          </span>
        </h1>
        <form className="flex items-center gap-2" role="search">
          <label>
            <span className="sr-only">Search</span>
            <input type="search" name="q" defaultValue={q} placeholder="ID, words, batch, equipment, person" className="w-80 rounded border border-line bg-surface px-2.5 py-1 text-sm placeholder:text-muted/70" />
          </label>
          <button type="submit" className="rounded bg-accent px-3 py-1 text-sm font-medium text-surface hover:bg-accent/90">
            Search
          </button>
          {q && (
            <Link href="/library" className="text-sm text-accent underline-offset-2 hover:underline">
              Clear
            </Link>
          )}
        </form>
      </div>
      <div className="mt-4 overflow-x-auto border-t border-line">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="py-1.5 pr-3 font-medium">Deviation</th>
              <th className="px-3 py-1.5 font-medium">Raised</th>
              <th className="px-3 py-1.5 font-medium">Status</th>
              <th className="px-3 py-1.5 font-medium">Cause</th>
              <th className="px-3 py-1.5 font-medium">Action taken</th>
              <th className="px-3 py-1.5 font-medium">Escalation</th>
              <th className="px-3 py-1.5 font-medium">Approved by</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(({ d, stages }) => (
              <tr key={d.id} className="align-top hover:bg-paper">
                <td className="py-1.5 pr-3">
                  <Link href={`/library/${d.id}`} className="font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
                    {d.id}
                  </Link>
                  <span className="block max-w-xs">{d.title}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-1.5">{formatDate(d.raised_at)}</td>
                <td className="px-3 py-1.5">
                  <StatusPill status={statusOf(d)} />
                </td>
                <td className="px-3 py-1.5">{d.stated_root_cause_category ?? stages.cause ?? <span className="text-muted">None</span>}</td>
                <td className="max-w-sm px-3 py-1.5">{sentences(stages.correction ?? "")[0] ?? <span className="text-muted">None</span>}</td>
                <td className="whitespace-nowrap px-3 py-1.5">{d.capa ? `Escalated · ${d.capa.id}` : <span className="text-muted">None</span>}</td>
                <td className="whitespace-nowrap px-3 py-1.5">{(d.state === "Closed" && name(d.approver)) || <span className="text-muted">None</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
