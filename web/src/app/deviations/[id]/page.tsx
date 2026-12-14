import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { approveInvestigation, checkFdaFindings, editInvestigation, openCapaForDeviation, returnInvestigation, runTrace, saveCause, saveDraft } from "@/app/actions";
import { ClockBar, PriorityPill, StatusPill } from "@/components/badges";
import { CauseForm } from "@/components/cause-form";
import { ChallengeCard } from "@/components/challenge-card";
import { FdaCheck } from "@/components/fda-check";
import { ProgressLine, type Point } from "@/components/progress-line";
import { RecordMap } from "@/components/record-map";
import { SubmitButton } from "@/components/submit-button";
import { TraceButton } from "@/components/trace-button";
import { causeLabel } from "@/lib/cause";
import { challengesFor } from "@/lib/challenge-store";
import { hasEvaluation } from "@/lib/evaluator";
import { CLASSIFICATION_LABEL, formatDate, formatDateTime, plural, siteTime } from "@/lib/format";
import { gatherEvidence } from "@/lib/gather";
import { patternLine, timesBeforeLine, type CausePattern } from "@/lib/pattern";
import { causePattern, earlierForOpen } from "@/lib/pattern-store";
import { precedentsById } from "@/lib/precedents";
import { assess } from "@/lib/queue";
import { recordMap } from "@/lib/record-map";
import { relatedFor, type Related } from "@/lib/related";
import type { Review } from "@/lib/review";
import { reviewData } from "@/lib/review-data";
import { approvalBlock, canWork, CLOCK_DAYS } from "@/lib/rules";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";
import type { Deviation, Site, Stages } from "@/lib/site/types";
import { governingSection } from "@/lib/sop";
import { returnedByQa, stagesFor, statusOf } from "@/lib/stages";
import { canTrace } from "@/lib/trace";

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
  // A deviation with no process step (storage, utilities, the lab) has no SOP
  // at this site, so none is looked up and no SOP block is shown.
  const saved = deviation.steps?.trace ?? null;
  const [earlier, section, pattern, traceable] = await Promise.all([earlierForOpen(), deviation.step ? governingSection(id, productSop) : null, causePattern(id), saved ? true : canTrace(id)]);
  // Trace: the saved result once it has run, the button until then, nothing
  // when the deviation has not occurred often enough.
  const trace = saved ? <TraceResult id={id} site={site} trace={saved} /> : traceable ? <TraceButton action={runTrace} deviationId={id} /> : null;
  const { clock, affected, priority } = assess(site, deviation, earlier);
  const evidence = gatherEvidence(site, deviation);
  const stages = stagesFor(deviation);
  const status = statusOf(deviation);
  const name = (pid: string | null) => site.people.find((p) => p.id === pid)?.name ?? null;
  const equipment = site.equipment.find((e) => e.id === deviation.equipment_id);
  const related = relatedFor(site, deviation);

  const mayWork = canWork(deviation, session.person);
  const draft = deviation.steps?.draft ?? null; // the operator's unsubmitted text; never shown to QA
  const mayReview = !approvalBlock(deviation, session.person);
  const qa = mayReview ? await reviewData(site, deviation, affected) : null;
  const lastReturn = stages.returns.at(-1) ?? null;
  // A return by QA opens the investigation again until the operator resubmits.
  const returned = returnedByQa(deviation);
  // Investigated ticks once the investigation is with QA; the last point shows the date the 30 days end.
  const submitted = deviation.state === "Awaiting QA approval";
  const due = new Date(siteTime(deviation.raised_at.slice(0, 10)).getTime() + CLOCK_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const points: Point[] = [
    { key: "raised", label: "Raised", done: true, who: name(deviation.raised_by), when: formatDate(deviation.raised_at) },
    { key: "investigated", label: "Investigated", done: submitted, who: submitted ? name(stages.investigated?.by ?? null) : null, when: submitted ? moment(stages.investigated?.at ?? null) : null },
    { key: "approved", label: "QA approved", done: false, when: `Due ${formatDate(due)}` },
  ];
  const mayEdit = submitted && session.person.id === deviation.owner;

  const sop = !deviation.step ? null : (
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
  );
  const map = (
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
  );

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

      {mayReview ? (
        <>
          {/* Split screen: what the operator did and the reviewer's calls on the left; what the records show on the right. */}
          <div className="grid items-start gap-x-8 gap-y-5 xl:grid-cols-2">
            <div className="min-w-0 space-y-5">
              {stages.investigated && (
                <section className={CARD}>
                  <p className="text-sm text-muted">
                    From <span className="font-medium text-ink">{name(stages.investigated.by) ?? name(deviation.owner) ?? "the owner"}</span>, operator
                    {stages.investigated.at ? ` · ${moment(stages.investigated.at)}` : ""}
                  </p>
                  <div className="mt-3">
                    <CauseAndCorrection investigated={stages.investigated} />
                  </div>
                </section>
              )}
              {sop}
              <QaDecision deviation={deviation} />
            </div>
            <section aria-label="Investigation" className="min-w-0 rounded-md bg-paper px-4 pb-2 pt-3">
              <h2 className="text-base font-semibold">Investigation</h2>
              <ReviewChecks id={id} review={qa!.review} pattern={qa!.pattern} trace={trace} />
              <div className="border-t border-line py-2.5 pl-6">
                <h3 className={LABEL}>Linked FDA case</h3>
                <Suspense fallback={null}>
                  <FdaCase id={id} />
                </Suspense>
              </div>
            </section>
          </div>
          {map}
        </>
      ) : (
        <>
      {/* Split screen: the operator's own work on the left, what the records show on the right. */}
      <div className="grid items-start gap-x-8 gap-y-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          {returned && lastReturn && (
            <Suspense fallback={null}>
              <Returned deviationId={id} by={name(lastReturn.by)} at={moment(lastReturn.at)} note={lastReturn.note} ids={lastReturn.challenges} />
            </Suspense>
          )}

          {mayWork ? (
            <>
              <section className={CARD}>
                <CauseForm key={stages.investigated?.at ?? "new"} action={saveCause} saveDraft={saveDraft} deviationId={id} cause={draft?.cause ?? stages.investigated?.cause ?? stages.investigated?.text ?? ""} correction={draft?.correction ?? stages.investigated?.correction ?? ""} causeType={draft ? draft.causeType : (stages.investigated?.causeType ?? null)} />
              </section>
            </>
          ) : stages.investigated ? (
            <section className={CARD}>
              <CauseAndCorrection investigated={stages.investigated} />
              {mayEdit && (
                <form action={editInvestigation} className="mt-3">
                  <input type="hidden" name="deviation_id" value={id} />
                  <button type="submit" className="rounded border border-line bg-surface px-3 py-1 text-sm font-medium hover:bg-paper">
                    Edit
                  </button>
                </form>
              )}
              {deviation.capa && (
                <p className="mt-1 text-sm">
                  <span className="font-medium">{deviation.capa.id} opened</span> · {deviation.capa.action}
                </p>
              )}
            </section>
          ) : null}
          {sop}
        </div>

        <aside aria-label="Context" className="min-w-0 rounded-md bg-paper px-4 pb-4 pt-3">
          <h2 className="text-base font-semibold">Context</h2>
          <div className="mt-3 space-y-4">
            <section className={CARD}>
              <h3 className={LABEL}>Prior related deviations</h3>
              <Suspense fallback={<p className="mt-1 text-sm text-muted">Searching…</p>}>
                <OtherDeviations related={related} pattern={pattern} trace={trace} past={site.deviations.filter((d) => pattern?.earlier_ids.includes(d.id))} />
              </Suspense>
            </section>
            <section className={CARD}>
              <h3 className={LABEL}>Other batches</h3>
              {affected.length === 0 ? (
                <p className="mt-1 text-sm text-muted">No other batches share the lot or equipment</p>
              ) : (
                <details className="group mt-1">
                  <summary className="flex cursor-pointer list-none items-baseline gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">{plural(affected.length, "batch shares", "batches share")} the lot or equipment</span>
                    <span className="text-xs font-medium text-accent group-open:hidden">Show</span>
                    <span className="hidden text-xs font-medium text-accent group-open:inline">Hide</span>
                  </summary>
                  <div className="mt-2">
                    <BatchTable id={id} batches={affected.map((a) => ({ id: a.batch.id, status: a.batch.status, reasons: a.reasons }))} />
                  </div>
                </details>
              )}
            </section>
          </div>
        </aside>
      </div>
          {map}
        </>
      )}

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

