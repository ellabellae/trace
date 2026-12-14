"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/deviations", label: "Deviations" },
  { href: "/library", label: "Library" },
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
            className={`rounded px-2.5 py-1 text-sm font-medium ${active ? "bg-paper text-ink" : "text-muted hover:bg-paper hover:text-ink"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

// A row in the deviations queue; marks itself when its deviation is open.
// The open deviation's row also shows its detail (full title, status, owner).
export function QueueLink({ id, children, detail }: { id: string; children: React.ReactNode; detail?: React.ReactNode }) {
  const active = usePathname() === `/deviations/${id}`;
  return (
    <Link
      href={`/deviations/${id}`}
      aria-current={active ? "page" : undefined}
      className={`block px-4 py-2 ${active ? "bg-accent-soft" : "hover:bg-paper"}`}
    >
      {children}
      {active && detail}
    </Link>
  );
}
