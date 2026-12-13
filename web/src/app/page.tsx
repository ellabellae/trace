import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Home() {
  const sql = db();
  const [counts] = await sql`
    select (select count(*)::int from findings) as findings,
           (select count(*)::int from letters) as letters,
           (select count(*)::int from letters where held_out) as held_out`;
  const sample = await sql`
    select f.id, f.failure_type, f.failure_quote, l.firm
    from findings f join letters l on l.id = f.letter_id
    where not l.held_out order by f.id limit 3`;
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-xl font-semibold">Trace</h1>
      <p className="mt-2">
        {counts.findings} findings from {counts.letters} letters ({counts.held_out} held out).
      </p>
      <ul className="mt-4 space-y-3">
        {sample.map((f) => (
          <li key={f.id}>
            <b>{f.firm}</b>, {f.failure_type}: “{f.failure_quote}”
          </li>
        ))}
      </ul>
    </main>
  );
}
