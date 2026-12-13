import type { ReactNode } from "react";
import type { Challenge } from "@/lib/challenge-store";
import { RELEVANCE } from "@/lib/challenge-text";
import { formatDate } from "@/lib/format";
import type { Precedent } from "@/lib/precedents";

// One challenge with the FDA words it rests on and the letter they come from.
export function ChallengeCard({ challenge, precedent: p, control }: { challenge: Challenge; precedent: Precedent | undefined; control?: ReactNode }) {
  // The site fact, then what to look at. Challenges stored before the shared
  // prompt hold a gap and what would answer it.
  const current = challenge.text.includes(RELEVANCE);
  const [gap, wouldAnswer] = challenge.text.split(current ? RELEVANCE : "\n\nWhat would answer it: ");
  return (
    <li className="flex break-inside-avoid gap-3 rounded-lg border border-warn/40 bg-warn-soft/40 px-4 py-3">
      {control}
      <div className="min-w-0">
        <p className="font-medium">{gap}</p>
        {wouldAnswer && (
          <p className="mt-1 text-sm">
            <span className="text-muted">{current ? "To check: " : "What would answer it: "}</span>
            {wouldAnswer}
          </p>
        )}
        {p && (
          <blockquote className="mt-3 border-l-2 border-ink/70 pl-3 text-sm">
            <p>“{p.quote}”</p>
            <footer className="mt-1 text-xs text-muted">
              FDA warning letter to{" "}
              <a href={p.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
                {p.firm}
              </a>
              {p.issueDate ? `, ${formatDate(p.issueDate)}` : ""}
            </footer>
          </blockquote>
        )}
      </div>
    </li>
  );
}
