import { answerChallengeAction } from "@/app/actions";
import type { Challenge } from "@/lib/challenge-store";
import { formatDate, plural } from "@/lib/format";
import type { Precedent } from "@/lib/precedents";
import type { SectionKey } from "@/lib/site/types";
import { RunChallenge } from "./run-challenge";

export const SECTION_TITLE: Record<SectionKey, string> = {
  event_and_containment: "Event and containment",
  impact_and_classification: "Impact and classification",
  root_cause_and_correction: "Root cause and correction",
  occurred_before: "Has it occurred before",
  capa_decision: "CAPA decision",
};

// The challenges Trace raised on the draft, each beside the precedent it
// rests on. The few most serious must be answered; the rest are collapsed.
export function ChallengePanel({
  deviationId,
  challenges,
  precedents,
  hasRun,
  hasDraft,
  canAct,
}: {
  deviationId: string;
  challenges: Challenge[];
  precedents: Map<string, Precedent>;
  hasRun: boolean;
  hasDraft: boolean;
  canAct: boolean;
}) {
  const main = challenges.filter((c) => c.status !== "collapsed");
  const collapsed = challenges.filter((c) => c.status === "collapsed");
  const open = main.filter((c) => c.status === "open").length;
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">Challenge</h2>
        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">Raised by Trace</span>
      </div>
      <p className="text-sm text-muted">
        Trace compares the draft with what FDA criticised in other firms&apos; investigations and raises the gaps it
        finds. Answer each with evidence or a recorded disagreement before the investigation goes to QA.
      </p>

      {hasRun && challenges.length === 0 && (
        <p className="mt-4">Trace compared the draft with the closest precedents and found nothing to challenge.</p>
      )}
      {hasRun && main.length > 0 && (
        <p className="mt-4 text-sm font-medium">
          {open ? `${plural(open, "challenge")} to answer` : `All ${plural(main.length, "challenge")} answered`}
        </p>
      )}

      <ul className="mt-3 space-y-4">
        {main.map((c) => (
          <ChallengeItem key={c.id} challenge={c} precedent={precedents.get(c.finding_id)} canAct={canAct} />
        ))}
      </ul>

      {collapsed.length > 0 && (
        <details className="mt-4 border-t border-line pt-3">
          <summary className="text-sm font-medium text-accent underline-offset-2 hover:underline">
            {plural(collapsed.length, "less serious challenge")}, not required
          </summary>
          <ul className="mt-3 space-y-4">
            {collapsed.map((c) => (
              <ChallengeItem key={c.id} challenge={c} precedent={precedents.get(c.finding_id)} canAct={canAct} />
            ))}
          </ul>
        </details>
      )}

      {canAct && (
        <div className="mt-4 border-t border-line pt-4">
          <RunChallenge deviationId={deviationId} hasRun={hasRun} hasDraft={hasDraft} />
        </div>
      )}
      {!canAct && !hasRun && <p className="mt-4 text-muted">The draft has not been challenged yet.</p>}
    </section>
  );
}

function ChallengeItem({ challenge: c, precedent: p, canAct }: { challenge: Challenge; precedent: Precedent | undefined; canAct: boolean }) {
  const [gap, wouldAnswer] = c.text.split("\n\nWhat would answer it: ");
  return (
    <li className={`rounded-lg border px-4 py-3 ${c.status === "open" ? "border-warn/40 bg-warn-soft/40" : "border-line"}`}>
      <p className="text-xs text-muted">On section: {SECTION_TITLE[c.section] ?? c.section}</p>
      <p className="mt-1 font-medium">{gap}</p>
      {wouldAnswer && (
        <p className="mt-1 text-sm">
          <span className="text-muted">What would answer it: </span>
          {wouldAnswer}
        </p>
      )}
      {p && (
        <blockquote className="mt-3 border-l-2 border-ink/70 pl-3 text-sm">
          <p className="text-xs text-muted">
            The precedent: {p.firm}, warning letter{p.issueDate ? ` of ${formatDate(p.issueDate)}` : ""}
            {p.rulesCited.length ? `, citing ${p.rulesCited.join(", ")}` : ""}
          </p>
          <p className="mt-1">“{p.quote}”</p>
          {p.fdaCriticism && <p className="mt-1 text-muted">FDA on the firm&apos;s response (summary): {p.fdaCriticism}</p>}
          <footer className="mt-1 text-xs text-muted">
            Word for word from the letter. Not evidence about this site.{" "}
            <a href={p.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
              Read the letter on fda.gov
            </a>
          </footer>
        </blockquote>
      )}
      {c.answer ? (
        <div className="mt-3 border-l-2 border-accent pl-3 text-sm">
          <p className="font-medium text-accent">
            {c.answer_type === "disagreement" ? "Disagreement recorded" : "Answered with evidence"}
          </p>
          <p className="whitespace-pre-wrap">{c.answer}</p>
        </div>
      ) : canAct ? (
        <form action={answerChallengeAction} className="mt-3 space-y-2 text-sm">
          <input type="hidden" name="deviation_id" value={c.deviation_id} />
          <input type="hidden" name="challenge_id" value={c.id} />
          <label className="block">
            <span className="sr-only">Your answer</span>
            <textarea
              name="answer"
              required
              rows={2}
              placeholder="Name the record or result that answers this, or say why you disagree."
              className="block w-full rounded-md border border-line bg-surface px-3 py-2 placeholder:text-muted/70"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" name="answer_type" value="evidence" className="rounded-md bg-ink px-3 py-1.5 font-medium text-surface hover:bg-ink/85">
              Answer with evidence
            </button>
            <button type="submit" name="answer_type" value="disagreement" className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 font-medium hover:bg-paper">
              Record disagreement
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-3 text-sm text-muted">Not answered.</p>
      )}
    </li>
  );
}
