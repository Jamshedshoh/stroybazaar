import { BrandMark } from "@stroybazaar/ui";
import { buttonClass } from "@stroybazaar/ui";
import { ClipboardList, LayoutDashboard, LogOut, Megaphone, Package, Percent, Receipt, Settings } from "lucide-react";
import { chooseSupplier, logout } from "@/lib/actions";
import type { Viewer } from "@/lib/api";
import type { SupplierDictionary } from "@/lib/dictionaries";
import { getI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "./language-switcher";
import { NavLink } from "./nav-link";
import { SupplierStatusBadge } from "./ui";

const ICON = "size-[18px] shrink-0";

type NavItem = { href: string; label: keyof SupplierDictionary; icon: React.ReactNode; exact?: boolean; feature?: "campaigns" | "spots" };

const NAV: NavItem[] = [
  { href: "/", label: "nav.overview", icon: <LayoutDashboard className={ICON} />, exact: true },
  { href: "/products", label: "nav.products", icon: <Package className={ICON} /> },
  // Shown once the StroyBazaar team switches campaigns on for this supplier.
  { href: "/campaigns", label: "nav.campaigns", icon: <Percent className={ICON} />, feature: "campaigns" },
  { href: "/spots", label: "nav.spots", icon: <Megaphone className={ICON} />, feature: "spots" },
  { href: "/rfqs", label: "nav.rfqs", icon: <ClipboardList className={ICON} /> },
  { href: "/orders", label: "nav.orders", icon: <Receipt className={ICON} /> },
  { href: "/settings", label: "nav.settings", icon: <Settings className={ICON} /> },
];

export async function Shell({ me, children }: { me: Extract<Viewer, { status: "ok" }>; children: React.ReactNode }) {
  const { t } = await getI18n();

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="bg-[#1d2023] text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:overflow-y-auto lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center gap-3 px-5 py-5">
          <BrandMark />
          <span className="min-w-0 leading-tight">
            <span className="block text-base font-bold tracking-tight wrap-anywhere">{me.supplier.name}</span>
            <span className="block text-xs text-stone-300">StroyBazaar</span>
          </span>
        </div>
        {me.suppliers.length > 1 && (
          <form action={chooseSupplier} className="flex gap-1 px-4 pb-3">
            <input type="hidden" name="next" value="/" />
            <label className="sr-only" htmlFor="switch-supplier">
              {t("nav.switchSupplier")}
            </label>
            <select
              id="switch-supplier"
              name="supplierId"
              defaultValue={me.supplier.id}
              className="min-w-0 flex-1 text-stone-900 rounded-md border border-stone-300 bg-white px-2 py-1 text-sm"
            >
              {me.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button className={buttonClass("secondary", "sm")}>{t("nav.switch")}</button>
          </form>
        )}
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-y-auto">
          {/* Open campaigns lock prices even when campaigns are switched off, so their menu stays until they end. */}
          {NAV.filter((item) => !item.feature || me.supplier.features.includes(item.feature) || (item.feature === "campaigns" ? me.supplier.hasOpenCampaigns : me.supplier.hasOpenBookings)).map((item) => (
            <NavLink key={item.href} href={item.href} exact={item.exact}>
              {item.icon}
              {t(item.label)}
            </NavLink>
          ))}
        </nav>
        <div className="hidden space-y-3 border-t border-white/15 p-5 lg:block">
          <SupplierStatusBadge status={me.supplier.status} t={t} />
          <p className="truncate text-sm text-stone-200">{me.user.name ?? me.user.phone}</p>
          <LanguageSwitcher />
          <form action={logout}>
            <button className={`${buttonClass("ghost", "sm")} w-full justify-start !text-white hover:!bg-white/10`}>
              <LogOut className={ICON} /> {t("nav.logout")}
            </button>
          </form>
        </div>
      </aside>
      <div className="min-w-0">
        <div className="flex items-center justify-end gap-2 border-b border-stone-200 bg-white px-4 py-2 lg:hidden">
          <LanguageSwitcher />
          <form action={logout}>
            <button className={buttonClass("ghost", "sm")} aria-label={t("nav.logout")}>
              <LogOut className={ICON} />
            </button>
          </form>
        </div>
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
