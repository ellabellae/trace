import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusPill } from "@/components/badges";
import { ChallengeCard } from "@/components/challenge-card";
import { PrintButton } from "@/components/print-button";
import { withLinks } from "@/components/record-links";
import { ProgressLine } from "@/components/progress-line";
import { historyFor } from "@/lib/action-log";
import { challengesFor } from "@/lib/challenge-store";
import { CLASSIFICATION_LABEL, formatDate, formatDateTime, plural } from "@/lib/format";
import { gatherEvidence, SOURCES, SOURCE_ORDER } from "@/lib/gather";
import { precedentsById } from "@/lib/precedents";
import { clockFor } from "@/lib/rules";
import { requireSession } from "@/lib/session";
import { getSite, siteToday } from "@/lib/site";
import { stagesFor, statusOf } from "@/lib/stages";
import { timelineFor } from "@/lib/timeline";

export const dynamic = "force-dynamic";

// One deviation as a single printable record.
export default async function LibraryRecord({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, , site] = await Promise.all([params, requireSession(), getSite()]);
  const deviation = site.deviations.find((d) => d.id === id);
  if (!deviation) notFound();
  const [challenges, history] = await Promise.all([challengesFor(id), historyFor(id)]);
  const precedents = await precedentsById(challenges.map((c) => c.finding_id));
  const stages = stagesFor(deviation);
  const evidence = gatherEvidence(site, deviation);
  const clock = clockFor(deviation, siteToday());
  const name = (pid: string | null) => site.people.find((p) => p.id === pid)?.name ?? pid;
  const status = statusOf(deviation);
  const equipment = site.equipment.find((e) => e.id === deviation.equipment_id);
  const timeline = timelineFor(deviation, history);
  const returns = timeline.filter((e) => e.kind === "returned");

  return (
    <article className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/library" className="text-sm text-muted underline-offset-2 hover:underline">
          Library
        </Link>
        <div className="flex items-center gap-3">
          {status !== "Closed" && (
            <Link href={`/deviations/${id}`} className="text-sm text-accent underline-offset-2 hover:underline">
              Open in Deviations
            </Link>
          )}
          <PrintButton />
        </div>
      </div>

      <header className="mt-3 border-b border-line pb-3">
        <p className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-sm">{deviation.id}</span>
          <StatusPill status={status} />
          {deviation.capa && (
            <span className="text-sm">
              Escalated · <span className="font-mono text-xs font-medium">{deviation.capa.id}</span>
            </span>
          )}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{deviation.title ?? deviation.id}</h1>
        <dl className="mt-3 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          {(
            [
              ["Raised", `${formatDateTime(deviation.raised_at)}${name(deviation.raised_by) ? ` by ${name(deviation.raised_by)}` : ""}`],
              ["Classification", deviation.classification ? CLASSIFICATION_LABEL[deviation.classification] : "Not classified"],
              ["Batch", deviation.batch_id ?? "None"],
              ["Equipment", equipment ? `${equipment.name} (${equipment.id})` : "None"],
              ["Owner", name(deviation.owner) ?? "None"],
              ["Closed", deviation.closed_at ? `${formatDate(deviation.closed_at)}, ${plural(clock.closedInDays ?? 0, "day")}` : "Not closed"],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex gap-3">
              <dt className="w-28 shrink-0 text-muted">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <section className="mt-6 break-inside-avoid">
        <ProgressLine
          label="Timeline"
          points={timeline.map((e, i) => ({
            key: `${e.kind}${i}`,
            label: e.label,
            done: e.done,
            tone: e.kind === "returned" ? "returned" : undefined,
            who: e.kind === "capa" ? e.note : e.kind === "returned" && e.challenges?.length ? `${name(e.by)} · ${plural(e.challenges.length, "FDA finding")}` : name(e.by),
            when: e.done && e.at ? formatDate(e.at) : null,
          }))}
        />
      </section>

      {returns.map((r, i) => {
        const sent = challenges.filter((c) => r.challenges?.includes(c.id));
        return (
          <section key={i} className="mt-5 break-inside-avoid border-l border-warn pl-4">
            <h2 className="text-sm font-semibold text-warn">
              ↩ Returned by QA
              <span className="ml-3 font-normal text-muted">{[name(r.by), r.at && formatDate(r.at)].filter(Boolean).join(" · ")}</span>
            </h2>
            {r.note && <p className="mt-1 whitespace-pre-wrap text-sm">{r.note}</p>}
            {sent.length > 0 && (
              <ul className="mt-2 space-y-3">
                {sent.map((c) => (
                  <ChallengeCard key={c.id} challenge={c} precedent={precedents.get(c.finding_id)} />
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <dl className="mt-6 divide-y divide-line border-y border-line text-sm">
        {(
          [
            ["Description", deviation.description],
            ["Immediate action", stages.immediateAction],
            ["Other batches", stages.assessed ? (stages.assessed.note ?? (stages.assessed.flagged.length ? `Flagged: ${stages.assessed.flagged.join(", ")}` : stages.assessed.listed?.length === 0 ? "None the cause could reach" : "Confirmed, none flagged")) : null],
            ...(stages.investigated?.cause
              ? ([
                  ["Cause", stages.investigated.cause],
                  ["Correction", stages.investigated.correction ?? null],
                ] as [string, string | null][])
              : ([["Cause and correction", stages.investigated?.text ?? null]] as [string, string | null][])),
            [
              "Escalation",
              deviation.capa
                ? `${deviation.capa.id}, opened ${formatDate(deviation.capa.opened_on)}: ${deviation.capa.action}. Effectiveness check: ${
                    deviation.capa.effectiveness_check ? `${deviation.capa.effectiveness_check.plan} Result: ${deviation.capa.effectiveness_check.result ?? "not recorded"}.` : "none planned."
                  }`
                : null,
            ],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="grid break-inside-avoid gap-x-6 gap-y-1 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <dt className="font-medium">{label}</dt>
            <dd className="whitespace-pre-wrap">{typeof value === "string" ? withLinks(value, id, site) : (value ?? <span className="text-muted">None</span>)}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-6">
        <h2 className="text-base font-semibold">Linked documents</h2>
        <table className="mt-2 w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="py-1 pr-4 font-medium">System</th>
              <th className="py-1 pr-4 font-medium">Record</th>
              <th className="py-1 pr-4 font-medium">What it is</th>
              <th className="py-1 font-medium">Why it is linked</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            <tr>
              <td className="py-1 pr-4">Veeva Vault</td>
              <td className="py-1 pr-4 font-mono text-xs">{deviation.id}</td>
              <td className="py-1 pr-4">Deviation</td>
              <td className="py-1 text-muted">This record</td>
            </tr>
            {SOURCE_ORDER.flatMap((source) =>
              evidence.records
                .filter((r) => r.source === source)
                .map((r) => (
                  <tr key={source + r.recordNumber}>
                    <td className="py-1 pr-4">{SOURCES[source].name}</td>
                    <td className="py-1 pr-4">
                      <Link href={`/records/${source}/${encodeURIComponent(r.recordNumber)}`} className="font-mono text-xs text-accent underline-offset-2 hover:underline">
                        {r.recordNumber}
                      </Link>
                    </td>
                    <td className="py-1 pr-4">{r.title}</td>
                    <td className="py-1 text-muted">{r.why}</td>
                  </tr>
                )),
            )}
          </tbody>
        </table>
        {evidence.gaps.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm">
            {evidence.gaps.map((g) => (
              <li key={g.key}>
                <span className="font-medium text-warn">{g.kind}:</span> {g.what} <span className="font-mono text-xs text-muted">{g.recordNumber}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
