import Link from "next/link";
import { ClassificationText, ClockBar, StatePill } from "@/components/badges";
import { formatDate, plural } from "@/lib/format";
import { approvalBlock, clockFor } from "@/lib/rules";
import { currentSeat } from "@/lib/seat";
import { getSite, siteToday } from "@/lib/site";
import type { Deviation, Site } from "@/lib/site/types";

export const dynamic = "force-dynamic";

export default async function QueuePage() {
  const [{ seat, person }, site] = await Promise.all([currentSeat(), getSite()]);
  const today = siteToday();

  if (seat === "qa") {
    const submitted = site.deviations.filter((d) => d.state === "Awaiting QA approval");
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Investigations awaiting QA approval</h1>
        <p className="mt-1 max-w-2xl text-muted">
          {plural(submitted.length, "investigation")} submitted. Classifying, approving and returning are built next;
          for now this seat can read each one and see whether it may approve it.
        </p>
        <Table site={site} rows={submitted} today={today} approvalFor={(d) => approvalBlock(d, person)} />
      </>
    );
  }

  // The investigator's queue: their own investigations, most urgent first.
  const mine = site.deviations.filter((d) => d.owner === person.id);
  const active = mine
    .filter((d) => d.state !== "Closed")
    .sort((a, b) => a.raised_at.localeCompare(b.raised_at));
  const closed = mine.filter((d) => d.state === "Closed").sort((a, b) => b.raised_at.localeCompare(a.raised_at));

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Your investigations</h1>
      <p className="mt-1 text-muted">
        {plural(active.length, "deviation")} to work, oldest first. Each investigation is due 30 days after its
        deviation was raised.
      </p>
      <Table site={site} rows={active} today={today} />
      {closed.length > 0 && (
        <details className="mt-10">
          <summary className="text-sm font-medium text-muted">{plural(closed.length, "closed investigation")}</summary>
          <Table site={site} rows={closed} today={today} />
        </details>
      )}
    </>
  );
}

function Table({
  site,
  rows,
  today,
  approvalFor,
}: {
  site: Site;
  rows: Deviation[];
  today: Date;
  approvalFor?: (d: Deviation) => string | null;
}) {
  if (rows.length === 0) {
    return <p className="mt-6 rounded-lg border border-line bg-surface p-6 text-muted">Nothing here.</p>;
  }
  const name = (id: string | null) => site.people.find((p) => p.id === id)?.name ?? id ?? "Not assigned";
  const equipmentName = (id: string | null) => site.equipment.find((e) => e.id === id)?.name ?? id ?? "";
  return (
    <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="px-4 py-2.5 font-medium">Deviation</th>
            <th className="px-4 py-2.5 font-medium">Batch and equipment</th>
            <th className="px-4 py-2.5 font-medium">Classification</th>
            <th className="px-4 py-2.5 font-medium">State</th>
            <th className="px-4 py-2.5 font-medium">{approvalFor ? "Investigator" : "30-day clock"}</th>
            {approvalFor && <th className="px-4 py-2.5 font-medium">Can you approve it?</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((d) => {
            const block = approvalFor?.(d);
            return (
              <tr key={d.id} className="align-top hover:bg-paper/60">
                <td className="max-w-md px-4 py-3">
                  <Link href={`/deviations/${d.id}`} className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                    {d.id}
                  </Link>
                  <p className="mt-0.5 line-clamp-2">{d.description}</p>
                  <p className="mt-0.5 text-xs text-muted">Raised {formatDate(d.raised_at)}</p>
                </td>
                <td className="px-4 py-3">
                  <span className="font-mono text-[13px]">{d.batch_id ?? "No batch"}</span>
                  <p className="text-xs text-muted">{equipmentName(d.equipment_id)}</p>
                </td>
                <td className="px-4 py-3">
                  <ClassificationText value={d.classification} />
                </td>
                <td className="px-4 py-3">
                  <StatePill state={d.state} />
                </td>
                <td className="px-4 py-3">
                  {approvalFor ? name(d.owner) : <ClockBar clock={clockFor(d, today)} />}
                </td>
                {approvalFor && (
                  <td className="max-w-56 px-4 py-3">
                    {block ? <span className="text-danger">No. {block}</span> : <span className="text-accent">Yes</span>}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
