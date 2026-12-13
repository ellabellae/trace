import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { approveInvestigation, returnInvestigation, sendForApproval } from "@/app/actions";
import { ClockBar, PriorityPill, StatusPill } from "@/components/badges";
import { EvaluatorPanel } from "@/components/evaluator-panel";
import { RecordMap } from "@/components/record-map";
import { StepForm, StepsStrip } from "@/components/steps-strip";
import { historyFor } from "@/lib/action-log";
import { challengesFor, gateBlock } from "@/lib/challenge-store";
import { CLASSIFICATION_LABEL, formatDate, formatDateTime, plural } from "@/lib/format";
import { gatherEvidence } from "@/lib/gather";
import { governingSection, nextActions } from "@/lib/guidance";
import { precedentsById } from "@/lib/precedents";
import { assess } from "@/lib/queue";
import { recordMap } from "@/lib/record-map";
import { allLinks, relatedFor } from "@/lib/related";
import { approvalBlock, canWork } from "@/lib/rules";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";
import { STEP_KEYS, type Deviation, type Site, type StepKey } from "@/lib/site/types";
import { CAUSE_TYPES, STEP_HELP, STEP_TITLE, currentStep, investigatorStepsDone, statusOf, stepsFor } from "@/lib/steps";

export const dynamic = "force-dynamic";
export const maxDuration = 180; // the Evaluator runs from this page

const PLACEHOLDER: Record<StepKey, string> = {
  contain: "What was done to the batch or equipment straight away.",
  cause: "The root cause and the evidence for it.",
  other_batches: "The outcome for each batch listed above.",
  correction: "The fix for this instance.",
  qa_approval: "",
};

