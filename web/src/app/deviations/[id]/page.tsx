import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { approveInvestigation, confirmBatches, checkFdaFindings, openCapaForDeviation, returnInvestigation, saveCause } from "@/app/actions";
import { ClockBar, PriorityPill, StatusPill } from "@/components/badges";
import { CauseForm } from "@/components/cause-form";
import { SendBackRow } from "@/components/send-back";
import { ChallengeCard } from "@/components/challenge-card";
import { FdaCheck } from "@/components/fda-check";
import { ProgressLine, type Point } from "@/components/progress-line";
import { RecordMap } from "@/components/record-map";
import { SubmitButton } from "@/components/submit-button";
import { batchesForCause, causeLabel, needsOtherBatches } from "@/lib/cause";
import { challengesFor } from "@/lib/challenge-store";
import { hasEvaluation } from "@/lib/evaluator";
import { CLASSIFICATION_LABEL, formatDate, formatDateTime, plural } from "@/lib/format";
import { gatherEvidence } from "@/lib/gather";
import { patternLine, type CausePattern } from "@/lib/pattern";
import { precedentsById } from "@/lib/precedents";
import { assess } from "@/lib/queue";
import { recordMap } from "@/lib/record-map";
import { allLinks, relatedFor, type Related } from "@/lib/related";
import type { Review } from "@/lib/review";
import { reviewData } from "@/lib/review-data";
import { approvalBlock, canWork } from "@/lib/rules";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";
import type { Deviation } from "@/lib/site/types";
import { governingSection } from "@/lib/sop";
import { returnedByQa, stagesFor, statusOf } from "@/lib/stages";

export const dynamic = "force-dynamic";
export const maxDuration = 180; // the FDA check runs from this page

// A section sits on the page: a thin divider above it, no box.
const CARD = "border-t border-line pt-4";
const LABEL = "text-xs font-medium text-muted";
const moment = (at: string | null) => (at ? formatDate(at.length > 10 ? new Date(at) : at) : null);

