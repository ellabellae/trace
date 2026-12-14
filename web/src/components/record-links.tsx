import Link from "next/link";
import type { Deviation, Site } from "@/lib/site/types";

export const RECORD_ID = "whitespace-nowrap font-mono text-xs font-medium text-accent underline-offset-2 hover:underline";
export const deviationHref = (d: Deviation) => (d.state === "Closed" ? `/library/${d.id}` : `/deviations/${d.id}`);
export const batchHref = (batch: string, from: string) => `/records/sap/${batch}?from=${from}`;

// Deviation and batch numbers written in a text link to their records. Used
// for Trace's text and for what people write (the escalation, the cause).
// from is the deviation the reader is on, so a batch record can link back.
export function withLinks(text: string, from: string, site: Site) {
  return text.split(/(DEV-\d{4}-\d{4}|B\d{2}-\d{4})/).map((part, i) => {
    const deviation = part.startsWith("DEV-") ? site.deviations.find((d) => d.id === part) : null;
    const batch = !deviation && site.batch_records.some((b) => b.id === part);
    const href = deviation ? deviationHref(deviation) : batch ? batchHref(part, from) : null;
    return href ? (
      <Link key={i} href={href} className={RECORD_ID}>
        {part}
      </Link>
    ) : (
      part
    );
  });
}
