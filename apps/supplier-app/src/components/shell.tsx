import { buttonClass } from "@stroybazaar/ui";
import { ClipboardList, CreditCard, LayoutDashboard, LifeBuoy, LogOut, Megaphone, Package, Percent, Receipt, Settings, Truck, Users } from "lucide-react";
import { chooseSupplier, logout } from "@/lib/actions";
import { getPaymentOptions, type Viewer } from "@/lib/api";
import type { SupplierDictionary } from "@/lib/dictionaries";
import { getI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "./language-switcher";
import { NavLink } from "./nav-link";
import { SupplierStatusBadge } from "./ui";

const ICON = "h-4 w-4";

type NavItem = { href: string; label: keyof SupplierDictionary; icon: React.ReactNode; exact?: boolean; feature?: "campaigns" | "spots"; payments?: true; master?: true };

const NAV: NavItem[] = [
  { href: "/", label: "nav.overview", icon: <LayoutDashboard className={ICON} />, exact: true },
  { href: "/products", label: "nav.products", icon: <Package className={ICON} /> },
  // Shown once the StroyBazaar team switches campaigns on for this supplier.
  { href: "/campaigns", label: "nav.campaigns", icon: <Percent className={ICON} />, feature: "campaigns" },
  { href: "/spots", label: "nav.spots", icon: <Megaphone className={ICON} />, feature: "spots" },
  { href: "/rfqs", label: "nav.rfqs", icon: <ClipboardList className={ICON} /> },
  { href: "/orders", label: "nav.orders", icon: <Receipt className={ICON} /> },
  { href: "/delivery", label: "nav.delivery", icon: <Truck className={ICON} /> },
  { href: "/payments", label: "nav.payments", icon: <CreditCard className={ICON} />, payments: true },
  // Only masters manage the staff.
  { href: "/staff", label: "staff.title", icon: <Users className={ICON} />, master: true },
  { href: "/settings", label: "nav.settings", icon: <Settings className={ICON} /> },
  { href: "/help", label: "nav.help", icon: <LifeBuoy className={ICON} /> },
];

export async function Shell({ me, children }: { me: Extract<Viewer, { status: "ok" }>; children: React.ReactNode }) {
  const { t } = await getI18n();
  const paying = await getPaymentOptions();
  // Shown once something is paid for here; also when payment-api can't say.
  const showPayments = !paying || paying.adsOn || paying.premiumOn || paying.hasPayments;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="border-b border-stone-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center gap-2 px-4 py-4">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-500 font-bold text-stone-950">S</span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold">{me.supplier.name}</span>
            <span className="block text-xs text-stone-500">StroyBazaar</span>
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
              className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-sm"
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
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-1 lg:flex-col lg:overflow-visible">
          {/* Open campaigns lock prices even when campaigns are switched off, so their menu stays until they end. */}
          {NAV.filter((item) => (item.master ? me.supplier.isMaster : item.payments ? showPayments : !item.feature || me.supplier.features.includes(item.feature) || (item.feature === "campaigns" ? me.supplier.hasOpenCampaigns : me.supplier.hasOpenBookings))).map((item) => (
            <NavLink key={item.href} href={item.href} exact={item.exact}>
              {item.icon}
              {t(item.label)}
            </NavLink>
          ))}
        </nav>
        <div className="hidden space-y-3 border-t border-stone-200 p-4 lg:block">
          <SupplierStatusBadge status={me.supplier.status} t={t} />
          <p className="truncate text-sm text-stone-600">{me.user.name ?? me.user.phone}</p>
          <LanguageSwitcher />
          <form action={logout}>
            <button className={`${buttonClass("ghost", "sm")} w-full justify-start`}>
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
        {/* Room at the bottom for the assistant's button. */}
        <main className="mx-auto max-w-6xl px-4 pt-8 pb-24 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
