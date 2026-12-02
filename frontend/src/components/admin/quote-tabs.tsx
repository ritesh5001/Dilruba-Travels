"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/admin/quotes", label: "Quotes" },
  { href: "/admin/products", label: "Products" },
];

/** Quotes and the products added to them sit side by side under Quotes. */
export function QuoteTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Quotes sections" className="mb-5 flex gap-1 border-b border-line">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${active ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
