import Link from "next/link";
import { notFound } from "next/navigation";
import { SimulatedConnection } from "@/components/badges";
import { formatDate, formatDateTime } from "@/lib/format";
import { SOURCES, type SourceKey } from "@/lib/gather";
import { requireSession } from "@/lib/session";
import { getSite } from "@/lib/site";
import type { BatchRecord, Equipment, LabResult, MaintenanceWorkOrder, Person, Site, Sop } from "@/lib/site/types";

export const dynamic = "force-dynamic";

// One record as its source system holds it. Reached from the evidence on an
// investigation, and read-only: Trace reads the site's systems, it does not
// change them.
export default async function RecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ source: string; id: string }>;
  searchParams: Promise<{ from?: string; section?: string }>;
}) {
  const [{ source, id: rawId }, { from, section }, site] = await Promise.all([params, searchParams, getSite(), requireSession()]);
  if (!(source in SOURCES)) notFound();
  const key = source as SourceKey;
  const id = decodeURIComponent(rawId);
  const body = render(site, key, id, from, section);
  if (!body) notFound();
  const back = from && site.deviations.some((d) => d.id === from) ? from : null;

  return (
    <>
      <Link href={back ? `/deviations/${back}` : "/"} className="text-sm text-muted underline-offset-2 hover:underline">
        {back ? `Back to ${back}` : "Deviations"}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted">
          {SOURCES[key].name}, {SOURCES[key].holds.toLowerCase()}
        </span>
        <SimulatedConnection />
      </div>
      <div className="mt-1 max-w-4xl">{body}</div>
    </>
  );
}

function render(site: Site, source: SourceKey, id: string, from: string | undefined, section: string | undefined) {
  const person = (pid: string | null) => site.people.find((p) => p.id === pid);
  const name = (pid: string | null) => person(pid)?.name ?? pid ?? "Not recorded";
  const link = (s: SourceKey, rid: string) => `/records/${s}/${encodeURIComponent(rid)}${from ? `?from=${from}` : ""}`;

  if (source === "maximo") {
    const equipment = site.equipment.find((e) => e.id === id || e.logbook.some((w) => w.id === id));
    if (!equipment) return null;
    const order = equipment.logbook.find((w) => w.id === id);
    return <WorkOrderView equipment={equipment} order={order} name={name} link={link} />;
  }
  if (source === "sap") {
    const batch = site.batch_records.find((b) => b.id === id);
    return batch ? <BatchRecordView batch={batch} site={site} name={name} link={link} /> : null;
  }
  if (source === "labware") {
    const result = site.lab_results.find((r) => r.id === id);
    const batchId = result?.batch_id ?? id;
    const results = site.lab_results.filter((r) => r.batch_id === batchId);
    if (!result && !site.batch_records.some((b) => b.id === id)) return null;
    return <LabView batchId={batchId} results={results} selected={result?.id} name={name} link={link} />;
  }
  if (source === "veeva") {
    const sop = site.sops.find((s) => s.id === id);
    return sop ? <SopView sop={sop} section={section} /> : null;
  }
  const p = person(id);
  return p ? <PersonView person={p} site={site} link={link} /> : null;
}

type Name = (id: string | null) => string;
type LinkTo = (source: SourceKey, id: string) => string;

const linkClass = "font-mono text-xs font-medium text-accent underline-offset-2 hover:underline";

