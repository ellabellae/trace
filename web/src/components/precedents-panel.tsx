import { formatDate, plural } from "@/lib/format";
import { findPrecedents, searchableLibrary, type Precedent } from "@/lib/precedents";

const SHOWN = 4;

// What FDA has criticised at other firms in events like this one.
export async function PrecedentsPanel({ text, deviationId }: { text: string; deviationId: string }) {
  const [precedents, library] = await Promise.all([findPrecedents({ text, deviationId }), searchableLibrary()]);
  const first = precedents.slice(0, SHOWN);
  const rest = precedents.slice(SHOWN);
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-base font-semibold">Precedents</h2>
      <p className="mt-1 text-sm text-muted">
        What FDA criticised at other firms in events like this one, from real warning letters. A precedent can question
        this investigation. It is never evidence about this site.
      </p>
      {precedents.length === 0 ? (
        <p className="mt-4">No finding in the library is close to this deviation.</p>
      ) : (
        <>
          <ul className="mt-4 space-y-5">
            {first.map((p) => (
              <PrecedentItem key={p.id} precedent={p} />
            ))}
          </ul>
          {rest.length > 0 && (
            <details className="mt-5 border-t border-line pt-4">
              <summary className="text-sm font-medium text-accent underline-offset-2 hover:underline">
                Show {plural(rest.length, "weaker match", "weaker matches")}
              </summary>
              <ul className="mt-4 space-y-5">
                {rest.map((p) => (
                  <PrecedentItem key={p.id} precedent={p} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      <p className="mt-5 border-t border-line pt-3 text-xs text-muted">
        Matched by keyword and embedding search over {library.findings.toLocaleString("en-GB")} findings from{" "}
        {library.letters} warning letters, combined by rank. Letters set aside as test cases are not searched.
      </p>
    </section>
  );
}

function PrecedentItem({ precedent: p }: { precedent: Precedent }) {
  return (
    <li>
      <p className="font-medium leading-snug">{p.firm}</p>
      <p className="text-xs text-muted">
        Warning letter{p.issueDate ? `, ${formatDate(p.issueDate)}` : ""}
        {p.rulesCited.length ? `. Cites ${p.rulesCited.join(", ")}` : ""}
      </p>
      <p className="mt-1.5 text-xs">
        <span className="rounded bg-accent-soft px-1.5 py-0.5 text-accent">Why it matched</span>{" "}
        {[
          p.similarity !== null ? `Close in meaning to this deviation (similarity ${p.similarity.toFixed(2)})` : null,
          p.matchedWords.length ? `Shares ${plural(p.matchedWords.length, "word")}: ${p.matchedWords.join(", ")}` : null,
        ]
          .filter(Boolean)
          .join(". ")}
        .
      </p>
      <p className="mt-2 text-sm">{p.whatFailed}</p>
      <blockquote className="mt-2 border-l-2 border-ink/70 pl-3 text-sm">
        <p>
          “{p.quoteParts.map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>))}”
        </p>
        <footer className="mt-1 text-xs text-muted">
          Word for word from the letter.{" "}
          <a href={p.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
            Read the letter on fda.gov
          </a>
        </footer>
      </blockquote>
      {p.fdaCriticism && (
        <details className="mt-2 text-sm">
          <summary className="text-muted">FDA on the firm&apos;s response (summary)</summary>
          <p className="mt-1">{p.fdaCriticism}</p>
        </details>
      )}
    </li>
  );
}
