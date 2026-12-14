import { redirect } from "next/navigation";
import { queueFor } from "@/lib/queue";
import { earlierForOpen } from "@/lib/pattern-store";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";

export const dynamic = "force-dynamic";

// The tab opens on the deviation at the top of the queue.
export default async function Deviations() {
  const [{ person }, site, earlier] = await Promise.all([requireSession(), getSite(), earlierForOpen()]);
  const first = queueFor(site, earlier, person.id)[0];
  if (first) redirect(`/deviations/${first.d.id}`);
  return <p className="px-6 py-16 text-center text-muted">No open deviations</p>;
}
