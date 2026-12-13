"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/deviations", label: "Deviations" },
  { href: "/library", label: "Library" },
  { href: "/capa", label: "CAPA management" },
];

export function NavTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Tabs" className="flex gap-1 print:hidden">
      {TABS.map((t) => {
        const active = path === t.href || path.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${active ? "bg-ink text-surface" : "text-muted hover:bg-paper hover:text-ink"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

// A row in the deviations queue; marks itself when its deviation is open.
export function QueueLink({ id, children }: { id: string; children: React.ReactNode }) {
  const active = usePathname() === `/deviations/${id}`;
  return (
    <Link
      href={`/deviations/${id}`}
      aria-current={active ? "page" : undefined}
      className={`block border-l-2 px-4 py-3 hover:bg-paper ${active ? "border-accent bg-accent-soft/50" : "border-transparent"}`}
    >
      {children}
    </Link>
  );
}
