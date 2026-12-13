"use client";

import Link from "next/link";
import { useState } from "react";
import type { MapNode, MapNodeKey } from "@/lib/record-map";

type Centre = { id: string; system: string; lines: { label: string; value: string }[] };

// Where each node sits: a fixed cross around the deviation, never rearranged.
const PLACE: Record<MapNodeKey, string> = {
  sap: "col-start-2 row-start-1",
  labware: "col-start-1 row-start-2",
  maximo: "col-start-3 row-start-2",
  hr: "col-start-2 row-start-3",
};

export function RecordMap({ centre, nodes }: { centre: Centre; nodes: MapNode[] }) {
  const [open, setOpen] = useState<MapNodeKey | "centre" | null>(null);
  const node = nodes.find((n) => n.key === open);
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-base font-semibold">Record map</h2>
        <p className="text-sm text-muted">Linked records by source system. Click a node to open its records.</p>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-sm border-2 border-accent bg-accent-soft" aria-hidden /> Where the deviation was detected
        </span>
        <span className="flex items-center gap-1.5">
          <WarningMark /> Something missing or out of range
        </span>
        <span className="rounded border border-dashed border-muted/60 px-1.5 py-0.5 text-[11px]">simulated connections</span>
      </div>

      <div className="relative mt-4">
        {/* The lines from the deviation to each node. */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden preserveAspectRatio="none" viewBox="0 0 100 100">
          <line x1="50" y1="50" x2="50" y2="14" stroke="var(--color-line)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <line x1="50" y1="50" x2="50" y2="86" stroke="var(--color-line)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <line x1="50" y1="50" x2="16" y2="50" stroke="var(--color-line)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          <line x1="50" y1="50" x2="84" y2="50" stroke="var(--color-line)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="relative grid grid-cols-3 grid-rows-[auto_auto_auto] items-center gap-x-4 gap-y-6">
          <button
            type="button"
            onClick={() => setOpen(open === "centre" ? null : "centre")}
            aria-expanded={open === "centre"}
            className={`col-start-2 row-start-2 rounded-lg border-2 border-ink bg-ink px-3 py-3 text-center text-surface ${open === "centre" ? "ring-2 ring-accent ring-offset-2" : ""}`}
          >
            <span className="block text-[11px] opacity-75">{centre.system}</span>
            <span className="block font-mono text-sm font-semibold">{centre.id}</span>
            <span className="block text-xs opacity-75">The deviation</span>
          </button>
          {nodes.map((n) => {
            const empty = n.records.length === 0 && n.warnings.length === 0;
            return (
              <button
                key={n.key}
                type="button"
                onClick={() => setOpen(open === n.key ? null : n.key)}
                aria-expanded={open === n.key}
                className={`${PLACE[n.key]} rounded-lg border-2 bg-surface px-3 py-2.5 text-left hover:bg-paper ${
                  n.highlight ? "border-accent bg-accent-soft/60" : "border-line"
                } ${open === n.key ? "ring-2 ring-accent ring-offset-2" : ""} ${empty ? "opacity-60" : ""}`}
              >
                <span className="block text-[11px] text-muted">{n.system}</span>
                <span className="block text-sm font-semibold">{n.title}</span>
                <span className="block text-xs text-muted">
                  {empty ? "No linked records" : `${n.records.length} ${n.records.length === 1 ? "record" : "records"}`}
                </span>
                {n.highlight && <span className="mt-1 block text-xs font-medium text-accent">{n.highlight}</span>}
                {n.warnings.map((w) => (
                  <span key={w.recordNumber + w.what} className="mt-1 flex items-start gap-1.5 text-xs font-medium text-warn">
                    <WarningMark />
                    <span className="line-clamp-2">{w.what}</span>
                  </span>
                ))}
              </button>
            );
          })}
        </div>
      </div>

      {open === "centre" && (
        <div className="mt-5 border-t border-line pt-4">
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
        <div className="mt-5 border-t border-line pt-4">
          <h3 className="text-sm font-semibold">
            {node.title}, {node.system}
          </h3>
          {node.warnings.map((w) => (
            <p key={w.recordNumber + w.what} className="mt-2 flex items-start gap-2 rounded-md border border-warn/40 bg-warn-soft/50 px-3 py-2 text-sm">
              <WarningMark />
              <span>
                <span className="font-medium">{w.kind}:</span> {w.what}{" "}
                <Link href={w.href} className="font-mono text-[13px] text-accent underline-offset-2 hover:underline">
                  {w.recordNumber}
                </Link>
              </span>
            </p>
          ))}
          {node.records.length === 0 && node.warnings.length === 0 && <p className="mt-2 text-sm text-muted">Trace found no record in {node.system} linked to this deviation.</p>}
          <ul className="mt-2 divide-y divide-line">
            {node.records.map((r) => (
              <li key={r.recordNumber} className="py-2">
                <details>
                  <summary className="flex flex-wrap items-baseline gap-x-3 text-sm">
                    <Link href={r.href} className="font-mono text-[13px] font-medium text-accent underline-offset-2 hover:underline">
                      {r.recordNumber}
                    </Link>
                    <span className="font-medium">{r.title}</span>
                    <span className="text-muted">{r.why}</span>
                  </summary>
                  <dl className="mt-2 space-y-1 pl-4 text-sm">
                    {r.lines.map((l) => (
                      <div key={l.label} className="flex gap-3">
                        <dt className="w-40 shrink-0 text-muted">{l.label}</dt>
                        <dd className={l.flag ? "font-medium text-danger" : ""}>{l.value}</dd>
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
    <svg viewBox="0 0 16 16" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-label="Warning" role="img">
      <path d="M8 1.5 15 14H1L8 1.5Z" fill="currentColor" />
      <path d="M8 6v4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="12" r="0.9" fill="#fff" />
    </svg>
  );
}
