import { LOCALES } from "@stroybazaar/shared";
import { LogOut, ShoppingCart, User } from "lucide-react";
import Link from "next/link";
import { logout, setLocale } from "@/lib/actions";
import { getViewer } from "@/lib/api";
import { getCity } from "@/lib/city";
import { getI18n } from "@/lib/i18n";
import { CartCount } from "./cart";
import { CitySelect } from "./city-select";
import { buttonClass, cx } from "@stroybazaar/ui";

export const LOCALE_LABELS = { tj: "Тоҷ", ru: "Рус", en: "Eng" } as const;

export async function Header() {
  const [{ t, locale }, viewer, city] = await Promise.all([getI18n(), getViewer(), getCity()]);
  const nav = [
    { href: "/catalog", label: t("nav.catalog") },
    { href: "/suppliers", label: t("nav.suppliers") },
    { href: "/rfqs", label: t("nav.rfqs") },
    ...(viewer ? [{ href: "/orders", label: t("nav.orders") }] : []),
  ];

  return (
    <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-2 pb-1 sm:gap-y-2 sm:py-3 xl:gap-x-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-500 font-bold text-stone-950">S</span>
          <span className="leading-tight">
            <span className="block font-semibold">StroyBazaar</span>
            <span className="hidden text-xs text-stone-500 sm:block">{t("brand.tagline")}</span>
          </span>
        </Link>

        <nav className="order-last flex w-full items-center justify-between overflow-x-auto max-sm:-mx-1 max-sm:w-[calc(100%+0.5rem)] sm:justify-start sm:gap-1 xl:order-none xl:w-auto">
          {nav.map((item) => (
            <Link key={item.href} href={item.href} className={cx(buttonClass("ghost", "sm"), "min-h-11 text-center max-sm:px-0.5 max-sm:text-xs")}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="order-1 flex w-full min-w-0 items-center gap-2 sm:order-none sm:ml-auto sm:w-auto">
          <CitySelect city={city} />
          <form action={setLocale} className="flex shrink-0 rounded-lg border border-stone-200 p-0.5" aria-label={t("language.label")}>
            {LOCALES.map((code) => (
              <button
                key={code}
                name="locale"
                value={code}
                aria-pressed={code === locale}
                className={cx(
                  "rounded-md px-2 py-1 text-xs max-sm:min-h-9 max-sm:min-w-10 font-medium",
                  code === locale ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100",
                )}
              >
                {LOCALE_LABELS[code]}
              </button>
            ))}
          </form>
        </div>

        <div className="ml-auto flex items-center sm:ml-0 max-sm:[&_a]:min-h-11 max-sm:[&_button]:min-h-11">
          <Link href="/cart" className={cx(buttonClass("ghost", "sm"), "relative")} aria-label={t("nav.cart")}>
            <ShoppingCart className="h-5 w-5" />
            <CartCount />
          </Link>

          {viewer ? (
            <>
              <Link href="/account" className={buttonClass("ghost", "sm")} aria-label={t("nav.account")}>
                <User className="h-5 w-5" />
                <span className="hidden max-w-36 truncate lg:inline">{viewer.name ?? viewer.phone}</span>
              </Link>
              <form action={logout}>
                <button className={buttonClass("ghost", "sm")} aria-label={t("nav.logout")} title={t("nav.logout")}>
                  <LogOut className="h-5 w-5 sm:hidden" />
                  <span className="hidden sm:inline">{t("nav.logout")}</span>
                </button>
              </form>
            </>
          ) : (
            <Link href="/login" className={buttonClass("primary", "sm")}>
              {t("nav.login")}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
