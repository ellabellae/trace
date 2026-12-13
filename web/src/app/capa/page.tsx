import Link from "next/link";
import { decideCapa } from "@/app/actions";
import { capaProblems, POINT_RULES, type Problem } from "@/lib/capa";
import { formatDate, plural } from "@/lib/format";
import { canDecideCapa } from "@/lib/rules";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";
import type { Site } from "@/lib/site/types";

export const dynamic = "force-dynamic";

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The problems managers should decide on, ranked.
export default async function CapaManagement() {
  const [{ person }, site] = await Promise.all([requireSession(), getSite()]);
  const problems = await capaProblems(site);
  const open = problems.filter((p) => !p.decision);
  const decided = problems.filter((p) => p.decision);
  const mayDecide = canDecideCapa(person);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">CAPA management</h1>
      <p className="max-w-4xl text-muted">
        Problems to decide on, ranked. They come from investigators who recommended a CAPA, and from groups of related
        deviations Trace found that have no CAPA, or have one after which the problem came back.
      </p>
      <details className="mt-2 max-w-4xl text-sm">
        <summary className="text-accent underline-offset-2 hover:underline">How the rank is built</summary>
        <ul className="mt-1 space-y-0.5 text-muted">
          <li>Batches affected: {POINT_RULES.batches}.</li>
          <li>Recurrence: {POINT_RULES.recurrence}.</li>
          <li>Cause type: {POINT_RULES.cause}. FDA criticises investigations that close repeatedly on human error.</li>
          <li>FDA exposure: {POINT_RULES.fda}. It counts how often FDA has acted on this kind of failure at other firms. It is not a measure of patient harm.</li>
          <li>The points add up, and the highest total ranks first. The cut-offs are defaults and have not been validated.</li>
        </ul>
      </details>
      {!mayDecide && <p className="mt-3 text-sm text-muted">You can read this tab. Only a manager can open or decline a CAPA.</p>}

      <h2 className="mt-6 text-base font-semibold">To decide ({open.length})</h2>
      <ol className="mt-2 space-y-3">
        {open.map((p, i) => (
          <ProblemRow key={p.key} problem={p} rank={i + 1} site={site} mayDecide={mayDecide} />
        ))}
      </ol>
      {open.length === 0 && <p className="mt-2 text-sm text-muted">Nothing is waiting for a decision.</p>}

      {decided.length > 0 && (
        <>
          <h2 className="mt-8 text-base font-semibold">Decided ({decided.length})</h2>
          <ol className="mt-2 space-y-3">
            {decided.map((p) => (
              <ProblemRow key={p.key} problem={p} rank={null} site={site} mayDecide={mayDecide} />
            ))}
          </ol>
        </>
      )}
    </>
  );
}

function Input({ label, points, max, children }: { label: string; points: number; max: number; children: React.ReactNode }) {
  return (
    <div className="border-l border-line pl-3">
      <p className="flex items-baseline justify-between gap-2 text-xs text-muted">
        <span>{label}</span>
        <span className={points ? "font-medium text-ink" : ""}>
          {points} of {max}
        </span>
      </p>
      <div className="mt-0.5 text-sm">{children}</div>
    </div>
  );
}

