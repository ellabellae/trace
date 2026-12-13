import { assignToMe } from "@/app/actions";
import { PriorityPill, StatusPill } from "@/components/badges";
import { QueueLink } from "@/components/nav-tabs";
import { queueFor } from "@/lib/queue";
import { allLinks } from "@/lib/related";
import { canAssign } from "@/lib/rules";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";
import { statusOf } from "@/lib/stages";

export const dynamic = "force-dynamic";

// The queue on the left of the Deviations tab: every open deviation, the
// signed-in person's first, then by priority and time left on the 30-day clock.
export default async function DeviationsLayout({ children }: { children: React.ReactNode }) {
  const [{ person }, site, links] = await Promise.all([requireSession(), getSite(), allLinks()]);
  const name = (id: string | null) => site.people.find((p) => p.id === id)?.name ?? null;
  const rows = queueFor(site, links, person.id);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <aside className="rounded-md border border-line bg-surface lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        <div className="border-b border-line px-4 py-2.5">
          <h1 className="text-sm font-semibold">
            Open deviations <span className="font-normal text-muted">{rows.length}</span>
          </h1>
        </div>
        <ul className="divide-y divide-line">
          {rows.map(({ d, priority, mine }) => {
            const status = statusOf(d);
            return (
              <li key={d.id}>
                <QueueLink
                  id={d.id}
                  detail={
                    <span className="mt-1.5 block pl-4">
                      <span className="block text-sm font-medium">{d.title ?? d.description.slice(0, 70)}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                        <StatusPill status={status} />
                        <span className="text-muted">{name(d.owner) ?? "No owner"}</span>
                      </span>
                    </span>
                  }
                >
                  <span className="flex items-center gap-2" title={`${d.title ?? d.description.slice(0, 70)} · ${status} · ${name(d.owner) ?? "No owner"}`}>
                    <StatusPill status={status} dotOnly />
                    <span className="font-mono text-xs text-muted">{d.id}</span>
                    <span className={`min-w-0 flex-1 truncate text-sm ${mine && d.owner === person.id ? "font-medium" : ""}`}>{d.title ?? d.description.slice(0, 70)}</span>
                    <PriorityPill priority={priority} align="right" />
                  </span>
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
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
