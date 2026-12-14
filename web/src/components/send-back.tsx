"use client";

import { useState } from "react";

// A row of a QA check that the reviewer can send back. Nothing is ticked to
// start with: most rows need no question. Ticking one opens the question under
// the row, worded from the record, for the reviewer to edit; it travels with
// the "return" form.
export function SendBackRow({ children, colSpan, question, label, href }: { children: React.ReactNode; colSpan: number; question: string; label: string; href: string }) {
  const [on, setOn] = useState(false);
  return (
    <>
      <tr className="align-top">
        {children}
        <td className="py-1 pl-3 text-right">
          <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} aria-label={`Send back ${label}`} className="size-4 accent-[var(--color-accent)]" />
        </td>
      </tr>
      {on && (
        <tr>
          <td colSpan={colSpan + 1} className="pb-2 pt-0.5">
            <input type="hidden" form="return" name="q_ref" value={JSON.stringify({ label, href })} />
<textarea
              form="return"
              name="q_text"
              required
              rows={2}
              defaultValue={question}
              aria-label={`Question about ${label}`}
              className="block w-full rounded border border-accent/50 bg-accent-soft px-2.5 py-1 text-sm"
            />
          </td>
        </tr>
      )}
    </>
  );
}
