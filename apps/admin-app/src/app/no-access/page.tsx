import { buttonClass, Card } from "@stroybazaar/ui";
import { logout } from "@/lib/actions";
import { getViewer } from "@/lib/api";
import { SUPPLIER_APP_URL } from "@/lib/config";
import { getI18n } from "@/lib/i18n";

export default async function NoAccessPage() {
  const [{ t }, viewer] = await Promise.all([getI18n(), getViewer()]);
  const isSupplier = Boolean(viewer?.supplierIds.length);
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <Card className="max-w-md space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold">{t("noAccess.title")}</h1>
        <p className="text-stone-600">{t(isSupplier ? "noAccess.supplierBody" : "noAccess.body")}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {isSupplier && (
            <a href={SUPPLIER_APP_URL} className={buttonClass()}>
              {t("noAccess.openSupplierApp")}
            </a>
          )}
          <form action={logout}>
            <button className={buttonClass("secondary")}>{t("nav.logout")}</button>
          </form>
        </div>
      </Card>
    </div>
  );
}