export default async function DeviationPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session, site] = await Promise.all([params, requireSession(), getSite()]);
  const deviation = site.deviations.find((d) => d.id === id);
  if (!deviation) notFound();
  if (deviation.state === "Closed") redirect(`/library/${id}`); // a closed deviation lives in the Library

  const [links, challenges, history] = await Promise.all([allLinks(), challengesFor(id), historyFor(id)]);
  const precedents = await precedentsById(challenges.map((c) => c.finding_id));
  const { clock, affected, recurrence, priority } = assess(site, deviation, links);
  const evidence = gatherEvidence(site, deviation);
  const steps = stepsFor(deviation);
  const current = currentStep(steps);
  const status = statusOf(deviation);
  const mayWork = canWork(deviation, session.person);
  const name = (pid: string | null) => site.people.find((p) => p.id === pid)?.name ?? null;
  const high = priority.level === "High";
  const hasRun = history.some((h) => h.action === "evaluator_run");
  const openChallenges = challenges.filter((c) => c.status === "open").length;
  const governing = governingSection(site, deviation, evidence);
  const actions = nextActions(current, { deviation, evidence, affected, recurrence, governing, openChallenges });
  const equipment = site.equipment.find((e) => e.id === deviation.equipment_id);

  // --- The panel under the strip for each step ---
  const readOnly = (key: StepKey) => (
    <p className="mt-2 whitespace-pre-wrap text-sm">{steps[key].note ?? <span className="text-muted">Nothing recorded yet.</span>}</p>
  );
  const heading = (key: StepKey) => (
    <>
      <h2 className="text-base font-semibold">{STEP_TITLE[key]}</h2>
      <p className="text-sm text-muted">{STEP_HELP[key]}</p>
    </>
  );
  const form = (key: Exclude<StepKey, "qa_approval">) =>
    mayWork ? (
      <StepForm
        deviationId={id}
        step={key}
        note={steps[key].note}
        status={steps[key].status}
        placeholder={PLACEHOLDER[key]}
        causeTypes={key === "cause" ? CAUSE_TYPES : undefined}
        causeType={steps.cause.cause_type}
        capa={key === "correction" ? { recommended: deviation.capa_recommended, reason: deviation.capa_reason } : undefined}
        runsEvaluator={key === "cause" && high}
      />
    ) : (
      <>
        {readOnly(key)}
        {key === "cause" && steps.cause.cause_type && <p className="mt-1 text-sm text-muted">Cause type: {steps.cause.cause_type}</p>}
        {key === "correction" && deviation.capa_recommended && (
          <p className="mt-1 text-sm">
            <span className="font-medium">CAPA recommended.</span> {deviation.capa_reason}
          </p>
        )}
      </>
    );

  const gate = gateBlock(high, hasRun, challenges);
  const qaBlock = approvalBlock(deviation, session.person);
  const panels: Record<StepKey, React.ReactNode> = {
    contain: (
      <>
        {heading("contain")}
        {form("contain")}
      </>
    ),
    cause: (
      <>
        {heading("cause")}
        {form("cause")}
      </>
    ),
    other_batches: (
      <>
        {heading("other_batches")}
        {affected.length === 0 ? (
          <p className="mt-2 text-sm">Trace found no other batch that shares a material lot with this one or ran next to it on the equipment.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line text-sm">
            {affected.map((a) => (
              <li key={a.batch.id} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
                <Link href={`/records/sap/${a.batch.id}?from=${id}`} className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                  {a.batch.id}
                </Link>
                <span className={a.batch.status === "Released" ? "font-medium" : "text-muted"}>{a.batch.status}</span>
                <span className="text-muted">
                  {a.reasons.slice(0, 2).join("; ")}
                  {a.reasons.length > 2 ? `, and ${a.reasons.length - 2} more shared` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
        {form("other_batches")}
      </>
    ),
    correction: (
      <>
        {heading("correction")}
        {form("correction")}
      </>
    ),
    qa_approval: (
      <>
        {heading("qa_approval")}
        {steps.qa_approval.note && (
          <p className="mt-2 rounded-md border border-warn/40 bg-warn-soft/50 px-3 py-2 text-sm">
            <span className="font-medium">{name(steps.qa_approval.owner) ?? "QA"}:</span> {steps.qa_approval.note}
          </p>
        )}
        {status === "Awaiting QA approval" ? (
          qaBlock ? (
            <p className="mt-2 text-sm">Waiting for a QA approver who does not own this investigation. {session.role === "qa" && qaBlock}</p>
          ) : (
            <div className="mt-3 grid gap-6 text-sm md:grid-cols-2">
              <form action={approveInvestigation} className="space-y-2">
                <input type="hidden" name="deviation_id" value={id} />
                <label className="block">
                  <span className="font-medium">Approve as {session.person.name}</span>
                  <textarea name="note" rows={2} placeholder="A note with the sign-off, if any." className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 placeholder:text-muted/70" />
                </label>
                <button type="submit" className="rounded-md bg-accent px-3 py-1.5 font-medium text-surface hover:bg-accent/90">
                  Approve and close
                </button>
              </form>
              <form action={returnInvestigation} className="space-y-2">
                <input type="hidden" name="deviation_id" value={id} />
                <label className="block">
                  <span className="font-medium">Or return it</span>
                  <textarea name="reason" required rows={2} placeholder="What the investigator needs to address." className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 placeholder:text-muted/70" />
                </label>
                <button type="submit" className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 font-medium hover:bg-paper">
                  Return to the investigator
                </button>
              </form>
            </div>
          )
        ) : !investigatorStepsDone(steps) ? (
          <p className="mt-2 text-sm text-muted">Steps 1 to 4 come first.</p>
        ) : gate ? (
          <p className="mt-2 text-sm font-medium text-warn">{gate}</p>
        ) : mayWork ? (
          <form action={sendForApproval} className="mt-3">
            <input type="hidden" name="deviation_id" value={id} />
            <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface hover:bg-accent/90">
              Send for QA approval
            </button>
          </form>
        ) : (
          <p className="mt-2 text-sm text-muted">Ready for its owner to send for QA approval.</p>
        )}
      </>
    ),
  };

  return (
    <div className="space-y-4">
      <header className="rounded-xl border border-line bg-surface px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="font-mono text-sm text-muted">{deviation.id}</span>
          <PriorityPill priority={priority} />
          <StatusPill status={status} />
          <span className="text-sm text-muted">
            {deviation.classification ? CLASSIFICATION_LABEL[deviation.classification] : "Not classified"} · Owner {name(deviation.owner) ?? "none"}
          </span>
          <span className="ml-auto">
            <ClockBar clock={clock} />
          </span>
        </div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">{deviation.title ?? deviation.id}</h1>
        <p className="mt-1 max-w-4xl">{deviation.description}</p>
        <p className="mt-1 text-sm text-muted">
          Raised {formatDateTime(deviation.raised_at)}
          {name(deviation.raised_by) ? ` by ${name(deviation.raised_by)}` : ""}
          {deviation.batch_id ? `, batch ${deviation.batch_id}` : ""}
          {equipment ? `, ${equipment.name} (${equipment.id})` : ""}
        </p>
      </header>

      <StepsStrip
        key={current}
        current={current}
        steps={STEP_KEYS.map((k) => ({
          key: k,
          title: STEP_TITLE[k],
          status: steps[k].status,
          note: steps[k].note,
          owner: k === "qa_approval" ? (name(steps[k].owner) ?? "A QA approver") : (name(steps[k].owner) ?? "No owner"),
        }))}
        panels={panels}
      />

      {(steps.cause.status === "Done" || challenges.length > 0) && (
        <EvaluatorPanel deviationId={id} challenges={challenges} precedents={precedents} hasRun={hasRun} canAct={mayWork} />
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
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
        <aside className="space-y-4">
          <section className="rounded-xl border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold">Next on “{STEP_TITLE[current]}”</h2>
            {actions.length === 0 ? (
              <p className="mt-1 text-sm text-muted">Nothing to suggest from the SOP or from past deviations.</p>
            ) : (
              <ul className="mt-2 space-y-3 text-sm">
                {actions.map((a) => (
                  <li key={a.text}>
                    {a.text}
                    <span className="mt-0.5 block text-xs text-muted">From {a.from}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {governing && (
            <section className="rounded-xl border border-line bg-surface p-4">
              <h2 className="text-sm font-semibold">The SOP for this step</h2>
              <p className="text-xs text-muted">
                <Link href={`/records/veeva/${governing.sop.id}?from=${id}`} className="font-mono text-accent underline-offset-2 hover:underline">
                  {governing.sop.id}
                </Link>{" "}
                {governing.sop.title}
              </p>
              <p className="mt-2 text-sm font-medium">
                {governing.section.number} {governing.section.heading}
              </p>
              <p className="mt-1 text-sm">{governing.section.text}</p>
            </section>
          )}
        </aside>
      </div>

      <details className="rounded-xl border border-line bg-surface">
        <summary className="px-5 py-4 text-base font-semibold">
          See other deviations
          <span className="ml-3 text-sm font-normal text-muted">
            {recurrence.past.length ? `${plural(recurrence.past.length, "earlier deviation")} look like this one` : "How similar past deviations were handled"}
          </span>
        </summary>
        <div className="border-t border-line px-5 py-4">
          <Suspense fallback={<p className="text-sm text-muted">Searching by records, words and meaning.</p>}>
            <OtherDeviations site={site} deviation={deviation} />
          </Suspense>
        </div>
      </details>
    </div>
  );
}

async function OtherDeviations({ site, deviation }: { site: Site; deviation: Deviation }) {
  const related = await relatedFor(site, deviation);
  if (related.length === 0) return <p className="text-sm text-muted">No earlier deviation is related to this one.</p>;
  return (
    <ul className="divide-y divide-line">
      {related.map(({ deviation: d, reasons, cameBack, strong }) => {
        const steps = stepsFor(d);
        return (
          <li key={d.id} className="py-3 first:pt-0 last:pb-0">
            <p className="flex flex-wrap items-baseline gap-x-3">
              <Link href={d.state === "Closed" ? `/library/${d.id}` : `/deviations/${d.id}`} className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                {d.id}
              </Link>
              <span className="font-medium">{d.title}</span>
              <span className="text-sm text-muted">
                raised {formatDate(d.raised_at)}, {statusOf(d).toLowerCase()}
              </span>
            </p>
            <dl className="mt-1.5 grid gap-x-6 gap-y-1 text-sm md:grid-cols-[9rem_minmax(0,1fr)]">
              <dt className="text-muted">Why it matched</dt>
              <dd>{reasons.join(" · ")}</dd>
              <dt className="text-muted">Cause recorded</dt>
              <dd>
                {steps.cause.cause_type ? <span className="font-medium">{steps.cause.cause_type}. </span> : null}
                {steps.cause.note ?? "None yet."}
              </dd>
              <dt className="text-muted">What was done</dt>
              <dd>{steps.correction.note ?? "Nothing recorded yet."}</dd>
              <dt className="text-muted">CAPA</dt>
              <dd>
                {d.capa
                  ? `${d.capa.id}, opened ${formatDate(d.capa.opened_on)}: ${d.capa.action}. Effectiveness check: ${d.capa.effectiveness_check?.result ?? "not recorded"}.`
                  : "None opened."}
              </dd>
              <dt className="text-muted">Came back?</dt>
              <dd className={cameBack ? "font-medium text-danger" : ""}>
                {cameBack ? `Yes: ${cameBack.id} followed ${cameBack.days} days later.` : strong ? "Not so far." : "A weaker match, so not counted as the same problem."}
              </dd>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
