import { ArrowUpRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

export function Stat({ label, value, hint, href, icon: Icon }: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  href?: string;
  icon?: LucideIcon;
}) {
  const content = (
    <>
      <div className="flex items-center justify-between">
        {Icon && <Icon aria-hidden className="size-9 rounded-xl bg-amber-100 p-2 text-amber-900" />}
        {href && <ArrowUpRight aria-hidden size={17} className="ml-auto text-stone-500 group-hover:text-brand-700" />}
      </div>
      <p className="mt-3 text-sm font-medium text-stone-600">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">{value}</p>
      {hint && <p className="mt-2 text-xs leading-relaxed text-stone-600">{hint}</p>}
    </>
  );
  const styles = "group block min-w-0 rounded-2xl border border-stone-200 bg-white p-4 wrap-anywhere shadow-xs sm:p-5";
  return href ? <Link className={styles + " transition hover:border-brand-500 hover:shadow-md"} href={href}>{content}</Link>
    : <div className={styles}>{content}</div>;
}