async function Returned({ deviationId, by, at, note, ids }: { deviationId: string; by: string | null; at: string | null; note: string | null; ids: number[] }) {
  const challenges = (await challengesFor(deviationId)).filter((c) => ids.includes(c.id));
  const precedents = await precedentsById(challenges.map((c) => c.finding_id));
  return (
    <section className={CARD}>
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

// The Investigation column is the QA reviewer's: it shows only when the rows carry it.
function BatchTable({ id, batches }: { id: string; batches: { id: string; status: string; reasons: string[]; flagged?: boolean; assessed?: boolean }[] }) {
  const reviewed = batches.some((b) => b.assessed !== undefined);
  return (
    <table className="w-full text-left text-sm">
      <thead className="border-b border-line text-xs text-muted">
        <tr>
          <th className="py-1 pr-4 font-medium">Batch</th>
          <th className="py-1 pr-4 font-medium">Status</th>
          <th className="py-1 pr-4 font-medium">Shares</th>
          {reviewed && <th className="py-1 font-medium">Investigation</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {batches.map((b) => (
          <tr key={b.id} className="align-top">
            <td className="py-1 pr-4">
              <Link href={`/records/sap/${b.id}?from=${id}`} className="whitespace-nowrap font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
                {b.id}
              </Link>
            </td>
            <td className="whitespace-nowrap py-1 pr-4">{b.status}</td>
            <td className="w-full max-w-0 truncate py-1 pr-4 text-muted" title={b.reasons.join(" · ")}>{b.reasons.join(" · ")}</td>
            {reviewed && <td className={`whitespace-nowrap py-1 ${b.assessed && !b.flagged ? "text-muted" : "font-medium"}`}>{b.flagged ? "Flagged" : b.assessed ? "Assessed" : "Not assessed"}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Deviation and batch numbers in Trace's text link to their records.
function withLinks(text: string, id: string, site: Site) {
  return text.split(/(DEV-\d{4}-\d{4}|B\d{2}-\d{4})/).map((part, i) => {
    const deviation = part.startsWith("DEV-") ? site.deviations.find((d) => d.id === part) : null;
    const batch = !deviation && site.batch_records.some((b) => b.id === part);
    const href = deviation ? (deviation.state === "Closed" ? `/library/${part}` : `/deviations/${part}`) : batch ? `/records/sap/${part}?from=${id}` : null;
    return href ? (
      <Link key={i} href={href} className="whitespace-nowrap font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
        {part}
      </Link>
    ) : (
      part
    );
  });
}

// What the Trace call found across the earlier occurrences: a lead, never a
// cause. The operator still writes the cause.
function TraceResult({ id, site, trace }: { id: string; site: Site; trace: NonNullable<Stages["trace"]> }) {
  if (!trace.found) return <p className="mt-2 text-sm text-muted">Nothing in the records sets these batches apart.</p>;
  const item = (label: string, text: string) => (
    <div>
      <dt className={LABEL}>{label}</dt>
      <dd className="mt-0.5">{withLinks(text, id, site)}</dd>
    </div>
  );
  return (
    <div className="mt-3 text-sm">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold">Trace</span>
        <span className="text-xs text-muted">A lead to check, not a confirmed cause</span>
      </p>
      <dl className="mt-1.5 space-y-2">
        <div>
          <dt className={LABEL}>In common</dt>
          <dd className="mt-0.5 font-medium">{withLinks(trace.common_factor, id, site)}</dd>
          {trace.evidence.slice(0, 3).map((line) => (
            <dd key={line} className="mt-1 text-muted">
              {withLinks(line, id, site)}
            </dd>
          ))}
        </div>
        {item("Earlier investigations", trace.earlier_investigations)}
        {item("Check next", trace.check_next)}
      </dl>
    </div>
  );
}

// One signal of the QA review: a label and one line of counts from the
// records. The whole row opens the list behind it, closed until then. under
// sits directly beneath the line, always visible.
function Signal({ label, line, under, children }: { label: string; line: string; under?: React.ReactNode; children?: React.ReactNode }) {
  const words = (
    <>
      <span className="block text-xs font-medium text-muted">{label}</span>
      <span className="mt-0.5 block text-sm font-medium">{line}</span>
    </>
  );
  const below = under ? <div className="-mt-2.5 pb-2.5 pl-6">{under}</div> : null;
  if (!children)
    return (
      <div className="border-t border-line">
        <div className="py-2.5 pl-6">{words}</div>
        {below}
      </div>
    );
  return (
    <div className="border-t border-line">
      <details className="group peer">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded py-2.5 hover:bg-paper [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="w-4 shrink-0 text-center text-[10px] text-muted group-open:rotate-90">▶</span>
          <span className="min-w-0 flex-1">{words}</span>
          <span className="pr-2 text-xs font-medium text-accent group-open:hidden">Show</span>
          <span className="hidden pr-2 text-xs font-medium text-accent group-open:inline">Hide</span>
        </summary>
        {below}
        <div className="pb-3 pl-6">{children}</div>
      </details>
      {below && <div className="peer-open:hidden">{below}</div>}
    </div>
  );
}

function ReviewChecks({ id, review, pattern, trace }: { id: string; review: Review; pattern?: CausePattern | null; trace: React.ReactNode }) {
  const notAssessed = review.batches.filter((b) => !b.assessed).length;
  const released = review.batches.filter((b) => b.released).length;
  return (
    <div className="mt-2">
      <Signal label="Occurred before" line={patternLine(pattern ?? null) ?? "First of its kind"} under={trace ?? undefined}>
        {review.before.length > 0 && (
          <ul className="divide-y divide-line text-sm">
            {review.before.map((b) => (
              <li key={b.id} className="py-2 first:pt-0">
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <Link href={`/library/${b.id}`} className="font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
                    {b.id}
                  </Link>
                  <span className="text-muted">{formatDate(b.raised)}</span>
                  <span className="font-medium">{b.causeType ?? "No cause type"}</span>
                </p>
                {b.cause && <p className="mt-0.5">{b.cause}</p>}
                <p className="mt-0.5 text-xs text-muted">
                  {b.capa ? `Escalation ${b.capa.split(":")[0]}` : "No escalation"}
                  {b.cameBack ? ` · came back after ${b.cameBack.days} days` : ""} · {b.linkedBy.join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Signal>
      <Signal
        label="Other batches"
        line={
          review.batches.length === 0
            ? "No other batches share the lot or equipment"
            : `${plural(review.batches.length, "batch shares", "batches share")} the lot or equipment, ${released} already released, ${notAssessed} not assessed`
        }
      >
        {review.batches.length > 0 && <BatchTable id={id} batches={review.batches} />}
      </Signal>
    </div>
  );
}

// The FDA check, beside the SOP. It runs only when the reviewer presses the
// button; a finding can be ticked to go back with a return.
async function FdaCase({ id }: { id: string }) {
  if (!(await hasEvaluation(id))) return <FdaCheck action={checkFdaFindings} deviationId={id} />;
  const challenges = await challengesFor(id);
  if (challenges.length === 0) return <p className="mt-1 text-sm text-muted">No related FDA findings</p>;
  const precedents = await precedentsById(challenges.map((c) => c.finding_id));
  const card = (c: (typeof challenges)[number]) => (
    <ChallengeCard
      key={c.id}
      challenge={c}
      precedent={precedents.get(c.finding_id)}
      control={<input form="return" type="checkbox" name="challenge" value={c.id} aria-label="Attach to the return" className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]" />}
    />
  );
  // One case shows; any others wait behind "Show N more".
  const [first, ...more] = challenges;
  return (
    <>
      <ul className="mt-2">{card(first)}</ul>
      {more.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-medium text-accent">Show {more.length} more</summary>
          <ul className="mt-2 space-y-3">{more.map(card)}</ul>
        </details>
      )}
    </>
  );
}

// The reviewer's two separate calls: whether the
// site needs a wider fix (Escalation), and whether this investigation is
// complete (Decision). The decision is first: every deviation needs one.
async function QaDecision({ deviation }: { deviation: Deviation }) {
  const id = deviation.id;
  const findings = (await hasEvaluation(id)) ? (await challengesFor(id)).length : 0;
  const FIELD = "mt-1 block w-full rounded border border-line bg-surface px-2.5 py-1 text-sm font-normal text-ink";
  return (
    <>
      <div className={CARD}>
        <h3 className="text-sm font-semibold">Decision</h3>
        <div className="mt-1 flex flex-wrap items-end gap-4">
          <form action={approveInvestigation}>
            <input type="hidden" name="deviation_id" value={id} />
            <SubmitButton>Approve</SubmitButton>
          </form>
          <form id="return" action={returnInvestigation} className="flex min-w-0 flex-1 items-end gap-2">
            <input type="hidden" name="deviation_id" value={id} />
            <label className="min-w-0 flex-1 text-xs font-medium text-muted">
              Reason for return
              <input name="note" required={findings === 0} className={FIELD} />
            </label>
            <SubmitButton kind="plain">{findings ? "Return with ticked findings" : "Return"}</SubmitButton>
          </form>
        </div>
      </div>
      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">Escalation</h3>
        {deviation.capa ? (
          <p className="mt-1 text-sm">
            Escalated {formatDate(deviation.capa.opened_on)} · <span className="font-mono text-xs font-medium">{deviation.capa.id}</span> · {deviation.capa.action}
          </p>
        ) : (
          <form action={openCapaForDeviation} className="mt-1 flex items-end gap-2">
            <input type="hidden" name="deviation_id" value={id} />
            <label className="min-w-0 flex-1 text-xs font-medium text-muted">
              What needs fixing
              <input name="action" required className={FIELD} />
            </label>
            <SubmitButton kind="plain">Escalate</SubmitButton>
          </form>
        )}
      </div>
    </>
  );
}

// --- Prior related deviations: the cause recorded and what was done ---

// The headline and the list under it come from cause_pattern, the same source
// as the QA review's "Occurred before", so the count equals the rows listed.
// Whatever else the search found sits under "N less similar".
async function OtherDeviations({ related, pattern, trace, past }: { related: Promise<Related[]>; pattern: CausePattern | null; trace: React.ReactNode; past: Deviation[] }) {
  const same = [...past].sort((a, b) => b.raised_at.localeCompare(a.raised_at)).map((deviation) => ({ deviation, reasons: [] as string[] }));
  const similar = (await related).filter((f) => !same.some((x) => x.deviation.id === f.deviation.id));
  if (same.length === 0 && similar.length === 0 && !trace) return <p className="mt-1 text-sm text-muted">None found</p>;
  return (
    <>
      {same.length > 0 && <p className="mt-1 text-sm font-medium">{timesBeforeLine(pattern)}</p>}
      {trace}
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
function PastList({ items }: { items: Pick<Related, "deviation" | "reasons">[] }) {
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
