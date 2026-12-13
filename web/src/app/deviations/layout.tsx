import { assignToMe } from "@/app/actions";
import { ClockBar, PriorityPill, StatusPill } from "@/components/badges";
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
      <aside className="rounded-xl border border-line bg-surface lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        <div className="border-b border-line px-4 py-3">
          <h1 className="text-base font-semibold">
            Open deviations <span className="font-normal text-muted">{rows.length}</span>
          </h1>
        </div>
        <ul className="divide-y divide-line">
          {rows.map(({ d, clock, priority, mine }) => {
            const status = statusOf(d);
            return (
              <li key={d.id}>
                <QueueLink id={d.id}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-muted">{d.id}</span>
                    <PriorityPill priority={priority} align="right" />
                  </span>
                  <span className="mt-0.5 block text-sm font-medium leading-snug">{d.title ?? d.description.slice(0, 70)}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <StatusPill status={status} />
                    <span className={mine && d.owner === person.id ? "font-medium" : "text-muted"}>{name(d.owner) ?? "No owner"}</span>
                  </span>
                  <span className="mt-1.5 block">
                    <ClockBar clock={clock} />
                  </span>
                </QueueLink>
                {canAssign(d, person) && (
                  <form action={assignToMe} className="px-4 pb-3">
                    <input type="hidden" name="deviation_id" value={d.id} />
                    <button type="submit" className="rounded-md border border-ink/30 bg-surface px-2.5 py-1 text-xs font-medium hover:bg-paper">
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