function Title({ number, children }: { number: string; children: React.ReactNode }) {
  return (
    <h1 className="text-xl font-semibold">
      <span className="font-mono">{number}</span>
      <span className="ml-3 font-normal">{children}</span>
    </h1>
  );
}

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 border-t border-line pt-4">
      {title && <h2 className="mb-3 text-base font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

function Fields({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="space-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex gap-3">
          <dt className="w-40 shrink-0 text-muted">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function WorkOrderView({ equipment, order, name, link }: { equipment: Equipment; order: MaintenanceWorkOrder | undefined; name: Name; link: LinkTo }) {
  const logbook = [...equipment.logbook].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      {order ? (
        <Title number={order.id}>{order.type} maintenance work order</Title>
      ) : (
        <Title number={equipment.id}>Logbook, {equipment.name}</Title>
      )}
      {order && (
        <Card>
          <Fields
            rows={[
              ["Equipment", `${equipment.name} (${equipment.id}), ${equipment.type}, ${equipment.area}`],
              ["Type", order.type],
              ["Raised", formatDate(order.date)],
              ["Work done", order.description],
              ["Technician", order.technician ? <Link href={link("hr", order.technician)} className="text-accent underline-offset-2 hover:underline">{name(order.technician)}</Link> : "Not recorded"],
              [
                "Status",
                order.status === "Completed" ? (
                  `Completed${order.completed_on ? ` ${formatDate(order.completed_on)}` : ""}`
                ) : (
                  <span className="font-medium text-warn">{order.status}, never closed out</span>
                ),
              ],
            ]}
          />
        </Card>
      )}
      <Card title={`Logbook for ${equipment.name}: ${logbook.length} maintenance work orders`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="py-1.5 pr-4 font-medium">Work order</th>
              <th className="py-1.5 pr-4 font-medium">Date</th>
              <th className="py-1.5 pr-4 font-medium">Type</th>
              <th className="py-1.5 pr-4 font-medium">Work done</th>
              <th className="py-1.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {logbook.map((w) => (
              <tr key={w.id} className={`align-top ${w.id === order?.id ? "bg-accent-soft" : ""}`}>
                <td className="py-1.5 pr-4 whitespace-nowrap">
                  <Link href={link("maximo", w.id)} className={linkClass}>
                    {w.id}
                  </Link>
                </td>
                <td className="py-1.5 pr-4 whitespace-nowrap">{formatDate(w.date)}</td>
                <td className="py-1.5 pr-4">{w.type}</td>
                <td className="py-1.5 pr-4">{w.description}</td>
                <td className={`py-1.5 ${w.status === "Completed" ? "" : "font-medium text-warn"}`}>{w.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

function BatchRecordView({ batch, site, name, link }: { batch: BatchRecord; site: Site; name: Name; link: LinkTo }) {
  const doc = batch.document;
  const equipmentName = (id: string) => site.equipment.find((e) => e.id === id)?.name ?? id;
  return (
    <>
      <Title number={batch.id}>Batch record, {batch.product}</Title>
      <Card>
        <Fields
          rows={[
            ["Process order", batch.process_order],
            ["Status", batch.status + (batch.released_on ? `, ${formatDate(batch.released_on)}` : "")],
            ["Manufactured", `${formatDateTime(batch.started_at)} to ${formatDateTime(batch.ended_at)}`],
            ["Batch size", `${doc.batch_size_units.toLocaleString("en-GB")} units`],
            ["Yield", `${doc.yield.percent}% (limit ${doc.yield.low} to ${doc.yield.high})`],
            ["Lab results", <Link key="lab" href={link("labware", batch.id)} className="text-accent underline-offset-2 hover:underline">Open in LabWare</Link>],
          ]}
        />
      </Card>
      <Card title="Materials">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="py-1.5 pr-4 font-medium">Material</th>
              <th className="py-1.5 pr-4 font-medium">Lot</th>
              <th className="py-1.5 font-medium">Supplier</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {doc.materials.map((m) => (
              <tr key={m.lot}>
                <td className="py-1 pr-4">{m.material}</td>
                <td className="py-1 pr-4 font-mono text-xs">{m.lot}</td>
                <td className="py-1">{m.supplier}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Steps">
        <ol className="divide-y divide-line">
          {doc.steps.map((s) => (
            <li key={s.step} className="py-3 first:pt-0 last:pb-0">
              <p className="font-medium">{s.name}</p>
              <p className="text-sm text-muted">
                {formatDateTime(s.start)} to {formatDateTime(s.end)} on{" "}
                <Link href={link("maximo", s.equipment)} className="text-accent underline-offset-2 hover:underline">
                  {equipmentName(s.equipment)} ({s.equipment})
                </Link>
                , under{" "}
                <Link href={link("veeva", s.sop)} className="text-accent underline-offset-2 hover:underline">
                  {s.sop}
                </Link>
                {s.sop_section ? ` section ${s.sop_section}` : ""}
              </p>
              <p className="text-sm">
                Operator {name(s.operator)}.{" "}
                {s.verified_by ? (
                  `Verified by ${name(s.verified_by)}${s.verified_at ? `, ${formatDateTime(s.verified_at)}` : ""}.`
                ) : (
                  <span className="font-medium text-warn">Second-person verification is blank.</span>
                )}
              </p>
              {s.readings.length > 0 && (
                <ul className="mt-1 text-sm">
                  {s.readings.map((r) => (
                    <li key={r.parameter} className={r.in_spec ? "" : "font-medium text-warn"}>
                      {r.parameter}: {r.value}
                      {r.unit ? ` ${r.unit}` : ""}
                      {r.low !== null || r.high !== null
                        ? ` (limit ${r.low !== null && r.high !== null ? `${r.low} to ${r.high}` : r.low !== null ? `minimum ${r.low}` : `maximum ${r.high}`})`
                        : ""}
                      {r.in_spec ? "" : ", out of specification"}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      </Card>
      <Card title="Signatures">
        {doc.signatures.length ? (
          <ul className="text-sm">
            {doc.signatures.map((s) => (
              <li key={`${s.meaning}:${s.person}`}>
                {s.meaning}: {name(s.person)}, {formatDate(s.date)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">None recorded.</p>
        )}
      </Card>
    </>
  );
}

function LabView({ batchId, results, selected, name, link }: { batchId: string; results: LabResult[]; selected: string | undefined; name: Name; link: LinkTo }) {
  return (
    <>
      <Title number={selected ?? batchId}>{selected ? results.find((r) => r.id === selected)?.test : `Lab results for batch ${batchId}`}</Title>
      <Card title={`All results for batch ${batchId}`}>
        {results.length === 0 ? (
          <p className="text-sm text-muted">No results are recorded for this batch yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="py-1.5 pr-4 font-medium">Result</th>
                <th className="py-1.5 pr-4 font-medium">Test</th>
                <th className="py-1.5 pr-4 font-medium">Value</th>
                <th className="py-1.5 pr-4 font-medium">Limit</th>
                <th className="py-1.5 pr-4 font-medium">Outcome</th>
                <th className="py-1.5 font-medium">Analyst</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {results.map((r) => (
                <tr key={r.id} className={`align-top ${r.id === selected ? "bg-accent-soft" : ""}`}>
                  <td className="py-1.5 pr-4 whitespace-nowrap">
                    <Link href={link("labware", r.id)} className={linkClass}>
                      {r.id}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-4">
                    {r.test}
                    {r.note && <p className="text-xs text-muted">{r.note}</p>}
                  </td>
                  <td className="py-1.5 pr-4 whitespace-nowrap">
                    {r.value} {r.unit}
                  </td>
                  <td className="py-1.5 pr-4 whitespace-nowrap">{r.limit_text}</td>
                  <td className={`py-1.5 pr-4 ${r.passed ? "" : "font-medium text-warn"}`}>{r.passed ? "Pass" : "Fail"}</td>
                  <td className="py-1.5 whitespace-nowrap">
                    {name(r.analyst)}, {formatDate(r.tested_on)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-3 text-sm">
          <Link href={link("sap", batchId)} className="text-accent underline-offset-2 hover:underline">
            Open the batch record in SAP
          </Link>
        </p>
      </Card>
    </>
  );
}

// With a section given, the page opens at it (the address ends in its anchor)
// and marks it.
function SopView({ sop, section }: { sop: Sop; section?: string }) {
  return (
    <>
      <Title number={sop.id}>{sop.title}</Title>
      <Card>
        <dl className="space-y-1 text-sm">
          {sop.sections.map((s) => (
            <div
              key={s.number}
              id={`section-${s.number}`}
              className={`scroll-mt-24 rounded px-3 py-1.5 ${s.number === section ? "bg-accent-soft outline outline-1 outline-accent/40" : ""}`}
            >
              <dt className="font-medium">
                {s.number} {s.heading}
              </dt>
              <dd>{s.text}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </>
  );
}

function PersonView({ person, site, link }: { person: Person; site: Site; link: LinkTo }) {
  const title = (id: string) => site.sops.find((s) => s.id === id)?.title ?? "";
  return (
    <>
      <Title number={person.id}>{person.name}</Title>
      <Card>
        <Fields
          rows={[
            ["Role", person.role],
            ["Department", person.department],
            ["Shift", person.shift],
          ]}
        />
      </Card>
      <Card title="Training records">
        {person.training.length === 0 ? (
          <p className="text-sm text-muted">No training records are held for this person.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="py-1.5 pr-4 font-medium">SOP</th>
                <th className="py-1.5 pr-4 font-medium">Title</th>
                <th className="py-1.5 font-medium">Completed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {person.training.map((t) => (
                <tr key={`${t.sop} ${t.section ?? ""}`}>
                  <td className="py-1 pr-4 whitespace-nowrap">
                    <Link href={link("veeva", t.sop)} className={linkClass}>
                      {t.sop}
                    </Link>
                    {t.section ? ` section ${t.section}` : ""}
                  </td>
                  <td className="py-1 pr-4">{title(t.sop)}</td>
                  <td className="py-1 whitespace-nowrap">{formatDate(t.completed_on)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
