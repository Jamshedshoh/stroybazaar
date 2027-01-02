import { buttonClass } from "@stroybazaar/ui";
import { ClipboardList, LogOut, Truck, User } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { NavLink } from "@/components/nav-link";
import { logout } from "@/lib/actions";
import { getViewer } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

const ICON = "h-4 w-4 shrink-0";

export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const [{ t }, viewer] = await Promise.all([getI18n(), getViewer()]);
  return (
    <div className="mx-auto min-h-screen max-w-2xl">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white">
        <div className="flex items-center gap-2 px-4 py-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-500 font-bold text-stone-950">S</span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">StroyBazaar</span>
          <LanguageSwitcher />
          <form action={logout}>
            <button className={buttonClass("ghost", "sm")} aria-label={t("nav.logout")} title={t("nav.logout")}>
              <LogOut className={ICON} />
            </button>
          </form>
        </div>
        {viewer.signedIn && (
          <nav className="flex gap-1 overflow-x-auto px-2 pb-2">
            <NavLink href="/orders">
              <ClipboardList className={ICON} /> {t("nav.orders")}
            </NavLink>
            {viewer.me.oldLoads && (
              <NavLink href="/loads">
                <Truck className={ICON} /> {t("nav.loads")}
              </NavLink>
            )}
            <NavLink href="/profile">
              <User className={ICON} /> {t("nav.profile")}
            </NavLink>
          </nav>
        )}
      </header>
      <main className="px-4 py-6">{children}</main>
    </div>
  );
}
