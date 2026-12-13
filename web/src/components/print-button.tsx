"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 text-sm font-medium hover:bg-paper print:hidden">
      Print this record
    </button>
  );
}
