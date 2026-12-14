import type { ReactNode } from "react";
import type { Challenge } from "@/lib/challenge-store";
import { parts } from "@/lib/challenge-text";
import { formatDate } from "@/lib/format";
import type { Precedent } from "@/lib/precedents";

// One linked FDA case: the firm and the letter's date, FDA's words, then the
// fact at this site it was linked to.
export function ChallengeCard({ challenge, precedent: p, control }: { challenge: Challenge; precedent: Precedent | undefined; control?: ReactNode }) {
  const { fact } = parts(challenge.text);
  return (
    <li className="flex break-inside-avoid gap-3 border-t border-line pt-3 first:border-t-0 first:pt-0">
      {control}
      <div className="min-w-0 text-sm">
        {p && (
          <>
            <p className="font-medium">
              <a href={p.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
                {p.firm}
              </a>
              {p.issueDate ? <span className="ml-2 text-xs font-normal text-muted">{formatDate(p.issueDate)}</span> : null}
            </p>
            <blockquote className="mt-1.5 border-l border-muted/60 pl-3">“{p.quote}”</blockquote>
          </>
        )}
        <p className={p ? "mt-1.5 text-muted" : ""}>{fact}</p>
      </div>
    </li>
  );
}
