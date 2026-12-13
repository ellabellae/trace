import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";

type Row = { position: number; paper: string; trace: string; result: string | null; data: string | null };

// How Trace was tested. So far: the comparison with the paper it builds on,
// from the paper_comparison table (db/results.sql).
export default async function ResultsPage() {
  await requireSession();
  const rows = await db()<Row[]>`select position, paper, trace, result, data from paper_comparison order by position`;
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-xl font-semibold tracking-tight">Results</h1>
      <section className="mt-4 rounded-xl border border-line bg-surface p-5">
        <h2 className="text-base font-semibold">How this builds on the paper</h2>
        <p className="mt-1 text-sm text-muted">
          Salami et al.,{" "}
          <a href="https://arxiv.org/abs/2404.15578" className="text-accent underline-offset-2 hover:underline">
            arXiv:2404.15578
          </a>
        </p>
        <table className="mt-3 w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="w-[30%] py-2 pr-5 font-medium">Paper</th>
              <th className="w-[30%] py-2 pr-5 font-medium">Trace</th>
              <th className="py-2 pr-5 font-medium">Result</th>
              <th className="w-28 py-2 font-medium">Data</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.position} className="align-top">
                <td className="py-2.5 pr-5 text-muted">{r.paper}</td>
                <td className="py-2.5 pr-5">{r.trace}</td>
                <td className="py-2.5 pr-5 font-medium">{r.result}</td>
                <td className="py-2.5 text-muted">{r.data}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
