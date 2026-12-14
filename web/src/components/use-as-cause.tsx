"use client";

// Copies Trace's "In common" line into the operator's Cause field, as text
// they can edit. Text already there is kept: the line is added beneath it.
export function UseAsCause({ text }: { text: string }) {
  const use = () => {
    const field = document.querySelector<HTMLTextAreaElement>("textarea[name=cause]");
    if (!field) return;
    field.value = field.value.trim() ? `${field.value.replace(/\s+$/, "")}\n${text}` : text;
    field.dispatchEvent(new Event("input", { bubbles: true })); // the draft saves itself on input
    field.focus();
  };
  return (
    <button type="button" onClick={use} className="rounded border border-line bg-surface px-3 py-1 text-sm font-medium hover:bg-paper">
      Use as cause
    </button>
  );
}
