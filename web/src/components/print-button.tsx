"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rounded border border-line bg-surface px-3 py-1 text-sm font-medium hover:bg-paper print:hidden">
      Print this record
    </button>
  );
}
