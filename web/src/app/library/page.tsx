import Link from "next/link";
import { StatusPill } from "@/components/badges";
import { capaDecisions } from "@/lib/capa";
import { formatDate } from "@/lib/format";
import { allLinks, recurringGroups } from "@/lib/related";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";
import { sentences, statusOf, stepsFor } from "@/lib/steps";

export const dynamic = "force-dynamic";

const firstSentence = (text: string | null) => sentences(text ?? "")[0] ?? "";

// Every deviation, newest first, laid out for an inspector.
export default async function Library({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ q = "" }, , site, links, decisions] = await Promise.all([searchParams, requireSession(), getSite(), allLinks(), capaDecisions()]);
  const name = (id: string | null) => site.people.find((p) => p.id === id)?.name ?? null;
  const groupKey = new Map<string, string>();
  for (const g of recurringGroups(site, links)) for (const d of g) groupKey.set(d.id, `group:${g[0].id}`);

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = site.deviations
    .map((d) => {
      const steps = stepsFor(d);
      const opened = [decisions.get(groupKey.get(d.id) ?? ""), decisions.get(`deviation:${d.id}`)].find((x) => x?.decision === "opened");
      const capa = d.capa ? d.capa.id : opened ? `Opened by ${name(opened.manager) ?? opened.manager}` : d.capa_recommended ? "Recommended" : null;
      const haystack = [d.id, d.title, d.description, steps.cause.cause_type, steps.cause.note, steps.correction.note, d.batch_id, d.equipment_id, name(d.owner), name(d.approver), capa]
        .join(" ")
        .toLowerCase();
      return { d, steps, capa, haystack };
    })
    .filter((r) => terms.every((t) => r.haystack.includes(t)))
    .sort((a, b) => b.d.raised_at.localeCompare(a.d.raised_at));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Library</h1>
          <p className="text-muted">Every deviation with its documents, actions and approvals. Each row opens one printable record.</p>
        </div>
        <form className="flex items-center gap-2" role="search">
          <label>
            <span className="sr-only">Search the library</span>
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search by ID, words, batch, equipment, person"
              className="w-80 rounded-md border border-line bg-surface px-3 py-1.5 text-sm placeholder:text-muted/70"
            />
          </label>
          <button type="submit" className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-surface hover:bg-ink/85">
            Search
          </button>
          {q && (
            <Link href="/library" className="text-sm text-accent underline-offset-2 hover:underline">
              Clear
            </Link>
          )}
        </form>
      </div>
      <p className="mt-3 text-sm text-muted">
        {rows.length} of {site.deviations.length} deviations{q ? ` match “${q}”` : ""}, newest first.
      </p>
      <div className="mt-2 overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Deviation</th>
              <th className="px-3 py-2 font-medium">Raised</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Cause</th>
              <th className="px-3 py-2 font-medium">Action taken</th>
              <th className="px-3 py-2 font-medium">CAPA</th>
              <th className="px-3 py-2 font-medium">Approved by</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(({ d, steps, capa }) => (
              <tr key={d.id} className="align-top hover:bg-paper/60">
                <td className="px-4 py-2">
                  <Link href={`/library/${d.id}`} className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                    {d.id}
                  </Link>
                  <span className="block max-w-xs">{d.title}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-2">{formatDate(d.raised_at)}</td>
                <td className="px-3 py-2">
                  <StatusPill status={statusOf(d)} />
                </td>
                <td className="px-3 py-2">{steps.cause.cause_type ?? <span className="text-muted">Not recorded</span>}</td>
                <td className="max-w-sm px-3 py-2">{firstSentence(steps.correction.note) || <span className="text-muted">None yet</span>}</td>
                <td className="whitespace-nowrap px-3 py-2">{capa ?? <span className="text-muted">None</span>}</td>
                <td className="whitespace-nowrap px-3 py-2">{(d.state === "Closed" && name(d.approver)) || <span className="text-muted">Not yet</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
