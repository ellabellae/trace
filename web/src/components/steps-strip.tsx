"use client";

import { useActionState, useState } from "react";
import { evaluateInvestigation, saveStep, type EvaluatorState, type StepState } from "@/app/actions";
import type { StepKey, StepStatus } from "@/lib/site/types";

export type StripStep = { key: StepKey; title: string; owner: string; status: StepStatus; note: string | null };

const STATUS_STYLE: Record<StepStatus, string> = {
  "Not started": "text-muted",
  "In progress": "text-warn",
  Done: "text-accent",
};

// The five fixed steps across the top. Each shows its owner, status and note;
// choosing one opens it underneath.
export function StepsStrip({ steps, current, panels }: { steps: StripStep[]; current: StepKey; panels: Record<StepKey, React.ReactNode> }) {
  const [open, setOpen] = useState<StepKey>(current);
  return (
    <section>
      <ol className="grid grid-cols-5 gap-2">
        {steps.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              onClick={() => setOpen(s.key)}
              aria-pressed={open === s.key}
              className={`flex h-full w-full flex-col rounded-lg border bg-surface px-3 py-2 text-left hover:border-ink/40 ${
                open === s.key ? "border-ink shadow-sm" : "border-line"
              }`}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold">
                  {i + 1}. {s.title}
                </span>
                {s.key === current && s.status !== "Done" && <span className="text-[11px] font-medium text-accent">now</span>}
              </span>
              <span className={`text-xs font-medium ${STATUS_STYLE[s.status]}`}>
                {s.status === "Done" ? "✓ Done" : s.status}
              </span>
              <span className="text-xs text-muted">{s.owner}</span>
              <span className="mt-1 line-clamp-2 text-xs">{s.note ?? ""}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-2 rounded-xl border border-ink/20 bg-surface p-5">{panels[open]}</div>
    </section>
  );
}

const field = "mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 placeholder:text-muted/70";

// The note for one step, with the two things only some steps have: the cause
// type on "Find the cause" and the CAPA recommendation on "Correction".
export function StepForm({
  deviationId,
  step,
  note,
  status,
  placeholder,
  causeTypes,
  causeType,
  capa,
  runsEvaluator,
}: {
  deviationId: string;
  step: StepKey;
  note: string | null;
  status: StepStatus;
  placeholder: string;
  causeTypes?: readonly string[];
  causeType?: string | null;
  capa?: { recommended: boolean; reason: string | null };
  runsEvaluator?: boolean;
}) {
  const [state, action, pending] = useActionState<StepState, FormData>(saveStep, { savedAt: null, error: null, note: null });
  const [recommend, setRecommend] = useState(capa?.recommended ?? false);
  return (
    <form action={action} className="mt-3 space-y-3 text-sm">
      <input type="hidden" name="deviation_id" value={deviationId} />
      <input type="hidden" name="step" value={step} />
      <label className="block">
        <span className="font-medium">Note</span>
        <textarea name="note" rows={3} defaultValue={note ?? ""} placeholder={placeholder} className={field} />
      </label>
      {causeTypes && (
        <label className="block max-w-xs">
          <span className="font-medium">Cause type</span>
          <select name="cause_type" defaultValue={causeType ?? ""} className={field}>
            <option value="">Not decided</option>
            {causeTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      )}
      {capa && (
        <fieldset className="rounded-md border border-line px-3 py-2">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" name="capa_recommended" checked={recommend} onChange={(e) => setRecommend(e.target.checked)} />
            Recommend a CAPA
          </label>
          <p className="text-xs text-muted">Sends this deviation to the CAPA management tab. A manager decides there.</p>
          {recommend && (
            <label className="mt-2 block">
              <span className="font-medium">Reason</span>
              <textarea name="capa_reason" rows={2} defaultValue={capa.reason ?? ""} placeholder="Why this needs more than a correction." className={field} />
            </label>
          )}
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" name="intent" value="done" disabled={pending} className="rounded-md bg-accent px-3 py-1.5 font-medium text-surface hover:bg-accent/90 disabled:opacity-60">
          {status === "Done" ? "Save changes" : "Mark done"}
        </button>
        {status !== "Done" && (
          <button type="submit" name="intent" value="save" disabled={pending} className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 font-medium hover:bg-paper disabled:opacity-60">
            Save for later
          </button>
        )}
        <span className="text-muted" aria-live="polite">
          {pending
            ? runsEvaluator
              ? "Saving, then running the Evaluator against the closest FDA findings. This takes up to a minute."
              : "Saving"
            : state.savedAt && !state.error
              ? "Saved"
              : runsEvaluator && status !== "Done"
                ? "This deviation is High priority, so marking this done runs the Evaluator."
                : ""}
        </span>
      </div>
      {state.error && !pending && <p className="font-medium text-danger">{state.error}</p>}
      {state.note && !pending && <p>{state.note}</p>}
    </form>
  );
}

// Runs the Evaluator on request. It takes a while, so the button says so.
export function RunEvaluator({ deviationId, hasRun }: { deviationId: string; hasRun: boolean }) {
  const [state, action, pending] = useActionState<EvaluatorState, FormData>(evaluateInvestigation, { error: null, note: null });
  return (
    <form action={action} className="text-sm">
      <input type="hidden" name="deviation_id" value={deviationId} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 font-medium hover:bg-paper disabled:opacity-60">
          {pending ? "Running the Evaluator" : hasRun ? "Run the Evaluator again" : "Run the Evaluator"}
        </button>
        <span className="text-muted" aria-live="polite">
          {pending ? "Ranking the FDA findings, then comparing the investigation with the closest eight. Up to a minute." : hasRun ? "Answered challenges are kept." : ""}
        </span>
      </div>
      {state.error && !pending && <p className="mt-2 font-medium text-danger">{state.error}</p>}
      {state.note && !pending && <p className="mt-2">{state.note}</p>}
    </form>
  );
}
