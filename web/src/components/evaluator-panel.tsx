import { answerChallengeAction } from "@/app/actions";
import type { Challenge } from "@/lib/challenge-store";
import { formatDate, plural } from "@/lib/format";
import type { Precedent } from "@/lib/precedents";
import type { StepKey } from "@/lib/site/types";
import { STEP_TITLE } from "@/lib/steps";
import { RunEvaluator } from "./steps-strip";

const OLD_SECTION: Record<string, string> = {
  event_and_containment: "Contain",
  impact_and_classification: "Check other batches",
  root_cause_and_correction: "Find the cause",
  occurred_before: "Find the cause",
  capa_decision: "Correction",
};
export const challengeStep = (section: string) => STEP_TITLE[section as StepKey] ?? OLD_SECTION[section] ?? section;

// The Evaluator's challenges, each with the FDA words it rests on. Nothing is
// shown when nothing applies: this is not a reading list.
export function EvaluatorPanel({
  deviationId,
  challenges,
  precedents,
  hasRun,
  canAct,
}: {
  deviationId: string;
  challenges: Challenge[];
  precedents: Map<string, Precedent>;
  hasRun: boolean;
  canAct: boolean;
}) {
  const open = challenges.filter((c) => c.status === "open").length;
  if (!canAct && challenges.length === 0) return null;
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">Evaluator</h2>
        {challenges.length > 0 && (
          <span className={`text-sm font-medium ${open ? "text-warn" : "text-accent"}`}>
            {open ? `${plural(open, "challenge")} to answer before QA approval` : `${plural(challenges.length, "challenge")} answered`}
          </span>
        )}
      </div>
      {challenges.length === 0 && (
        <p className="mt-1 text-sm text-muted">
          {hasRun
            ? "The Evaluator compared this investigation with the closest FDA findings and none applies."
            : "Compares this investigation with what FDA has criticised at other firms, and raises a challenge only where that criticism applies here. At most three."}
        </p>
      )}
      <ul className="mt-3 space-y-4">
        {challenges.map((c) => (
          <ChallengeItem key={c.id} challenge={c} precedent={precedents.get(c.finding_id)} canAct={canAct} />
        ))}
      </ul>
      {canAct && (
        <div className={challenges.length ? "mt-4 border-t border-line pt-4" : "mt-3"}>
          <RunEvaluator deviationId={deviationId} hasRun={hasRun} />
        </div>
      )}
    </section>
  );
}

export function ChallengeItem({ challenge: c, precedent: p, canAct }: { challenge: Challenge; precedent: Precedent | undefined; canAct: boolean }) {
  const [gap, wouldAnswer] = c.text.split("\n\nWhat would answer it: ");
  return (
    <li className={`break-inside-avoid rounded-lg border px-4 py-3 ${c.status === "open" ? "border-warn/40 bg-warn-soft/40" : "border-line"}`}>
      <p className="text-xs text-muted">On step: {challengeStep(c.section)}</p>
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
            The precedent: {p.firm}, FDA warning letter{p.issueDate ? ` of ${formatDate(p.issueDate)}` : ""}
            {p.rulesCited.length ? `, citing ${p.rulesCited.join(", ")}` : ""}
          </p>
          <p className="mt-1">“{p.quote}”</p>
          <footer className="mt-1 text-xs text-muted">
            Word for word from the letter. About another firm, not evidence about this site.{" "}
            <a href={p.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
              Read the letter on fda.gov
            </a>
          </footer>
        </blockquote>
      )}
      {c.answer ? (
        <div className="mt-3 border-l-2 border-accent pl-3 text-sm">
          <p className="font-medium text-accent">{c.answer_type === "disagreement" ? "Disagreement recorded" : "Answered with evidence"}</p>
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
