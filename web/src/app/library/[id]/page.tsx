import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusPill } from "@/components/badges";
import { ChallengeItem } from "@/components/evaluator-panel";
import { PrintButton } from "@/components/print-button";
import { historyFor } from "@/lib/action-log";
import { challengesFor } from "@/lib/challenge-store";
import { CLASSIFICATION_LABEL, formatDate, formatDateTime } from "@/lib/format";
import { gatherEvidence, SOURCES, SOURCE_ORDER } from "@/lib/gather";
import { precedentsById } from "@/lib/precedents";
import { clockFor } from "@/lib/rules";
import { requireSession } from "@/lib/session";
import { getSite, siteToday } from "@/lib/site";
import { STEP_KEYS } from "@/lib/site/types";
import { STEP_TITLE, statusOf, stepsFor } from "@/lib/steps";

export const dynamic = "force-dynamic";

const ACTION_WORDS: Record<string, string> = {
  assigned_to_self: "Assigned the deviation to themselves",
  step_saved: "Saved step",
  step_completed: "Completed step",
  capa_recommended: "Recommended a CAPA",
  evaluator_run: "Ran the Evaluator",
  challenge_run: "Ran the Evaluator",
  challenge_answered_with_evidence: "Answered a challenge with evidence",
  challenge_answered_with_disagreement: "Recorded a disagreement with a challenge",
  sent_for_qa_approval: "Sent for QA approval",
  submitted_for_qa_approval: "Sent for QA approval",
  investigation_approved: "Approved the investigation",
  investigation_returned: "Returned the investigation",
  section_saved: "Saved a section",
};

