// A stored result's text: the site fact, then the relevance on a new line.
// Results stored by earlier instructions hold a gap and what would answer it,
// or a labelled relevance.
export const RELEVANCE = "\n";
const EARLIER = ["\n\nWhat would answer it: ", "\n\nRelevance: "];

export function parts(text: string): { fact: string; relevance: string | null; label: string } {
  const old = EARLIER.find((s) => text.includes(s));
  const at = text.indexOf(old ?? RELEVANCE);
  if (at < 0) return { fact: text, relevance: null, label: "To check" };
  return { fact: text.slice(0, at), relevance: text.slice(at + (old ?? RELEVANCE).length), label: old === EARLIER[0] ? "What would answer it" : "To check" };
}
