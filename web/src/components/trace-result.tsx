import Link from "next/link";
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

// What the Trace call found, in the side panel: the "In common" sentence,
// the operator's "Use as cause", and behind "Show details" what to check
// next and the evidence. The diagram of it sits above the record map
// (trace-diagram.tsx). useAsCause is the operator's alone.
export function TraceResult({ site, deviation, trace, useAsCause }: { site: Site; deviation: Deviation; trace: NonNullable<Stages["trace"]>; useAsCause: boolean }) {
  if (!trace.found) return <p className="mt-1 text-sm text-muted">Nothing in the records sets these batches apart.</p>;
  const id = deviation.id;
  const evidence = trace.evidence.slice(0, 3);
  return (
    <div className="space-y-2.5 text-sm">
      <p className="mt-1 text-[15px] font-semibold leading-snug">{withLinks(trace.common_factor, id, site)}</p>
      {useAsCause && <UseAsCause text={trace.common_factor} />}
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
        </div>
      </details>
    </div>
  );
}