// One deviation as a single printable record.
export default async function LibraryRecord({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, , site] = await Promise.all([params, requireSession(), getSite()]);
  const deviation = site.deviations.find((d) => d.id === id);
  if (!deviation) notFound();
  const [challenges, history] = await Promise.all([challengesFor(id), historyFor(id)]);
  const precedents = await precedentsById(challenges.map((c) => c.finding_id));
  const steps = stepsFor(deviation);
  const evidence = gatherEvidence(site, deviation);
  const clock = clockFor(deviation, siteToday());
  const name = (pid: string | null) => site.people.find((p) => p.id === pid)?.name ?? pid ?? "Not recorded";
  const status = statusOf(deviation);
  const equipment = site.equipment.find((e) => e.id === deviation.equipment_id);

  return (
    <article className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/library" className="text-sm text-muted underline-offset-2 hover:underline">
          Library
        </Link>
        <div className="flex items-center gap-3">
          {status !== "Closed" && (
            <Link href={`/deviations/${id}`} className="text-sm text-accent underline-offset-2 hover:underline">
              Open in the Deviations tab
            </Link>
          )}
          <PrintButton />
        </div>
      </div>

      <header className="mt-3 border-b border-ink pb-3">
        <p className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-sm">{deviation.id}</span>
          <StatusPill status={status} />
          <span className="text-sm text-muted">Deviation record, simulated site</span>
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{deviation.title ?? deviation.id}</h1>
        <p className="mt-2">{deviation.description}</p>
        <dl className="mt-3 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          {(
            [
              ["Raised", `${formatDateTime(deviation.raised_at)}${deviation.raised_by ? ` by ${name(deviation.raised_by)}` : ""}`],
              ["Classification", deviation.classification ? CLASSIFICATION_LABEL[deviation.classification] : "Not classified"],
              ["Batch", deviation.batch_id ?? "None: raised against equipment"],
              ["Equipment", equipment ? `${equipment.name} (${equipment.id})` : "Not recorded"],
              ["Owner", name(deviation.owner)],
              ["Closed", deviation.closed_at ? `${formatDate(deviation.closed_at)}, ${clock.closedInDays} days after it was raised` : "Not closed"],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex gap-3">
              <dt className="w-28 shrink-0 text-muted">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <section className="mt-5">
        <h2 className="text-base font-semibold">The five steps</h2>
        {!deviation.steps && <p className="text-xs text-muted">This deviation predates the steps. They are read from the sections the site recorded at the time.</p>}
        <ol className="mt-2 divide-y divide-line border-y border-line">
          {STEP_KEYS.map((k, i) => {
            const s = steps[k];
            const who = s.owner ? name(s.owner) : k === "qa_approval" ? "No QA approver yet" : "No owner";
            return (
              <li key={k} className="grid break-inside-avoid gap-x-6 gap-y-1 py-3 sm:grid-cols-[13rem_minmax(0,1fr)]">
                <div>
                  <p className="font-medium">
                    {i + 1}. {STEP_TITLE[k]}
                  </p>
                  <p className="text-sm text-muted">
                    {s.status}
                    {s.at ? `, ${formatDate(s.at.length > 10 ? new Date(s.at) : s.at)}` : ""}
                  </p>
                  <p className="text-sm text-muted">{who}</p>
                </div>
                <div className="text-sm">
                  {k === "qa_approval" ? (
                    s.status === "Done" ? (
                      <p>
                        <span className="font-medium">Signed off by {name(s.owner)}</span>, who did not own the investigation.{s.note ? ` ${s.note}` : ""}
                      </p>
                    ) : (
                      <p className="text-muted">{s.note ?? "Not signed off."}</p>
                    )
                  ) : (
                    <>
                      <p className="whitespace-pre-wrap">{s.note ?? <span className="text-muted">Nothing recorded.</span>}</p>
                      {k === "cause" && s.cause_type && <p className="mt-1 text-muted">Cause type: {s.cause_type}</p>}
                      {k === "correction" && deviation.capa && (
                        <p className="mt-1">
                          <span className="font-medium">{deviation.capa.id}</span>, opened {formatDate(deviation.capa.opened_on)}: {deviation.capa.action}. Effectiveness check:{" "}
                          {deviation.capa.effectiveness_check
                            ? `${deviation.capa.effectiveness_check.plan} Result: ${deviation.capa.effectiveness_check.result ?? "not recorded"}.`
                            : "none planned."}
                        </p>
                      )}
                      {k === "correction" && deviation.capa_recommended && (
                        <p className="mt-1">
                          <span className="font-medium">CAPA recommended by the investigator.</span> {deviation.capa_reason}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="mt-5">
        <h2 className="text-base font-semibold">Linked documents</h2>
        <p className="text-xs text-muted">By source system and record number. Simulated connections.</p>
        <table className="mt-2 w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="py-1.5 pr-4 font-medium">System</th>
              <th className="py-1.5 pr-4 font-medium">Record</th>
              <th className="py-1.5 pr-4 font-medium">What it is</th>
              <th className="py-1.5 font-medium">Why it is linked</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            <tr>
              <td className="py-1.5 pr-4">Veeva Vault</td>
              <td className="py-1.5 pr-4 font-mono text-[13px]">{deviation.id}</td>
              <td className="py-1.5 pr-4">Deviation</td>
              <td className="py-1.5 text-muted">This record</td>
            </tr>
            {SOURCE_ORDER.flatMap((source) =>
              evidence.records
                .filter((r) => r.source === source)
                .map((r) => (
                  <tr key={source + r.recordNumber}>
                    <td className="py-1.5 pr-4">{SOURCES[source].name}</td>
                    <td className="py-1.5 pr-4">
                      <Link href={`/records/${source}/${encodeURIComponent(r.recordNumber)}`} className="font-mono text-[13px] text-accent underline-offset-2 hover:underline">
                        {r.recordNumber}
                      </Link>
                    </td>
                    <td className="py-1.5 pr-4">{r.title}</td>
                    <td className="py-1.5 text-muted">{r.why}</td>
                  </tr>
                )),
            )}
          </tbody>
        </table>
        {evidence.gaps.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm">
            {evidence.gaps.map((g) => (
              <li key={g.key}>
                <span className="font-medium text-warn">{g.kind}:</span> {g.what} <span className="font-mono text-[13px] text-muted">{g.recordNumber}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-5">
        <h2 className="text-base font-semibold">Challenges from the Evaluator</h2>
        {challenges.length === 0 ? (
          <p className="text-sm text-muted">None raised on this investigation.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {challenges.map((c) => (
              <ChallengeItem key={c.id} challenge={c} precedent={precedents.get(c.finding_id)} canAct={false} />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-5 break-inside-avoid">
        <h2 className="text-base font-semibold">QA sign-off</h2>
        {deviation.approver && status === "Closed" ? (
          <p className="text-sm">
            Approved by <span className="font-medium">{name(deviation.approver)}</span>
            {deviation.closed_at ? ` on ${formatDate(deviation.closed_at)}` : ""}. The owner of the investigation was {name(deviation.owner)}.
          </p>
        ) : (
          <p className="text-sm text-muted">Not yet approved.</p>
        )}
      </section>

      {history.length > 0 && (
        <section className="mt-5">
          <h2 className="text-base font-semibold">What was done in Trace</h2>
          <ol className="mt-1 text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex gap-3 py-0.5">
                <span className="w-28 shrink-0 text-muted">{formatDate(h.at)}</span>
                <span>
                  {name(h.person_id)}: {ACTION_WORDS[h.action] ?? h.action}
                  {(h.action === "step_saved" || h.action === "step_completed") && h.target ? ` “${STEP_TITLE[h.target as keyof typeof STEP_TITLE] ?? h.target}”` : ""}
                  {h.detail.reason ? `: ${h.detail.reason}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
