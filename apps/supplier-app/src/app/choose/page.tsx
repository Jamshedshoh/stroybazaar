import { buttonClass, Card } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SupplierStatusBadge } from "@/components/ui";
import { chooseSupplier, logout } from "@/lib/actions";
import { getViewer } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("choose.title") };
}

/** Staff of several suppliers pick the one to work as, after login or from the switcher. */
export default async function ChoosePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const viewer = await getViewer();
  if (viewer.status === "anonymous") redirect("/login");
  if (viewer.status === "no-access") redirect("/no-access");
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  const currentId = viewer.status === "ok" ? viewer.supplier.id : undefined;
  const { t } = await getI18n();

  return (
    <div className="grid min-h-screen place-items-center px-4 py-8">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 font-semibold">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-500 font-bold text-stone-950">S</span>
            {t("app.title")}
          </span>
          <LanguageSwitcher />
        </div>
        <Card className="space-y-6 p-6 sm:p-8">
          <div>
            <h1 className="text-xl font-semibold">{t("choose.title")}</h1>
            <p className="mt-1 text-sm text-stone-600">{t("choose.subtitle")}</p>
          </div>
          <ul className="space-y-2">
            {viewer.suppliers.map((supplier) => (
              <li key={supplier.id}>
                <form action={chooseSupplier}>
                  <input type="hidden" name="supplierId" value={supplier.id} />
                  <input type="hidden" name="next" value={safeNext} />
                  <button
                    aria-label={`${t("choose.workAs")}: ${supplier.name}`}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-stone-200 px-4 py-3 text-left hover:border-brand-500 hover:bg-brand-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{supplier.name}</span>
                      {supplier.id === currentId && <span className="text-xs text-stone-500">{t("choose.current")}</span>}
                    </span>
                    <SupplierStatusBadge status={supplier.status} t={t} />
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <form action={logout}>
            <button className={`${buttonClass("ghost", "sm")} w-full`}>{t("nav.logout")}</button>
          </form>
        </Card>
      </div>
    </div>
  );
}