function ProblemRow({ problem: p, rank, site, mayDecide }: { problem: Problem; rank: number | null; site: Site; mayDecide: boolean }) {
  const name = (id: string) => site.people.find((x) => x.id === id)?.name ?? id;
  const peak = Math.max(1, ...p.trend.map((t) => t.count));
  const first = p.deviations[0];
  const last = p.deviations[p.deviations.length - 1];
  return (
    <li className="rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        {rank !== null && (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-semibold text-surface" title="Rank">
            {rank}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold">{p.title}</h3>
          <p className="text-sm text-muted">
            {p.recommended.length > 0 && (
              <span className="mr-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
                CAPA recommended by {[...new Set(p.recommended.map((r) => name(r.deviation.owner ?? "")))].join(", ")}
              </span>
            )}
            {p.detected && <span className="mr-2 rounded-full border border-line px-2 py-0.5 text-xs">Detected by Trace</span>}
            {plural(p.deviations.length, "deviation")}
            {p.deviations.length > 1 ? `, ${formatDate(first.raised_at)} to ${formatDate(last.raised_at)}` : `, ${formatDate(first.raised_at)}`}
          </p>
        </div>
        <p className="text-right text-sm">
          <span className="text-2xl font-semibold">{p.points.total}</span>
          <span className="text-muted"> of 11 points</span>
        </p>
      </div>

      {p.recommended.map((r) => (
        <p key={r.deviation.id} className="mt-2 border-l-2 border-accent pl-3 text-sm">
          <span className="font-medium">{name(r.deviation.owner ?? "")}</span> on {r.deviation.id}: {r.reason}
        </p>
      ))}

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1.3fr_1fr_1.6fr_11rem]">
        <Input label="Batches affected" points={p.points.batches} max={3}>
          <span className="font-medium">{p.batches.length}</span>
          <span className="block text-xs text-muted">{p.batches.slice(0, 6).join(", ") || "Raised against equipment only"}</span>
        </Input>
        <Input label="Recurrence" points={p.points.recurrence} max={3}>
          <span className="font-medium">{p.deviations.length === 1 ? "Once" : `${p.deviations.length} times`}</span>
          {p.failedCapa ? (
            <span className="block text-xs font-medium text-danger">
              {p.failedCapa.capa.id} was opened {formatDate(p.failedCapa.capa.opened_on)}; it came back {p.failedCapa.cameBack.length === 1 ? "once" : `${p.failedCapa.cameBack.length} times`} after
            </span>
          ) : (
            <span className="block text-xs text-muted">{p.deviations.some((d) => d.capa) ? "A CAPA exists" : "No CAPA opened"}</span>
          )}
        </Input>
        <Input label="Cause type" points={p.points.cause} max={2}>
          {p.causes.length ? (
            p.causes.map((c) => (
              <span key={c.type} className={`block ${c.type === "Operator error" && c.count >= 2 ? "font-medium text-danger" : ""}`}>
                {c.type === "Operator error" ? "Person (operator error)" : c.type}: {c.count}
              </span>
            ))
          ) : (
            <span className="text-muted">Not recorded yet</span>
          )}
        </Input>
        <Input label="FDA exposure" points={p.points.fda} max={3}>
          <span className="font-medium">{plural(p.exposure.letters, "warning letter")}</span> with a close finding
          {p.exposure.topRule && (
            <span className="block text-xs text-muted">
              Most cited among them: {p.exposure.topRule}
              {p.exposure.topRuleCitations ? `, cited ${p.exposure.topRuleCitations} times on inspections in FY2025` : ""}
            </span>
          )}
          {p.exposure.closest && (
            <span className="block text-xs text-muted">
              Closest:{" "}
              <a href={p.exposure.closest.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
                {p.exposure.closest.firm}
              </a>
            </span>
          )}
        </Input>
        <div className="border-l border-line pl-3">
          <p className="text-xs text-muted">Deviations per month</p>
          <div className="mt-1 flex h-10 items-end gap-0.5" role="img" aria-label={`Deviations per month: ${p.trend.map((t) => `${MONTH[Number(t.month.slice(5)) - 1]} ${t.count}`).join(", ")}`}>
            {p.trend.map((t) => (
              <span key={t.month} className="flex flex-1 flex-col items-center justify-end" title={`${MONTH[Number(t.month.slice(5)) - 1]} ${t.month.slice(0, 4)}: ${t.count}`}>
                {t.count > 0 && <span className="text-[9px] leading-none text-muted">{t.count}</span>}
                <span className={`w-full rounded-sm ${t.count ? "bg-ink/70" : "bg-line"}`} style={{ height: t.count ? `${(t.count / peak) * 26}px` : "2px" }} />
              </span>
            ))}
          </div>
          <p className="flex justify-between text-[10px] text-muted">
            <span>{MONTH[Number(p.trend[0].month.slice(5)) - 1]}</span>
            <span>{MONTH[Number(p.trend[11].month.slice(5)) - 1]}</span>
          </p>
        </div>
      </div>

      <p className="mt-3 text-sm">
        {p.deviations.map((d) => (
          <Link key={d.id} href={d.state === "Closed" ? `/library/${d.id}` : `/deviations/${d.id}`} className="mr-3 font-mono text-[13px] text-accent underline-offset-2 hover:underline">
            {d.id}
          </Link>
        ))}
      </p>

      {p.decision ? (
        <p className={`mt-3 rounded-md px-3 py-2 text-sm ${p.decision.decision === "opened" ? "bg-accent-soft text-accent" : "bg-paper"}`}>
          <span className="font-medium">
            {p.decision.decision === "opened" ? "CAPA opened" : "CAPA declined"} by {name(p.decision.manager)} on {formatDate(p.decision.decided_at)}.
          </span>{" "}
          {p.decision.reason}
        </p>
      ) : (
        mayDecide && (
          <form action={decideCapa} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4 text-sm">
            <input type="hidden" name="problem" value={p.key} />
            <button type="submit" name="decision" value="opened" formNoValidate className="rounded-md bg-accent px-3 py-1.5 font-medium text-surface hover:bg-accent/90">
              Open a CAPA
            </button>
            <label className="min-w-64 flex-1">
              <span className="sr-only">Reason for declining</span>
              <input name="reason" required placeholder="Reason, if you decline" className="block w-full rounded-md border border-line bg-surface px-3 py-1.5 placeholder:text-muted/70" />
            </label>
            <button type="submit" name="decision" value="declined" className="rounded-md border border-ink/30 bg-surface px-3 py-1.5 font-medium hover:bg-paper">
              Decline with a reason
            </button>
          </form>
        )
      )}
    </li>
  );
}
