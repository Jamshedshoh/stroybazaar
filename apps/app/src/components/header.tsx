import { LOCALES } from "@stroybazaar/shared";
import { LayoutGrid, LogOut, ShoppingCart, UserRound } from "lucide-react";
import Link from "next/link";
import { logout, setLocale } from "@/lib/actions";
import { getViewer } from "@/lib/api";
import { getCity } from "@/lib/city";
import { getI18n } from "@/lib/i18n";
import { CartCount } from "./cart";
import { CitySelect } from "./city-select";
import { MaterialSearch } from "./material-search";

export const LOCALE_LABELS = { tj: "Тоҷ", ru: "Рус", en: "Eng" } as const;

export async function Header() {
  const [{ t, locale }, viewer, city] = await Promise.all([getI18n(), getViewer(), getCity()]);
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="bg-stone-100">
        <div className="shop-width flex flex-wrap items-center justify-between gap-x-5 text-[13px] text-stone-600">
          <CitySelect city={city} />
          <nav className="order-last flex w-full flex-wrap justify-between gap-x-4 font-medium sm:order-none sm:mr-auto sm:w-auto sm:gap-6 sm:border-l sm:border-stone-300 sm:pl-5">
            <Link className="py-2 hover:text-brand-700 sm:py-0" href="/suppliers">{t("nav.suppliers")}</Link>
            <Link className="py-2 hover:text-brand-700 sm:py-0" href="/rfqs">{t("nav.rfqs")}</Link>
            {viewer && <Link className="py-2 hover:text-brand-700 sm:py-0" href="/orders">{t("nav.orders")}</Link>}
          </nav>
          <form action={setLocale} className="flex" aria-label={t("language.label")}>
            {LOCALES.map((code) => (
              <button key={code} name="locale" value={code} aria-pressed={code === locale}
                className="min-h-10 min-w-10 text-xs font-medium hover:text-brand-700 aria-pressed:font-bold aria-pressed:text-stone-950 aria-pressed:underline aria-pressed:decoration-brand-500 aria-pressed:decoration-2 aria-pressed:underline-offset-4">
                {LOCALE_LABELS[code]}
              </button>
            ))}
          </form>
        </div>
      </div>
      <div className="shop-width flex flex-wrap items-center gap-2 py-3 sm:gap-4 sm:py-4 lg:gap-6">
        <Link href="/" className="mr-auto flex items-center gap-1 text-xl font-extrabold tracking-[-0.055em] sm:gap-2 sm:text-2xl">
          <svg className="size-8 sm:size-10" viewBox="0 0 40 40" aria-hidden>
            <path fill="#ffae14" d="M2 10 20 0l18 10-8 4.5L20 9 10 14.5l20 11V20l8-4.5V30l-8 4.5L2 19Z" />
            <path fill="currentColor" d="m2 23 25 13-7 4L2 30zm12-8.5 6-3.3 7.5 4v7Z" />
          </svg>
          StroyBazaar
        </Link>
        <div className="order-last flex w-full min-w-0 gap-2 md:order-none md:w-auto md:flex-1 lg:gap-4">
          <Link href="/catalog" className="shop-button primary max-sm:!px-3">
            <LayoutGrid size={18} aria-hidden />{t("nav.catalog")}
          </Link>
          <MaterialSearch />
        </div>
        <Link href="/cart" className="shop-action" aria-label={t("nav.cart")}>
          <span className="relative"><ShoppingCart size={22} /><CartCount /></span>
          <span className="hidden lg:inline">{t("nav.cart")}</span>
        </Link>
        <Link href={viewer ? "/account" : "/login"} className="shop-action" aria-label={viewer ? t("nav.account") : t("nav.login")}>
          <UserRound size={22} />
          <span className="hidden max-w-32 truncate sm:inline">{viewer ? viewer.name ?? viewer.phone : t("nav.login")}</span>
        </Link>
        {viewer && <form action={logout}>
          <button className="shop-action" aria-label={t("nav.logout")} title={t("nav.logout")}><LogOut size={19} /></button>
        </form>}
      </div>
    </header>
  );
}
