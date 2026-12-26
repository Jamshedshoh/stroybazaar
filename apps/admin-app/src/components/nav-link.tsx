"use client";

import { cx } from "@stroybazaar/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, exact, children }: { href: string; exact?: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors lg:wrap-anywhere lg:whitespace-normal",
        active ? "bg-brand-500 text-stone-950 font-semibold" : "text-stone-200 hover:bg-white/10",
      )}
    >
      {children}
    </Link>
  );
}