export default async function DeviationPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session, site] = await Promise.all([params, requireSession(), getSite()]);
  const deviation = site.deviations.find((d) => d.id === id);
  if (!deviation) notFound();
  if (deviation.state === "Closed") redirect(`/library/${id}`); // a closed deviation lives in the Library

  const productSop = site.batch_records.find((b) => b.id === deviation.batch_id)?.document.steps[0]?.sop ?? null;
  const [links, section] = await Promise.all([allLinks(), governingSection(id, productSop)]);
  const { clock, affected, priority } = assess(site, deviation, links);
  const evidence = gatherEvidence(site, deviation);
  const stages = stagesFor(deviation);
  const status = statusOf(deviation);
  const name = (pid: string | null) => site.people.find((p) => p.id === pid)?.name ?? null;
  const equipment = site.equipment.find((e) => e.id === deviation.equipment_id);
  const related = relatedFor(site, deviation);

  const mayWork = canWork(deviation, session.person);
  const mayReview = !approvalBlock(deviation, session.person);
  const qa = mayReview ? await reviewData(site, deviation, affected) : null;
  const lastReturn = stages.returns.at(-1) ?? null;
  // A return by QA opens the investigation again until the operator resubmits.
  const returned = returnedByQa(deviation);
  const investigated = Boolean(stages.investigated) && !returned;
  // A material or equipment cause brings up the other batches it can reach.
  const causeType = investigated ? (stages.investigated?.causeType ?? null) : null;
  const needsBatches = needsOtherBatches(causeType);
  const toConfirm = batchesForCause(affected, causeType);
  const assessed = investigated && Boolean(stages.assessed);

  const points: Point[] = [
    { key: "raised", label: "Raised", done: true, who: name(deviation.raised_by), when: formatDate(deviation.raised_at) },
    { key: "investigated", label: "Investigated", done: investigated, who: investigated ? name(stages.investigated!.by) : null, when: investigated ? moment(stages.investigated!.at) : null },
    {
      key: "assessed",
      label: "Other batches",
      done: assessed,
      who: assessed && !(causeType && !needsBatches) ? name(stages.assessed!.by) : null,
      when: assessed ? (causeType && !needsBatches ? "Not needed" : moment(stages.assessed!.at)) : null,
    },
    { key: "approved", label: "QA approved", done: false },
  ];

  return (
    <div className="space-y-5">
      <header>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="font-mono text-sm text-muted">{deviation.id}</span>
          <PriorityPill priority={priority} />
          <StatusPill status={status} />
          <span className="text-sm text-muted">{name(deviation.owner) ?? "No owner"}</span>
          <span className="ml-auto">
            <ClockBar clock={clock} />
          </span>
        </div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">{deviation.title ?? deviation.id}</h1>
        <p className="mt-1 text-sm text-muted">
          {formatDateTime(deviation.raised_at)}
          {deviation.batch_id ? ` · Batch ${deviation.batch_id}` : ""}
        </p>
        <div className="mt-4">
          <ProgressLine label="Progress" points={points} />
        </div>
        <dl className="mt-4">
          <div>
            <dt className={LABEL}>Description</dt>
            <dd className="mt-1 text-sm">{deviation.description}</dd>
          </div>
        </dl>
      </header>

      <div className="grid items-start gap-x-8 gap-y-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-5">
          {returned && lastReturn && (
            <Suspense fallback={null}>
              <Returned deviationId={id} by={name(lastReturn.by)} at={moment(lastReturn.at)} note={lastReturn.note} ids={lastReturn.challenges} questions={lastReturn.questions ?? []} />
            </Suspense>
          )}

          {mayReview ? (
            <section className={CARD}>
              {stages.investigated && <CauseAndCorrection investigated={stages.investigated} />}
              <h2 className="mt-5 border-t border-line pt-4 text-base font-semibold">QA review</h2>
              <QaReview deviation={deviation} review={qa!.review} pattern={qa!.pattern} />
            </section>
          ) : mayWork ? (
            <>
              <section className={CARD}>
                <CauseForm key={stages.investigated?.at ?? "new"} action={saveCause} deviationId={id} cause={stages.investigated?.cause ?? stages.investigated?.text ?? ""} correction={stages.investigated?.correction ?? ""} causeType={stages.investigated?.causeType ?? null} />
              </section>
              {needsBatches && (
                <section className={CARD}>
                  <h2 className="text-base font-semibold">
                    Other batches
                    <span className="ml-3 text-sm font-normal text-muted">{causeType === "material" ? "Share a material lot" : "Ran on the equipment just before or after"}</span>
                  </h2>
                  <form action={confirmBatches} className="mt-2">
                    <input type="hidden" name="deviation_id" value={id} />
                    {toConfirm.length === 0 ? (
                      <p className="text-sm text-muted">None</p>
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-line text-xs text-muted">
                          <tr>
                            <th className="py-1 pr-4 font-medium">Batch</th>
                            <th className="py-1 pr-4 font-medium">Status</th>
                            <th className="py-1 pr-4 font-medium">Shares</th>
                            <th className="py-1 text-right font-medium">Flag</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {toConfirm.map((a) => (
                            <tr key={a.batch.id} className="align-top">
                              <td className="py-1 pr-4">
                                <Link href={`/records/sap/${a.batch.id}?from=${id}`} className="whitespace-nowrap font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
                                  {a.batch.id}
                                </Link>
                              </td>
                              <td className={`whitespace-nowrap py-1 pr-4 ${a.batch.status === "Released" ? "font-medium" : "text-muted"}`}>{a.batch.status}</td>
                              <td className="w-full max-w-0 truncate py-1 pr-4 text-muted" title={a.reasons.join(" · ")}>{a.reasons.join(" · ")}</td>
                              <td className="py-1 text-right">
                                <input type="checkbox" name="flagged" value={a.batch.id} aria-label={`Flag ${a.batch.id}`} className="size-4 accent-[var(--color-accent)]" />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    <div className="mt-3">
                      <SubmitButton>Submit for QA approval</SubmitButton>
                    </div>
                  </form>
                </section>
              )}
            </>
          ) : stages.investigated ? (
            <section className={CARD}>
              <CauseAndCorrection investigated={stages.investigated} />
              {deviation.capa && (
                <p className="mt-1 text-sm">
                  <span className="font-medium">{deviation.capa.id} opened</span> · {deviation.capa.action}
                </p>
              )}
            </section>
          ) : null}

          <RecordMap
            centre={{
              id: deviation.id,
              system: "Veeva Vault",
              lines: [
                { label: "Description", value: deviation.description },
                { label: "Raised", value: `${formatDateTime(deviation.raised_at)}${name(deviation.raised_by) ? ` by ${name(deviation.raised_by)}` : ""}` },
                { label: "Classification", value: deviation.classification ? CLASSIFICATION_LABEL[deviation.classification] : "Not classified" },
                { label: "Batch", value: deviation.batch_id ?? "None: raised against equipment" },
                { label: "Equipment", value: equipment ? `${equipment.name} (${equipment.id})` : "Not recorded" },
              ],
            }}
            nodes={recordMap(site, deviation, evidence)}
          />
        </div>

        <aside className="space-y-5">
          <section className={CARD}>
            <h2 className={LABEL}>SOP</h2>
            {section ? (
              <>
                <p className="mt-1 text-sm font-medium">
                  {section.number} {section.heading}
                </p>
                <p className="text-xs text-muted">
                  <Link href={`/records/veeva/${section.sop_id}?from=${id}&section=${section.number}#section-${section.number}`} className="font-mono text-accent underline-offset-2 hover:underline">
                    {section.sop_id}
                  </Link>{" "}
                  {section.sop_title}
                </p>
                <p className="mt-2 text-sm">{section.body}</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted">None found</p>
            )}
          </section>
          {/* The QA reviewer has the same list, with more columns, in check 2. */}
          {!mayReview && (
            <section className={CARD}>
              <h2 className={LABEL}>Prior related deviations</h2>
              <Suspense fallback={<p className="mt-1 text-sm text-muted">Searching…</p>}>
                <OtherDeviations related={related} />
              </Suspense>
            </section>
          )}
        </aside>
      </div>

    </div>
  );
}

// The operator's cause and correction, read-only: two blocks when they were
// written separately, one for an investigation recorded before the split.
function CauseAndCorrection({ investigated }: { investigated: NonNullable<ReturnType<typeof stagesFor>["investigated"]> }) {
  const type = investigated.causeType ? causeLabel(investigated.causeType) : null;
  if (!investigated.cause)
    return (
      <>
        <h2 className="text-base font-semibold">Cause and correction</h2>
        {type && <p className="mt-1 text-sm text-muted">Cause type: {type}</p>}
        <p className="mt-2 whitespace-pre-wrap text-sm">{investigated.text}</p>
      </>
    );
  return (
    <>
      <h2 className="text-base font-semibold">
        Cause
        {type && <span className="ml-3 text-sm font-normal text-muted">{type}</span>}
      </h2>
      <p className="mt-1 whitespace-pre-wrap text-sm">{investigated.cause}</p>
      <h2 className="mt-4 text-base font-semibold">Correction</h2>
      <p className="mt-1 whitespace-pre-wrap text-sm">{investigated.correction}</p>
    </>
  );
}

// --- What QA sent back: all the operator ever sees of the review ---

async function Returned({ deviationId, by, at, note, ids, questions }: { deviationId: string; by: string | null; at: string | null; note: string | null; ids: number[]; questions: { text: string; label: string; href: string }[] }) {
  const challenges = (await challengesFor(deviationId)).filter((c) => ids.includes(c.id));
  const precedents = await precedentsById(challenges.map((c) => c.finding_id));
  return (
    <section className={CARD}>
      <h2 className="text-base font-semibold text-warn">
        Returned by QA
        <span className="ml-3 text-sm font-normal text-muted">{[by, at].filter(Boolean).join(" · ")}</span>
      </h2>
      {note && <p className="mt-2 whitespace-pre-wrap text-sm">{note}</p>}
      {questions.length > 0 && (
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm">
          {questions.map((q, i) => (
            <li key={i}>
              {q.text}{" "}
              <Link href={`${q.href}${q.href.includes("?") ? "&" : "?"}from=${deviationId}`} className="whitespace-nowrap font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
                {q.label}
              </Link>
            </li>
          ))}
        </ol>
      )}
      {challenges.length > 0 && (
        <ul className="mt-3 space-y-3">
          {challenges.map((c) => (
            <ChallengeCard key={c.id} challenge={c} precedent={precedents.get(c.finding_id)} />
          ))}
        </ul>
      )}
    </section>
  );
}

// --- QA review: three checks, then approve or return ---

function BatchTable({ id, batches, operator }: { id: string; batches: Review["batches"]; operator?: boolean }) {
  return (
    <table className="mt-1 w-full text-left text-sm">
      <thead className="border-b border-line text-xs text-muted">
        <tr>
          <th className="py-1 pr-4 font-medium">Batch</th>
          <th className="py-1 pr-4 font-medium">Status</th>
          <th className="py-1 pr-4 font-medium">Shares</th>
          {operator && <th className="py-1 font-medium">Operator</th>}
          <th className="py-1 pl-3 text-right font-medium">Send back</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {batches.map((b) => (
          <SendBackRow
            key={b.id}
            colSpan={operator ? 4 : 3}
            label={b.id}
            href={`/records/sap/${b.id}`}
            question={`${b.id} (${b.status.toLowerCase()}) shares: ${b.reasons[0]?.replace(/^Same /, "") ?? "a lot or equipment"}. How was it assessed?`}
          >
            <td className="py-1 pr-4">
              <Link href={`/records/sap/${b.id}?from=${id}`} className="whitespace-nowrap font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
                {b.id}
              </Link>
            </td>
            <td className={`whitespace-nowrap py-1 pr-4 ${b.released ? "font-medium" : "text-muted"}`}>{b.status}</td>
            <td className="w-full max-w-0 truncate py-1 pr-4 text-muted" title={b.reasons.join(" · ")}>{b.reasons.join(" · ")}</td>
            {operator && <td className={`whitespace-nowrap py-1 ${b.flagged ? "font-medium" : "text-muted"}`}>{b.flagged ? "Flagged" : "Not flagged"}</td>}
          </SendBackRow>
        ))}
      </tbody>
    </table>
  );
}

function ReviewChecks({ id, review, third, pattern }: { id: string; review: Review; third: React.ReactNode; pattern?: CausePattern | null }) {
  const line = patternLine(pattern ?? null);
  // Released batches the operator was shown and did not flag. Ones the cause
  // type left out are marked in the table, not counted as missed.
  const missed = review.batches.filter((b) => b.released && b.sharesLot && b.listed && !b.flagged).length;
  // What the operator was shown for their cause type; the rest stays one click
  // away, so a wrong cause type cannot hide a batch from the reviewer. An
  // investigation the site wrote up before Trace has no cause type: all shown.
  const shown = review.causeType ? batchesForCause(review.batches.filter((b) => b.listed), review.causeType) : review.batches;
  const rest = review.causeType ? review.batches.filter((b) => !b.listed) : [];
  return (
    <ol className="mt-3 space-y-5">
      <li>
        <h3 className="text-sm font-semibold">
          1. Other batches
          {review.causeType && <span className="ml-3 font-normal text-muted">Cause type: {causeLabel(review.causeType)}</span>}
          {missed > 0 && <span className="ml-3 font-medium text-warn">{plural(missed, "released batch", "released batches")} not flagged</span>}
        </h3>
        {shown.length === 0 ? (
          <p className="mt-1 text-sm text-muted">{review.causeType && !needsOtherBatches(review.causeType) ? "None shown to the operator" : "None share a lot or equipment"}</p>
        ) : (
          <BatchTable id={id} batches={shown} operator />
        )}
        {rest.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm text-muted">
              {plural(rest.length, "other batch shares", "other batches share")} a lot or equipment, not shown to the operator
            </summary>
            <BatchTable id={id} batches={rest} />
          </details>
        )}
      </li>
      <li>
        <h3 className="text-sm font-semibold">
          2. Occurred before
          {review.before.length > 0 && <span className="ml-3 font-medium">{plural(review.before.length, "time")}</span>}
        </h3>
        {line && (
          <p className="mt-1 text-sm">
            {line}
            {pattern?.consider_capa && <span className="ml-3 font-medium text-warn">Consider a CAPA</span>}
          </p>
        )}
        {review.before.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No earlier occurrence found</p>
        ) : (
          <table className="mt-1 w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="py-1 pr-4 font-medium">Deviation</th>
                <th className="py-1 pr-4 font-medium">Raised</th>
                <th className="py-1 pr-4 font-medium">Linked by</th>
                <th className="py-1 pr-4 font-medium">Cause recorded</th>
                <th className="py-1 pr-4 font-medium">CAPA</th>
                <th className="py-1 font-medium">Came back</th>
                <th className="py-1 pl-3 text-right font-medium">Send back</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {review.before.map((b) => (
                <SendBackRow
                  key={b.id}
                  colSpan={6}
                  label={b.id}
                  href={`/library/${b.id}`}
                  question={`${b.id} was closed as ${(b.causeType ?? "no recorded cause").toLowerCase()}${b.cameBack ? ` and came back after ${b.cameBack.days} days` : ""}. What is different about the cause or correction this time?`}
                >
                  <td className="py-1 pr-4">
                    <Link href={`/library/${b.id}`} className="whitespace-nowrap font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
                      {b.id}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap py-1 pr-4">{formatDate(b.raised)}</td>
                  <td className="py-1 pr-4 text-muted">{b.linkedBy.join(" · ")}</td>
                  <td className="py-1 pr-4">
                    {b.causeType && <span className="font-medium">{b.causeType}. </span>}
                    {b.cause ?? <span className="text-muted">None</span>}
                  </td>
                  <td className="whitespace-nowrap py-1 pr-4">{b.capa ? b.capa.split(":")[0] : <span className="text-muted">None</span>}</td>
                  <td className="whitespace-nowrap py-1 font-medium text-warn">{b.cameBack ? `After ${b.cameBack.days} days` : ""}</td>
                </SendBackRow>
              ))}
            </tbody>
          </table>
        )}
      </li>
      <li>
        <h3 className="text-sm font-semibold">3. What FDA has said</h3>
        {third}
      </li>
    </ol>
  );
}

async function QaReview({ deviation, review, pattern }: { deviation: Deviation; review: Review; pattern: CausePattern | null }) {
  const id = deviation.id;
  // Checked: the reviewer has run the FDA check on this submission.
  const checked = await hasEvaluation(id);
  const challenges = checked ? (await challengesFor(id)).filter((c) => c.status === "open") : [];
  const precedents = await precedentsById(challenges.map((c) => c.finding_id));
  return (
    <>
      <ReviewChecks
        id={id}
        review={review}
        pattern={pattern}
        third={
          !checked ? (
            <FdaCheck action={checkFdaFindings} deviationId={id} />
          ) : challenges.length === 0 ? (
            <p className="mt-1 text-sm text-muted">No related FDA findings</p>
          ) : (
            <ul className="mt-2 space-y-3">
              {challenges.map((c) => (
                <ChallengeCard
                  key={c.id}
                  challenge={c}
                  precedent={precedents.get(c.finding_id)}
                  control={<input form="return" type="checkbox" name="challenge" value={c.id} aria-label="Attach to the return" className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]" />}
                />
              ))}
            </ul>
          )
        }
      />
      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">
          CAPA
        </h3>
        {deviation.capa ? (
          <p className="mt-1 text-sm">
            <span className="font-mono text-xs font-medium">{deviation.capa.id}</span> opened {formatDate(deviation.capa.opened_on)} · {deviation.capa.action}
          </p>
        ) : (
          <form action={openCapaForDeviation} className="mt-1 flex items-end gap-2">
            <input type="hidden" name="deviation_id" value={id} />
            <label className="min-w-0 flex-1 text-xs font-medium text-muted">
              Action
              <input name="action" required className="mt-1 block w-full rounded border border-line bg-surface px-2.5 py-1 text-sm font-normal text-ink" />
            </label>
            <SubmitButton kind="plain">Open a CAPA</SubmitButton>
          </form>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-4 border-t border-line pt-4">
        <form action={approveInvestigation}>
          <input type="hidden" name="deviation_id" value={id} />
          <SubmitButton>Approve</SubmitButton>
        </form>
        <form id="return" action={returnInvestigation} className="flex min-w-0 flex-1 items-end gap-2">
          <input type="hidden" name="deviation_id" value={id} />
          <label className="min-w-0 flex-1 text-xs font-medium text-muted">
            Note
            <input name="note" className="mt-1 block w-full rounded border border-line bg-surface px-2.5 py-1 text-sm font-normal text-ink" />
          </label>
          <SubmitButton kind="plain">Return</SubmitButton>
        </form>
      </div>
    </>
  );
}

// --- Prior related deviations: the cause recorded and what was done ---

async function OtherDeviations({ related }: { related: Promise<Related[]> }) {
  const found = await related;
  if (found.length === 0) return <p className="mt-1 text-sm text-muted">None found</p>;
  // The same problem before (a shared record and a similar description), then
  // the weaker matches, folded.
  const same = found.filter((f) => f.strong);
  const similar = found.filter((f) => !f.strong);
  const causes = [...new Set(same.map((f) => f.deviation.stated_root_cause_category ?? "No cause recorded"))];
  const capas = same.filter((f) => f.deviation.capa).length;
  return (
    <>
      {same.length > 0 && (
        <p className="mt-1 text-sm font-medium">
          {[
            same.length === 1 ? "Once before" : `${same.length} times before`,
            same.length > 1 && (causes.length === 1 ? `${causes[0]} each time` : `${causes.length} different causes`),
            capas === 0 ? "no CAPA" : `${capas} with a CAPA`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <PastList items={same} />
      {similar.length > 0 &&
        (same.length === 0 ? (
          <PastList items={similar} />
        ) : (
          <details className="mt-2">
            <summary className="text-xs font-medium text-muted">{similar.length} less similar</summary>
            <PastList items={similar} />
          </details>
        ))}
    </>
  );
}

// One earlier deviation per entry: what it was, the cause recorded, what was done.
function PastList({ items }: { items: Related[] }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {items.map(({ deviation: d, reasons }) => {
        const s = stagesFor(d);
        return (
          <li key={d.id} className="py-2 text-sm first:pt-0 last:pb-0" title={reasons.join(" · ")}>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <Link href={d.state === "Closed" ? `/library/${d.id}` : `/deviations/${d.id}`} className="font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
                {d.id}
              </Link>
              <span className="text-xs text-muted">{formatDate(d.raised_at)}</span>
            </p>
            <p className="mt-0.5">
              {d.stated_root_cause_category ? <span className="font-medium">{d.stated_root_cause_category}. </span> : null}
              {s.correction ?? s.cause ?? "Nothing recorded"}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
