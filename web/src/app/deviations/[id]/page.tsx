import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClassificationText, ClockBar, StatePill } from "@/components/badges";
import { ChallengePanel } from "@/components/challenge-panel";
import { EvidenceBySource } from "@/components/evidence";
import { PrecedentsPanel } from "@/components/precedents-panel";
import { QaDecision } from "@/components/qa-decision";
import { SectionEditor } from "@/components/section-editor";
import { submitForApproval } from "@/app/actions";
import { historyFor, type LoggedAction } from "@/lib/action-log";
import { challengesFor, gateBlock } from "@/lib/challenge-store";
import { CLASSIFICATION_LABEL, formatDate, plural } from "@/lib/format";
import { precedentsById } from "@/lib/precedents";
import { gatherEvidence } from "@/lib/gather";
import { approvalBlock, canWrite, clockFor } from "@/lib/rules";
import { affectedBatches, proposeClassification } from "@/lib/scope";
import { similarPastDeviations } from "@/lib/similar";
import { currentSeat } from "@/lib/seat";
import { getSite, siteToday } from "@/lib/site";

export const dynamic = "force-dynamic";
// Challenge calls Claude live from a server action on this page.
export const maxDuration = 180;

export default async function DeviationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ seat, person }, site] = await Promise.all([currentSeat(), getSite()]);
  const deviation = site.deviations.find((d) => d.id === id);
  if (!deviation) notFound();

  const personName = (pid: string | null) => site.people.find((p) => p.id === pid)?.name ?? pid ?? "Not recorded";
  const equipment = site.equipment.find((e) => e.id === deviation.equipment_id);
  const evidence = gatherEvidence(site, deviation);
  const affected = affectedBatches(site, deviation);
  const proposal = proposeClassification(site, deviation, affected);
  const [similar, history, challenges] = await Promise.all([
    similarPastDeviations(site, deviation),
    historyFor(deviation.id),
    challengesFor(deviation.id),
  ]);
  const cited = await precedentsById(challenges.map((c) => c.finding_id));
  // What was done about each missing record: the latest request or finding.
  const handled = new Map<string, LoggedAction>(
    history.filter((h) => h.action === "request_raised" || h.action === "gap_recorded_as_finding").map((h) => [h.target ?? "", h]),
  );
  const challengeHasRun = history.some((h) => h.action === "challenge_run");
  const gate = gateBlock(challengeHasRun, challenges);
  const returned = history.findLast((h) => h.action === "investigation_returned");
  const lastSubmit = history.findLast((h) => h.action === "submitted_for_qa_approval");
  const showReturn = returned && (!lastSubmit || lastSubmit.at < returned.at) && deviation.state !== "Closed";
  const writable = canWrite(deviation, seat, person);
  const openGaps = evidence.gaps.filter((g) => !handled.has(g.key)).length;

  return (
    <>
      <Link href="/" className="text-sm text-muted underline-offset-2 hover:underline">
        {seat === "qa" ? "Investigations awaiting QA approval" : "Your investigations"}
      </Link>
      <header className="mt-2 flex flex-wrap items-start gap-x-8 gap-y-4">
        <div className="min-w-0 flex-1 basis-96">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-xl font-semibold">{deviation.id}</h1>
            <StatePill state={deviation.state} />
          </div>
          <p className="mt-2 max-w-3xl text-lg leading-snug">{deviation.description}</p>
          <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-sm">
            <Fact label="Raised">
              {formatDate(deviation.raised_at)} by {personName(deviation.raised_by)}
            </Fact>
            <Fact label="Batch">
              <span className="font-mono text-[13px]">{deviation.batch_id ?? "None"}</span>
            </Fact>
            <Fact label="Equipment">{equipment ? `${equipment.name} (${equipment.id})` : "None"}</Fact>
            <Fact label="Investigator">{personName(deviation.owner)}</Fact>
            <Fact label="Classification">
              <ClassificationText value={deviation.classification} />
            </Fact>
          </dl>
        </div>
        <div className="space-y-3">
          <ClockBar clock={clockFor(deviation, siteToday())} />
          {writable && (
            <form action={submitForApproval} className="max-w-56">
              <input type="hidden" name="deviation_id" value={deviation.id} />
              <button
                type="submit"
                disabled={gate !== null}
                className="w-full rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-surface hover:bg-ink/85 disabled:cursor-not-allowed disabled:border disabled:border-line disabled:bg-paper disabled:text-muted"
              >
                Submit for QA approval
              </button>
              <p className="mt-1 text-xs text-muted">{gate ?? "Every challenge is answered. Nothing is exported; this is the last step."}</p>
            </form>
          )}
        </div>
      </header>

      {showReturn && (
        <p className="mt-5 rounded-lg border border-warn/40 bg-warn-soft px-4 py-3 text-sm">
          <span className="font-medium">Returned by {personName(returned.person_id)} on {formatDate(returned.at)}: </span>
          {returned.detail.reason}
        </p>
      )}
      {seat === "qa" && deviation.state === "Awaiting QA approval" && (
        <QaDecision
          deviationId={deviation.id}
          current={deviation.classification}
          proposed={proposal.classification}
          block={approvalBlock(deviation, person)}
        />
      )}
      {deviation.state === "Closed" && deviation.approver && (
        <p className="mt-5 rounded-lg border border-line bg-surface px-4 py-3 text-sm">
          Approved by {personName(deviation.approver)}
          {deviation.closed_at ? ` and closed on ${formatDate(deviation.closed_at)}` : ""}.
        </p>
      )}

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="space-y-6">
        <Section number={1} title="Event and containment" by="Filled by Trace">
          <Recorded text={deviation.sections.event_and_containment} />
          <h3 className="mt-4 text-sm font-medium">
            Evidence gathered: {plural(evidence.records.length, "record")} from{" "}
            {plural(new Set(evidence.records.map((r) => r.source)).size, "source system")}
            {evidence.gaps.length > 0 && (
              <span className="text-warn">
                , {plural(evidence.gaps.length, "missing record")}
                {openGaps > 0 && openGaps < evidence.gaps.length ? ` (${openGaps} not yet handled)` : ""}
              </span>
            )}
          </h3>
          <div className="mt-2">
            <EvidenceBySource evidence={evidence} deviationId={deviation.id} handled={handled} canAct={writable} personName={personName} />
          </div>
        </Section>

        <Section number={2} title="Impact and classification" by="Proposed by Trace">
          <Recorded text={deviation.sections.impact_and_classification} />
          <p>
            <span className="text-muted">Trace proposes: </span>
            <span className="font-medium">{CLASSIFICATION_LABEL[proposal.classification]}</span>. {proposal.basis.join(" ")}{" "}
            <span className="text-muted">
              {deviation.classification
                ? `Currently classified ${deviation.classification}. The QA approver decides.`
                : "The QA approver classifies."}
            </span>
          </p>
          <h3 className="mt-4 text-sm font-medium">
            {affected.length ? `${plural(affected.length, "other batch", "other batches")} may be affected` : deviation.batch_id ? "No other batch shares a material lot with this one" : "This deviation was not raised against a batch"}
          </h3>
          {affected.length > 0 && (
            <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
              {affected.map((a) => (
                <li key={a.batch.id} className="grid gap-x-4 px-3 py-2 sm:grid-cols-[8.5rem_1fr]">
                  <div>
                    <Link
                      href={`/records/sap/${a.batch.id}?from=${deviation.id}`}
                      className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline"
                    >
                      {a.batch.id}
                    </Link>
                    <p className="text-xs text-muted">
                      {formatDate(a.batch.started_at)}
                      <br />
                      <span className={a.batch.status === "Released" ? "font-medium text-danger" : ""}>{a.batch.status}</span>
                    </p>
                  </div>
                  <ul className="text-sm">
                    {a.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted">Found by lookup across batch records in SAP. Simulated connection.</p>
        </Section>

        <Section number={3} title="Root cause and correction" by="Written by the investigator">
          {writable ? (
            <SectionEditor
              deviationId={deviation.id}
              section="root_cause_and_correction"
              text={deviation.sections.root_cause_and_correction ?? null}
              label="Root cause and correction"
              placeholder="What caused the deviation, how you know, and what was done to the batch or equipment."
            />
          ) : (
            <Written text={deviation.sections.root_cause_and_correction ?? null} />
          )}
        </Section>

        <Section number={4} title="Has it occurred before" by="Filled by Trace">
          <Recorded text={deviation.sections.occurred_before} />
          {similar.length === 0 ? (
            <p>No earlier deviation is linked to this one by shared records and similar wording.</p>
          ) : (
            <ul className="space-y-3">
              {similar.map((s) => (
                <li key={s.deviation.id} className="rounded-lg border border-line px-3 py-2.5">
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <Link href={`/deviations/${s.deviation.id}`} className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                      {s.deviation.id}
                    </Link>
                    <span className="text-sm text-muted">
                      Raised {formatDate(s.deviation.raised_at)}
                      {s.deviation.classification ? `, ${s.deviation.classification}` : ""}
                      {s.deviation.closed_at ? `, closed ${formatDate(s.deviation.closed_at)}` : `, not closed (${s.deviation.state})`}
                    </span>
                  </div>
                  <p className="mt-1">{s.deviation.description}</p>
                  <p className="mt-1 text-xs text-muted">Why it matched: {s.reasons.join(". ")}.</p>
                  <dl className="mt-2 space-y-1 text-sm">
                    <div className="flex gap-2">
                      <dt className="w-32 shrink-0 text-muted">Root cause given</dt>
                      <dd>
                        {s.deviation.stated_root_cause_category ? `${s.deviation.stated_root_cause_category}. ` : ""}
                        {s.deviation.sections.root_cause_and_correction ?? "Not written yet"}
                      </dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="w-32 shrink-0 text-muted">CAPA</dt>
                      <dd>
                        {s.deviation.capa ? (
                          <>
                            <span className="font-mono text-[13px]">{s.deviation.capa.id}</span>: {s.deviation.capa.action}.{" "}
                            {s.deviation.capa.effectiveness_check?.performed_on
                              ? `Effectiveness check, ${formatDate(s.deviation.capa.effectiveness_check.performed_on)}: ${s.deviation.capa.effectiveness_check.result}.`
                              : "No effectiveness check recorded, so its effect is unknown."}
                          </>
                        ) : (
                          "None opened"
                        )}
                      </dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="w-32 shrink-0 text-muted">Afterwards</dt>
                      <dd className={s.followedBy ? "font-medium" : ""}>
                        {s.followedBy
                          ? `A similar deviation followed ${s.followedBy.days} days later: ${s.followedBy.isCurrent ? "this one" : s.followedBy.id}.`
                          : "No similar deviation since."}
                      </dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted">
            Past deviations from Veeva Vault, simulated connection. Found by shared records, keyword search and embedding
            search, combined by rank.
          </p>
        </Section>

        <Section number={5} title="CAPA decision" by="Written by the investigator">
          {writable ? (
            <SectionEditor
              deviationId={deviation.id}
              section="capa_decision"
              text={deviation.sections.capa_decision ?? null}
              label="CAPA decision"
              placeholder="Is a CAPA needed, and why? Most deviations close without one."
            />
          ) : (
            <Written text={deviation.sections.capa_decision ?? null} />
          )}
        </Section>

        {(writable || challengeHasRun || challenges.length > 0) && (
          <ChallengePanel
            deviationId={deviation.id}
            challenges={challenges}
            precedents={cited}
            hasRun={challengeHasRun}
            hasDraft={Boolean(deviation.sections.root_cause_and_correction)}
            canAct={writable}
          />
        )}

        {history.length > 0 && (
          <section className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-base font-semibold">Action log</h2>
            <ol className="mt-2 space-y-1 text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex flex-wrap gap-x-2">
                  <span className="w-24 shrink-0 text-muted">{formatDate(h.at)}</span>
                  <span>
                    {personName(h.person_id)} ({h.seat === "qa" ? "QA approver" : "investigator"}): {ACTION_TEXT[h.action] ?? h.action}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
      <aside className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
        <Suspense fallback={<p className="rounded-xl border border-line bg-surface p-5 text-muted">Searching FDA warning letters for precedents.</p>}>
          <PrecedentsPanel text={deviation.description} deviationId={deviation.id} />
        </Suspense>
      </aside>
      </div>
    </>
  );
}

const ACTION_TEXT: Record<string, string> = {
  section_saved: "saved a section",
  request_raised: "raised a request for a missing record",
  gap_recorded_as_finding: "recorded a missing record as a finding",
  challenge_run: "challenged the draft",
  challenge_answered_with_evidence: "answered a challenge with evidence",
  challenge_answered_with_disagreement: "recorded a disagreement with a challenge",
  submitted_for_qa_approval: "submitted the investigation for QA approval",
  investigation_approved: "approved and closed the investigation",
  investigation_returned: "returned the investigation",
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

// Text already on the record for a section Trace fills, shown above what
// Trace gathers now.
function Recorded({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  return (
    <p className="mb-3">
      <span className="text-muted">On the record: </span>
      {text}
    </p>
  );
}

function Written({ text }: { text: string | null | undefined }) {
  return text ? <p className="whitespace-pre-wrap">{text}</p> : <p className="text-muted">Not written yet.</p>;
}

function Section({ number, title, by, children }: { number: number; title: string; by: string; children: React.ReactNode }) {
  const trace = by.includes("Trace");
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">
          <span className="mr-2 text-muted">{number}</span>
          {title}
        </h2>
        <span className={`rounded-full px-2 py-0.5 text-xs ${trace ? "bg-accent-soft text-accent" : "bg-paper text-muted"}`}>{by}</span>
      </div>
      {children}
    </section>
  );
}
