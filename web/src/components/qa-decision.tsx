"use client";

import { useRef, useState } from "react";
import { SubmitButton } from "./submit-button";

// The reviewer's one call on an investigation: approve it, return it to the
// operator, or escalate (which approves it and opens a CAPA). One is chosen, then confirmed; the
// reason field follows the choice. The form is "return" so the FDA findings
// ticked beside it travel with a return.
type Choice = "approve" | "return" | "escalate";
const CHOICES: { value: Choice; label: string }[] = [
  { value: "approve", label: "Approve" },
  { value: "return", label: "Return" },
  { value: "escalate", label: "Escalate" },
];

// related: the earlier deviations of the same kind. When escalating, each can
// be added to the text by its number; wherever the escalation is shown, the
// numbers link to those records.
export function QaDecisionForm({ action, deviationId, findings, escalated, related = [] }: { action: (formData: FormData) => Promise<void>; deviationId: string; findings: number; escalated: boolean; related?: string[] }) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const cite = (id: string) => {
    const field = text.current;
    if (!field || field.value.includes(id)) return;
    field.value = field.value.trim() ? `${field.value.trimEnd()} ${id}` : id;
    field.focus();
  };
  const reason = choice === "return" ? "Reason for return" : choice === "escalate" ? "What needs fixing" : null;
  return (
    <form id="return" action={action} className="mt-2">
      <input type="hidden" name="deviation_id" value={deviationId} />
      <div role="radiogroup" aria-label="Decision" className="inline-flex overflow-hidden rounded border border-line">
        {CHOICES.filter((c) => !(escalated && c.value === "escalate")).map((c) => (
          <label key={c.value} className="cursor-pointer border-l border-line px-3 py-1 text-sm font-medium first:border-l-0 hover:bg-paper has-checked:bg-accent has-checked:text-surface has-focus-visible:outline-2 has-focus-visible:outline-accent">
            <input type="radio" name="decision" value={c.value} required checked={choice === c.value} onChange={() => setChoice(c.value)} className="sr-only" />
            {c.label}
          </label>
        ))}
      </div>
      {reason && (
        <label className="mt-3 block text-xs font-medium text-muted">
          {reason}
          <textarea ref={text} key={choice} name="reason" rows={2} required={choice === "escalate" || findings === 0} className="mt-1 block w-full rounded border border-line bg-surface px-2.5 py-1 text-sm font-normal text-ink" />
        </label>
      )}
      {choice === "escalate" && related.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-baseline gap-1.5 text-xs text-muted">
          <span className="font-medium">Link a related deviation</span>
          {related.map((id) => (
            <button key={id} type="button" onClick={() => cite(id)} className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono font-medium text-accent hover:bg-paper">
              {id}
            </button>
          ))}
        </div>
      )}
      {choice && (
        <div className="mt-3">
          <SubmitButton>{choice === "approve" ? "Approve" : choice === "escalate" ? "Escalate" : findings ? "Return with ticked findings" : "Return"}</SubmitButton>
        </div>
      )}
    </form>
  );
}
