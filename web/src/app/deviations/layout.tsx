import { assignToMe } from "@/app/actions";
import { PriorityPill, StatusPill } from "@/components/badges";
import { QueueLink } from "@/components/nav-tabs";
import { queueFor } from "@/lib/queue";
import { allLinks } from "@/lib/related";
import { canAssign, roleOf } from "@/lib/rules";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";
import { statusOf } from "@/lib/stages";

export const dynamic = "force-dynamic";

// The queue on the left of the Deviations tab: every open deviation, the
// grouped as assigned to you, unassigned and assigned to others, then by priority and time left on the 30-day clock.
export default async function DeviationsLayout({ children }: { children: React.ReactNode }) {
  const [{ person }, site, links] = await Promise.all([requireSession(), getSite(), allLinks()]);
  const name = (id: string | null) => site.people.find((p) => p.id === id)?.name ?? null;
  const rows = queueFor(site, links, person.id);
  // Three groups, so whose turn it is reads from the heading, not from each row.
  // A QA reviewer's own work is every deviation awaiting QA approval: any reviewer may take one.
  const qa = roleOf(person) === "qa";
  const yours = (r: (typeof rows)[number]) => (qa ? r.d.state === "Awaiting QA approval" : r.mine);
  const groups = [
    { label: qa ? "For QA review" : "Assigned to you", others: qa, rows: rows.filter(yours) },
    { label: "Unassigned", others: false, rows: rows.filter((r) => !yours(r) && !r.d.owner) },
    { label: "Assigned to others", others: true, rows: rows.filter((r) => !yours(r) && r.d.owner) },
  ].filter((g) => g.rows.length > 0);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <aside className="rounded-md border border-line bg-surface lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        <div className="border-b border-line px-4 py-2.5">
          <h1 className="text-sm font-semibold">
            Open deviations <span className="font-normal text-muted">{rows.length}</span>
          </h1>
        </div>
        {groups.map((g) => (
          <section key={g.label} aria-label={g.label}>
            <h2 className="flex items-baseline justify-between border-b border-line bg-paper px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
              {g.label} <span className="font-normal tabular-nums">{g.rows.length}</span>
            </h2>
            <ul className="divide-y divide-line border-b border-line">
              {g.rows.map(({ d, priority }) => {
                const status = statusOf(d);
                const title = d.title ?? d.description.slice(0, 70);
                return (
                  <li key={d.id}>
                    <QueueLink id={d.id} detail={<span className="mt-1.5 block text-sm font-medium">{title}</span>}>
                      <span className="flex items-center gap-2" title={title}>
                        <span className="font-mono text-xs text-muted">{d.id}</span>
                        <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
                        <PriorityPill priority={priority} align="right" />
                      </span>
                      {status !== "Unassigned" && (
                        <span className="mt-1 flex items-center justify-between gap-2 text-xs">
                          <StatusPill status={status} />
                          {g.others && <span className="truncate text-muted">{name(d.owner)}</span>}
                        </span>
                      )}
                    </QueueLink>
                    {canAssign(d, person) && (
                      <form action={assignToMe} className="px-4 pb-2">
                        <input type="hidden" name="deviation_id" value={d.id} />
                        <button type="submit" className="rounded border border-line bg-surface px-2 py-0.5 text-xs font-medium hover:bg-paper">
                          Assign to me
                        </button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
