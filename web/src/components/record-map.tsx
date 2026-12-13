"use client";

import Link from "next/link";
import { useState } from "react";
import type { MapNode, MapNodeKey } from "@/lib/record-map";

type Centre = { id: string; system: string; lines: { label: string; value: string }[] };

// Where each node sits: a fixed cross around the deviation, never rearranged.
const PLACE: Record<MapNodeKey, string> = {
  sap: "col-start-2 row-start-1 self-end",
  labware: "col-start-1 row-start-2",
  maximo: "col-start-3 row-start-2",
  hr: "col-start-2 row-start-3 self-start",
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The reason a node carries a warning, short enough for one line on the node.
const short = (what: string) => what.split(/, |: “/)[0].replace(/\.$/, "");

// Records holding a value out of range, apart from those already warned about.
function outOfRange(n: MapNode) {
  return n.records.filter((r) => r.lines.some((l) => l.flag) && !n.warnings.some((w) => w.recordNumber === r.recordNumber));
}

// One line built from the map itself: "12 records from 4 systems · 1 missing".
function summary(nodes: MapNode[]) {
  const records = nodes.reduce((sum, n) => sum + n.records.length, 0);
  const systems = nodes.filter((n) => n.records.length > 0).length;
  const warnings = nodes.flatMap((n) => n.warnings);
  const missing = warnings.filter((w) => w.kind === "Missing record").length;
  const incomplete = warnings.length - missing;
  const out = nodes.reduce((sum, n) => sum + outOfRange(n).length, 0);
  return [
    `${count(records, "record")} from ${count(systems, "system")}`,
    missing > 0 && `${missing} missing`,
    incomplete > 0 && `${incomplete} incomplete`,
    out > 0 && `${out} out of range`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function RecordMap({ centre, nodes }: { centre: Centre; nodes: MapNode[] }) {
  const [open, setOpen] = useState<MapNodeKey | "centre" | null>(null);
  const node = nodes.find((n) => n.key === open);
  return (
    <section className="border-t border-line pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
        <h2 className="text-base font-semibold">Record map</h2>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-[2px] border border-accent bg-accent-soft" aria-hidden /> Detected here
          </span>
          <span className="flex items-center gap-1.5">
            <WarningMark /> Missing or out of range
          </span>
        </div>
      </div>
      <p className="mt-1 text-sm text-muted">{summary(nodes)}</p>

      <div className="relative mt-3">
        {/* The lines from the deviation to each node. */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden preserveAspectRatio="none" viewBox="0 0 100 100">
          <line x1="50" y1="50" x2="50" y2="14" stroke="var(--color-muted)" strokeOpacity="0.45" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <line x1="50" y1="50" x2="50" y2="86" stroke="var(--color-muted)" strokeOpacity="0.45" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <line x1="50" y1="50" x2="16" y2="50" stroke="var(--color-muted)" strokeOpacity="0.45" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <line x1="50" y1="50" x2="84" y2="50" stroke="var(--color-muted)" strokeOpacity="0.45" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="relative grid grid-cols-3 grid-rows-[1fr_auto_1fr] items-center gap-x-4 gap-y-5">
          <button
            type="button"
            onClick={() => setOpen(open === "centre" ? null : "centre")}
            aria-expanded={open === "centre"}
            className={`col-start-2 row-start-2 rounded-md border border-ink bg-ink px-3 py-2 text-center text-surface ${open === "centre" ? "outline outline-2 outline-offset-2 outline-accent" : ""}`}
          >
            <span className="block text-xs text-surface/80">{centre.system}</span>
            <span className="block font-mono text-sm font-semibold">{centre.id}</span>
            <span className="block text-xs text-surface/80">The deviation</span>
          </button>
          {nodes.map((n) => {
            const empty = n.records.length === 0 && n.warnings.length === 0;
            return (
              <button
                key={n.key}
                type="button"
                onClick={() => setOpen(open === n.key ? null : n.key)}
                aria-expanded={open === n.key}
                className={`${PLACE[n.key]} min-w-0 rounded-md border px-3 py-2 text-left ${
                  n.highlight ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-paper"
                } ${open === n.key ? "outline outline-2 outline-offset-2 outline-accent" : ""}`}
              >
                <span className="block text-xs text-muted">{n.system}</span>
                <span className="block text-sm font-semibold">{n.title}</span>
                <span className="block text-xs text-muted">{empty ? "No linked records" : count(n.records.length, "record")}</span>
                {n.highlight && <span className="mt-1 block text-xs font-medium text-accent">{n.highlight}</span>}
                {n.warnings.map((w) => (
                  <span key={w.recordNumber + w.what} title={w.what} className="mt-1 flex items-start gap-1.5 text-xs font-medium text-warn">
                    <WarningMark />
                    <span className="line-clamp-2">{short(w.what)}</span>
                  </span>
                ))}
                {outOfRange(n).map((r) => {
                  const l = r.lines.find((x) => x.flag)!;
                  return (
                    <span key={r.recordNumber} title={`${l.label}: ${l.value}`} className="mt-1 flex items-start gap-1.5 text-xs font-medium text-warn">
                      <WarningMark />
                      <span className="line-clamp-2">
                        {l.label}: {l.value}
                      </span>
                    </span>
                  );
                })}
              </button>
            );
          })}
        </div>
      </div>

      {open === "centre" && (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-sm font-semibold">
            {centre.system} <span className="font-mono">{centre.id}</span>
          </h3>
          <dl className="mt-2 space-y-1 text-sm">
            {centre.lines.map((l) => (
              <div key={l.label} className="flex gap-3">
                <dt className="w-32 shrink-0 text-muted">{l.label}</dt>
                <dd>{l.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {node && (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-sm font-semibold">
            {node.title}, {node.system}
          </h3>
          {node.warnings.map((w) => (
            <p key={w.recordNumber + w.what} className="mt-2 flex items-start gap-2 text-sm">
              <WarningMark />
              <span>
                <span className="font-medium">{w.kind}:</span> {w.what}{" "}
                <Link href={w.href} className="font-mono text-xs text-accent underline-offset-2 hover:underline">
                  {w.recordNumber}
                </Link>
              </span>
            </p>
          ))}
          {node.records.length === 0 && node.warnings.length === 0 && <p className="mt-2 text-sm text-muted">Trace found no record in {node.system} linked to this deviation.</p>}
          <ul className="mt-2 divide-y divide-line">
            {node.records.map((r) => (
              <li key={r.recordNumber} className="py-1.5">
                <details>
                  <summary className="flex flex-wrap items-baseline gap-x-3 text-sm">
                    <Link href={r.href} className="font-mono text-xs font-medium text-accent underline-offset-2 hover:underline">
                      {r.recordNumber}
                    </Link>
                    <span className="font-medium">{r.title}</span>
                    <span className="text-muted">{r.why}</span>
                  </summary>
                  <dl className="mt-2 space-y-1 pl-4 text-sm">
                    {r.lines.map((l) => (
                      <div key={l.label} className="flex gap-3">
                        <dt className="w-40 shrink-0 text-muted">{l.label}</dt>
                        <dd className={l.flag ? "font-medium text-warn" : ""}>{l.value}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function WarningMark() {
  return (
    <svg viewBox="0 0 16 16" className="mt-0.5 size-3 shrink-0 text-warn" aria-label="Warning" role="img">
      <path d="M8 1.5 15 14H1L8 1.5Z" fill="currentColor" />
      <path d="M8 6v4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="12" r="0.9" fill="#fff" />
    </svg>
  );
}
