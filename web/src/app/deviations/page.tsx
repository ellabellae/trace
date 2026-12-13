import { redirect } from "next/navigation";
import { queueFor } from "@/lib/queue";
import { allLinks } from "@/lib/related";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";

export const dynamic = "force-dynamic";

// The tab opens on the deviation at the top of the queue.
export default async function Deviations() {
  const [{ person }, site, links] = await Promise.all([requireSession(), getSite(), allLinks()]);
  const first = queueFor(site, links, person.id)[0];
  if (first) redirect(`/deviations/${first.d.id}`);
  return <p className="rounded-xl border border-dashed border-line px-6 py-16 text-center text-muted">No open deviations</p>;
}
