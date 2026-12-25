"use client";

import { cx } from "@stroybazaar/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** The catalog's sections. The first (the tree) is active on every page the others don't claim, node pages included. */
export function CatalogTabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const claimed = tabs.slice(1).find((tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`));
  const active = claimed ?? tabs[0];
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-stone-200">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab === active ? "page" : undefined}
          className={cx(
            "-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
            tab === active ? "border-brand-500 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-900",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
