import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { approveInvestigation, confirmBatches, openCapaForDeviation, recommendAction, returnInvestigation, saveCause } from "@/app/actions";
import { ClockBar, PriorityPill, StatusPill } from "@/components/badges";
import { CauseForm } from "@/components/cause-form";
import { ChallengeCard } from "@/components/challenge-card";
import { ProgressLine, type Point } from "@/components/progress-line";
import { RecordMap } from "@/components/record-map";
import { SubmitButton } from "@/components/submit-button";
import { batchesForCause, causeLabel, needsOtherBatches } from "@/lib/cause";
import { challengesFor } from "@/lib/challenge-store";
import { ensureEvaluation } from "@/lib/evaluator";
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
import type { Deviation, Site } from "@/lib/site/types";
import { governingSection } from "@/lib/sop";
import { returnedByQa, stagesFor, statusOf } from "@/lib/stages";

export const dynamic = "force-dynamic";
export const maxDuration = 180; // the evaluator can run from this page

const CARD = "rounded-xl border border-line bg-surface p-5";
const LABEL = "text-xs font-medium uppercase tracking-wide text-muted";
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
  const recommended = deviation.steps?.recommended ?? null;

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
    <div className="space-y-4">
      <header className={CARD}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="font-mono text-sm text-muted">{deviation.id}</span>
          <PriorityPill priority={priority} />
          <StatusPill status={status} />
          <span className="text-sm text-muted">
            {deviation.classification ? CLASSIFICATION_LABEL[deviation.classification] : "Not classified"} · {name(deviation.owner) ?? "No owner"}
          </span>
          <span className="ml-auto">
            <ClockBar clock={clock} />
          </span>
        </div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">{deviation.title ?? deviation.id}</h1>
        <p className="mt-1 text-sm text-muted">
          {formatDateTime(deviation.raised_at)}
          {deviation.batch_id ? ` · Batch ${deviation.batch_id}` : ""}
          {equipment ? ` · ${equipment.name} (${equipment.id})` : ""}
        </p>
        <div className="mt-5">
          <ProgressLine label="Progress" points={points} />
        </div>
        <dl className="mt-5 grid gap-x-8 gap-y-3 border-t border-line pt-4 md:grid-cols-2">
          <div>
            <dt className={LABEL}>Description</dt>
            <dd className="mt-1 text-sm">{deviation.description}</dd>
          </div>
          {stages.immediateAction && (
            <div>
              <dt className={LABEL}>Immediate action</dt>
              <dd className="mt-1 text-sm">{stages.immediateAction}</dd>
            </div>
          )}
        </dl>
      </header>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          {returned && lastReturn && (
            <Suspense fallback={null}>
              <Returned deviationId={id} by={name(lastReturn.by)} at={moment(lastReturn.at)} note={lastReturn.note} ids={lastReturn.challenges} />
            </Suspense>
          )}

          {mayReview ? (
            <section className={CARD}>
              <h2 className="text-base font-semibold">QA review</h2>
              <Suspense fallback={<ReviewChecks id={id} review={qa!.review} pattern={qa!.pattern} third={<p className="mt-1 text-sm text-muted">Checking…</p>} />}>
                <QaReview site={site} deviation={deviation} review={qa!.review} pattern={qa!.pattern} />
              </Suspense>
            </section>
          ) : mayWork ? (
            <>
              <section className={CARD}>
                <CauseForm key={stages.investigated?.at ?? "new"} action={saveCause} deviationId={id} text={stages.investigated?.text ?? ""} causeType={stages.investigated?.causeType ?? null} capa={stages.investigated?.capa ?? null} />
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
                            <th className="py-1.5 pr-4 font-medium">Batch</th>
                            <th className="py-1.5 pr-4 font-medium">Status</th>
                            <th className="py-1.5 pr-4 font-medium">Shares</th>
                            <th className="py-1.5 text-right font-medium">Flag</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {toConfirm.map((a) => (
                            <tr key={a.batch.id} className="align-top">
                              <td className="py-1.5 pr-4">
                                <Link href={`/records/sap/${a.batch.id}?from=${id}`} className="whitespace-nowrap font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                                  {a.batch.id}
                                </Link>
                              </td>
                              <td className={`whitespace-nowrap py-1.5 pr-4 ${a.batch.status === "Released" ? "font-medium" : "text-muted"}`}>{a.batch.status}</td>
                              <td className="py-1.5 pr-4 text-muted">{a.reasons.join(" · ")}</td>
                              <td className="py-1.5 text-right">
                                <input type="checkbox" name="flagged" value={a.batch.id} aria-label={`Flag ${a.batch.id}`} className="size-4 accent-[var(--color-danger)]" />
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
              <h2 className="text-base font-semibold">Cause and correction</h2>
              {stages.investigated.causeType && <p className="mt-1 text-sm text-muted">Cause type: {causeLabel(stages.investigated.causeType)}</p>}
              <p className="mt-2 whitespace-pre-wrap text-sm">{stages.investigated.text}</p>
              {stages.investigated.capa && (
                <p className="mt-3 text-sm">
                  <span className="font-medium">CAPA recommended</span>
                  {stages.investigated.capa.reason ? ` · ${stages.investigated.capa.reason}` : ""}
                </p>
              )}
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

        <aside className="space-y-4">
          <section className="rounded-xl border border-line bg-surface p-4">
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
          {mayWork && (
            <section className="rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className={LABEL}>Recommended action</h2>
                <form action={recommendAction}>
                  <input type="hidden" name="deviation_id" value={id} />
                  <SubmitButton kind="plain">{recommended ? "Ask again" : "Recommend"}</SubmitButton>
                </form>
              </div>
              {recommended?.error && <p className="mt-2 text-sm font-medium text-danger">{recommended.error}</p>}
              {recommended && !recommended.error && (
                <>
                  {!recommended.covered && <p className="mt-2 text-sm font-medium text-warn">The SOPs and records do not cover this deviation</p>}
                  {recommended.steps.length === 0 ? (
                    recommended.covered && <p className="mt-2 text-sm text-muted">None found</p>
                  ) : (
                    <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
                      {recommended.steps.map((s, i) => (
                        <li key={i}>
                          {s.text}{" "}
                          <Link href={s.href} className="whitespace-nowrap font-mono text-[12px] font-medium text-accent underline-offset-2 hover:underline">
                            {s.source}
                          </Link>
                        </li>
                      ))}
                    </ol>
                  )}
                  <p className="mt-3 text-xs text-muted">Written by Claude from the linked records</p>
                </>
              )}
            </section>
          )}
        </aside>
      </div>

      <details className="rounded-xl border border-line bg-surface">
        <summary className="px-5 py-4 text-base font-semibold">
          Prior related deviations
        </summary>
        <div className="border-t border-line px-5 py-4">
          <Suspense fallback={<p className="text-sm text-muted">Searching…</p>}>
            <OtherDeviations related={related} />
          </Suspense>
        </div>
      </details>
    </div>
  );
}

// --- What QA sent back: all the operator ever sees of the review ---

async function Returned({ deviationId, by, at, note, ids }: { deviationId: string; by: string | null; at: string | null; note: string | null; ids: number[] }) {
  const challenges = (await challengesFor(deviationId)).filter((c) => ids.includes(c.id));
  const precedents = await precedentsById(challenges.map((c) => c.finding_id));
  return (
    <section className="rounded-xl border border-warn/50 bg-surface p-5">
      <h2 className="text-base font-semibold text-warn">
        Returned by QA
        <span className="ml-3 text-sm font-normal text-muted">{[by, at].filter(Boolean).join(" · ")}</span>
      </h2>
      {note && <p className="mt-2 whitespace-pre-wrap text-sm">{note}</p>}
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
          <th className="py-1.5 pr-4 font-medium">Batch</th>
          <th className="py-1.5 pr-4 font-medium">Status</th>
          <th className="py-1.5 pr-4 font-medium">Shares</th>
          {operator && <th className="py-1.5 font-medium">Operator</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {batches.map((b) => (
          <tr key={b.id} className="align-top">
            <td className="py-1.5 pr-4">
              <Link href={`/records/sap/${b.id}?from=${id}`} className="whitespace-nowrap font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                {b.id}
              </Link>
            </td>
            <td className={`whitespace-nowrap py-1.5 pr-4 ${b.released ? "font-medium" : "text-muted"}`}>{b.status}</td>
            <td className="py-1.5 pr-4 text-muted">{b.reasons.join(" · ")}</td>
            {operator && <td className={`whitespace-nowrap py-1.5 ${b.flagged ? "font-medium text-danger" : "text-muted"}`}>{b.flagged ? "Flagged" : "Not flagged"}</td>}
          </tr>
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
          {missed > 0 && <span className="ml-3 font-medium text-danger">{plural(missed, "released batch", "released batches")} not flagged</span>}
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
          {review.before.length > 0 && <span className="ml-3 font-medium text-danger">{plural(review.before.length, "time")}</span>}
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
                <th className="py-1.5 pr-4 font-medium">Deviation</th>
                <th className="py-1.5 pr-4 font-medium">Raised</th>
                <th className="py-1.5 pr-4 font-medium">Linked by</th>
                <th className="py-1.5 pr-4 font-medium">Cause recorded</th>
                <th className="py-1.5 pr-4 font-medium">CAPA</th>
                <th className="py-1.5 font-medium">Came back</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {review.before.map((b) => (
                <tr key={b.id} className="align-top">
                  <td className="py-1.5 pr-4">
                    <Link href={`/library/${b.id}`} className="whitespace-nowrap font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                      {b.id}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-4">{formatDate(b.raised)}</td>
                  <td className="py-1.5 pr-4 text-muted">{b.linkedBy.join(" · ")}</td>
                  <td className="py-1.5 pr-4">
                    {b.causeType && <span className="font-medium">{b.causeType}. </span>}
                    {b.cause ?? <span className="text-muted">None</span>}
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-4">{b.capa ? b.capa.split(":")[0] : <span className="text-muted">None</span>}</td>
                  <td className="whitespace-nowrap py-1.5 font-medium text-danger">{b.cameBack ? `After ${b.cameBack.days} days` : ""}</td>
                </tr>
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

async function QaReview({ site, deviation, review, pattern }: { site: Site; deviation: Deviation; review: Review; pattern: CausePattern | null }) {
  const id = deviation.id;
  const error = await ensureEvaluation(site, deviation, review);
  const recommended = stagesFor(deviation).investigated?.capa ?? null;
  const challenges = error ? [] : (await challengesFor(id)).filter((c) => c.status === "open");
  const precedents = await precedentsById(challenges.map((c) => c.finding_id));
  return (
    <>
      <ReviewChecks
        id={id}
        review={review}
        pattern={pattern}
        third={
          error ? (
            <p className="mt-1 text-sm font-medium text-danger">{error}</p>
          ) : challenges.length === 0 ? (
            <p className="mt-1 text-sm text-muted">No related FDA findings</p>
          ) : (
            <ul className="mt-2 space-y-3">
              {challenges.map((c) => (
                <ChallengeCard
                  key={c.id}
                  challenge={c}
                  precedent={precedents.get(c.finding_id)}
                  control={<input form="return" type="checkbox" name="challenge" value={c.id} aria-label="Attach to the return" className="mt-1 size-4 shrink-0 accent-[var(--color-warn)]" />}
                />
              ))}
            </ul>
          )
        }
      />
      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">
          CAPA
          {recommended && !deviation.capa && <span className="ml-3 font-medium text-warn">Recommended by the operator</span>}
        </h3>
        {deviation.capa ? (
          <p className="mt-1 text-sm">
            <span className="font-mono text-[13px] font-medium">{deviation.capa.id}</span> opened {formatDate(deviation.capa.opened_on)} · {deviation.capa.action}
          </p>
        ) : (
          <form action={openCapaForDeviation} className="mt-1 flex items-end gap-2">
            <input type="hidden" name="deviation_id" value={id} />
            <label className="min-w-0 flex-1 text-xs font-medium text-muted">
              Action
              <input name="action" required defaultValue={recommended?.reason ?? ""} className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-normal text-ink" />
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
            <input name="note" required={challenges.length === 0} className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-normal text-ink" />
          </label>
          <SubmitButton kind="plain">{challenges.length ? "Return with ticked findings" : "Return"}</SubmitButton>
        </form>
      </div>
    </>
  );
}

// --- Prior related deviations: the cause recorded and what was done ---

async function OtherDeviations({ related }: { related: Promise<Related[]> }) {
  const found = await related;
  if (found.length === 0) return <p className="text-sm text-muted">None found</p>;
  return (
    <ul className="divide-y divide-line">
      {found.map(({ deviation: d, reasons }) => {
        const s = stagesFor(d);
        return (
          <li key={d.id} className="py-3 first:pt-0 last:pb-0">
            <p className="flex flex-wrap items-baseline gap-x-3">
              <Link href={d.state === "Closed" ? `/library/${d.id}` : `/deviations/${d.id}`} className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                {d.id}
              </Link>
              <span className="font-medium">{d.title}</span>
              <span className="text-sm text-muted">{formatDate(d.raised_at)}</span>
            </p>
            <dl className="mt-1.5 grid gap-x-6 gap-y-1 text-sm md:grid-cols-[9rem_minmax(0,1fr)]">
              <dt className="text-muted">Linked by</dt>
              <dd>{reasons.join(" · ")}</dd>
              <dt className="text-muted">Cause recorded</dt>
              <dd>
                {d.stated_root_cause_category ? <span className="font-medium">{d.stated_root_cause_category}. </span> : null}
                {s.cause ?? "None"}
              </dd>
              <dt className="text-muted">What was done</dt>
              <dd>{s.correction ?? "None"}</dd>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
