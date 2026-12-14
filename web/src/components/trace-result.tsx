import Link from "next/link";
import { SubmitButton } from "./submit-button";
import { TraceSteps } from "./trace-steps";
import { UseAsCause } from "./use-as-cause";
import type { Deviation, Site, Stages } from "@/lib/site/types";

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

// A saved Trace result: the three steps, ticked, with what the run read, then
// what it found. Found: the "In common" sentence, and behind "Show details"
// what to check next, the evidence, and deviations of the same kind filed on
// their own. The two actions are the operator's: copying the sentence into
// the Cause field, and adding a deviation filed separately to this group.
export function TraceResult({
  site,
  deviation,
  trace,
  grouped,
  addToGroup,
}: {
  site: Site;
  deviation: Deviation;
  trace: NonNullable<Stages["trace"]>;
  grouped: string[]; // the earlier deviations already in this one's group
  addToGroup?: (formData: FormData) => Promise<void>; // given only to the operator working the investigation
}) {
  const id = deviation.id;
  const counts = trace.counts;
  const steps = <TraceSteps states={["done", "done", "done"]} earlier={counts?.earlier} records={counts} />;
  if (!trace.found)
    return (
      <>
        {steps}
        <p className="mt-2 text-sm">{counts ? `No common factor found in the ${counts.affected} batches with this problem.` : "No common factor found in the batches with this problem."}</p>
      </>
    );
  const evidence = trace.evidence.slice(0, 3);
  // Filed separately: only deviations that exist and are not already in the group.
  const separate = (trace.filed_separately ?? []).flatMap((other) => site.deviations.find((d) => d.id === other && d.id !== id && !grouped.includes(d.id)) ?? []);
  return (
    <>
      {steps}
      <div className="mt-2 space-y-2.5 text-sm">
        <p className="text-[15px] font-semibold leading-snug">{withLinks(trace.common_factor, id, site)}</p>
        {addToGroup && <UseAsCause text={trace.common_factor} />}
        <details>
          <summary className="cursor-pointer text-xs font-medium text-accent">Show details</summary>
          <div className="mt-2 space-y-2.5">
            <div>
              <p className={LABEL}>Check next</p>
              <p className="mt-0.5">{withLinks(trace.check_next, id, site)}</p>
            </div>
            {evidence.length > 0 && (
              <ul className="space-y-1 text-muted">
                {evidence.map((line) => (
                  <li key={line}>{withLinks(line, id, site)}</li>
                ))}
              </ul>
            )}
            {separate.length > 0 && (
              <ul className="divide-y divide-line">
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
            )}
          </div>
        </details>
      </div>
    </>
  );
}
