import { BrandMark } from "@stroybazaar/ui";
import type { Api } from "@stroybazaar/api-client";
import { buttonClass } from "@stroybazaar/ui";
import { BarChart3, Coins, FolderTree, Images, LogOut, Megaphone, MessageSquareWarning, Percent, Receipt, Settings, Store, Users } from "lucide-react";
import { logout } from "@/lib/actions";
import type { AdminDictionary } from "@/lib/dictionaries";
import { getI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "./language-switcher";
import { NavLink } from "./nav-link";

type NavItem = { href: string; label: keyof AdminDictionary; icon: React.ReactNode; exact?: boolean };

const ICON = "size-[18px] shrink-0";

const NAV: NavItem[] = [
  { href: "/admin", label: "nav.dashboard", icon: <BarChart3 className={ICON} />, exact: true },
  { href: "/admin/suppliers", label: "nav.suppliers", icon: <Store className={ICON} /> },
  { href: "/admin/catalog", label: "nav.catalog", icon: <FolderTree className={ICON} /> },
  { href: "/admin/library", label: "nav.library", icon: <Images className={ICON} /> },
  { href: "/admin/moderation", label: "nav.moderation", icon: <MessageSquareWarning className={ICON} /> },
  { href: "/admin/users", label: "nav.users", icon: <Users className={ICON} /> },
  { href: "/admin/campaigns", label: "nav.campaigns", icon: <Percent className={ICON} /> },
  { href: "/admin/spots", label: "nav.spots", icon: <Megaphone className={ICON} /> },
  { href: "/admin/orders", label: "nav.orders", icon: <Receipt className={ICON} /> },
  { href: "/admin/commissions", label: "nav.commissions", icon: <Coins className={ICON} /> },
  { href: "/admin/settings", label: "nav.settings", icon: <Settings className={ICON} /> },
];


export async function Shell({ viewer, children }: { viewer: Api["User"]; children: React.ReactNode }) {
  const { t } = await getI18n();

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="bg-[#1d2023] text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:overflow-y-auto lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center gap-3 px-5 py-5">
          <BrandMark />
          <span className="leading-tight">
            <span className="block text-base font-bold tracking-tight">StroyBazaar</span>
            <span className="block text-xs text-stone-300">{t(`role.${viewer.role}`)}</span>
          </span>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-y-auto">
          {NAV.map((item) => (
            <NavLink key={item.href} href={item.href} exact={item.exact}>
              {item.icon}
              {t(item.label)}
            </NavLink>
          ))}
        </nav>
        <div className="hidden space-y-3 border-t border-white/15 p-5 lg:block">
          <p className="truncate text-sm text-stone-200">{viewer.name ?? viewer.phone}</p>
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
