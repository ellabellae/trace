"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";

// A headed group in the deviations queue. A collapsible group starts closed,
// except when the open deviation is inside it.
export function QueueGroup({ label, count, ids, collapsible, children }: { label: string; count: number; ids: string[]; collapsible: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const holdsOpen = ids.some((id) => path === `/deviations/${id}`);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = !collapsible || (chosen ?? holdsOpen);
  const heading = "flex w-full items-center justify-between border-b border-line bg-paper px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted";
  return (
    <section aria-label={label}>
      {collapsible ? (
        <h2>
          <button type="button" aria-expanded={open} onClick={() => setChosen(!open)} className={`${heading} hover:text-ink`}>
            <span className="flex items-center gap-1.5">
              <span aria-hidden className={`inline-block text-[10px] transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
              {label}
            </span>
            <span className="font-normal tabular-nums">{count}</span>
          </button>
        </h2>
      ) : (
        <h2 className={heading}>
          {label} <span className="font-normal tabular-nums">{count}</span>
        </h2>
      )}
      {open && children}
    </section>
  );
}
