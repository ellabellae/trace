import Link from "next/link";
import { raiseRequest, recordGapAsFinding } from "@/app/actions";
import type { LoggedAction } from "@/lib/action-log";
import { formatDate } from "@/lib/format";
import { SOURCE_ORDER, SOURCES, type Evidence, type Gap } from "@/lib/gather";
import { SimulatedConnection } from "./badges";

// The records gathered for a deviation, grouped by the source system each
// came from. Missing records sit with the system they should be in.
export function EvidenceBySource({
  evidence,
  deviationId,
  handled,
  canAct,
  personName,
}: {
  evidence: Evidence;
  deviationId: string;
  handled: Map<string, LoggedAction>;
  canAct: boolean;
  personName: (id: string) => string;
}) {
  return (
    <div className="space-y-3">
      {SOURCE_ORDER.map((key) => {
        const records = evidence.records.filter((r) => r.source === key);
        const gaps = evidence.gaps.filter((g) => g.source === key);
        if (!records.length && !gaps.length) return null;
        return (
          <section key={key} className="rounded-lg border border-line">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-paper/60 px-3 py-2">
              <h4 className="font-medium">{SOURCES[key].name}</h4>
              <span className="text-xs text-muted">{SOURCES[key].holds}</span>
              <span className="ml-auto">
                <SimulatedConnection />
              </span>
            </header>
            <ul className="divide-y divide-line">
              {records.map((r) => (
                <li key={`${r.recordNumber}:${r.title}`} className="grid gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[8.5rem_1fr]">
                  <div>
                    <Link
                      href={`/records/${r.source}/${encodeURIComponent(r.recordNumber)}?from=${deviationId}`}
                      className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline"
                    >
                      {r.recordNumber}
                    </Link>
                  </div>
                  <div>
                    <p className="font-medium">{r.title}</p>
                    <p className="text-xs text-muted">{r.why}</p>
                    <dl className="mt-1.5 space-y-0.5 text-sm">
                      {r.lines.map((l, i) => (
                        <div key={i} className="flex gap-2">
                          <dt className="w-36 shrink-0 text-muted">{l.label}</dt>
                          <dd className={l.flag ? "font-medium text-danger" : ""}>{l.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </li>
              ))}
              {gaps.map((g) => (
                <GapRow key={g.key} gap={g} deviationId={deviationId} done={handled.get(g.key)} canAct={canAct} personName={personName} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function GapRow({
  gap,
  deviationId,
  done,
  canAct,
  personName,
}: {
  gap: Gap;
  deviationId: string;
  done: LoggedAction | undefined;
  canAct: boolean;
  personName: (id: string) => string;
}) {
  const owner = gap.owner ? `${gap.owner.name}, ${gap.owner.role}` : "not identified";
  return (
    <li className="grid gap-x-4 gap-y-1 bg-warn-soft/60 px-3 py-2.5 sm:grid-cols-[8.5rem_1fr]">
      <div>
        <Link
                      href={`/records/${gap.source}/${encodeURIComponent(gap.recordNumber)}?from=${deviationId}`}
                      className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline"
                    >
                      {gap.recordNumber}
                    </Link>
        <p className="text-xs font-medium text-warn">{gap.kind}</p>
      </div>
      <div>
        <p className="font-medium">{gap.what}</p>
        <p className="text-sm text-muted">Owner: {owner}</p>
        {done?.action === "request_raised" && (
          <div className="mt-2 border-l-2 border-warn/40 pl-3 text-sm">
            <p>
              <span className="font-medium">Request raised</span> to {done.detail.owner} by {personName(done.person_id)} on{" "}
              {formatDate(done.at)}. Awaiting the record.
            </p>
            <p className="mt-0.5 text-muted">“{done.detail.request}”</p>
          </div>
        )}
        {done?.action === "gap_recorded_as_finding" && (
          <p className="mt-2 border-l-2 border-warn/40 pl-3 text-sm">
            <span className="font-medium">Recorded as a finding</span> of this investigation by {personName(done.person_id)} on{" "}
            {formatDate(done.at)}.
          </p>
        )}
        {!done && canAct && (
          <details className="mt-2 text-sm">
            <summary className="font-medium text-accent underline-offset-2 hover:underline">
              Raise a request, or treat the gap as a finding
            </summary>
            <div className="mt-2 space-y-2">
              <form action={raiseRequest} className="space-y-2">
                <input type="hidden" name="deviation_id" value={deviationId} />
                <input type="hidden" name="gap_key" value={gap.key} />
                <label className="block">
                  <span className="text-muted">
                    Request to {owner}. It is kept on this investigation, tied to this record. Trace sends no email.
                  </span>
                  <textarea
                    name="request"
                    rows={3}
                    defaultValue={gap.request}
                    className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2"
                  />
                </label>
                <button type="submit" className="rounded-md bg-ink px-3 py-1.5 font-medium text-surface hover:bg-ink/85">
                  Raise request
                </button>
              </form>
              <form action={recordGapAsFinding}>
                <input type="hidden" name="deviation_id" value={deviationId} />
                <input type="hidden" name="gap_key" value={gap.key} />
                <button type="submit" className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 font-medium hover:bg-paper">
                  Treat the gap as a finding instead
                </button>
              </form>
            </div>
          </details>
        )}
      </div>
    </li>
  );
}
