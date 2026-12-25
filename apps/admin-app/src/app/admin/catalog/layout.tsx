import { CatalogTabs } from "@/components/catalog-tabs";
import { getI18n } from "@/lib/i18n";

export default async function CatalogLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getI18n();
  const tabs = [
    { href: "/admin/catalog", label: t("catalog.tab.tree") },
    { href: "/admin/catalog/labels", label: t("catalog.tab.labels") },
    { href: "/admin/catalog/suggestions", label: t("catalog.tab.suggestions") },
    { href: "/admin/catalog/incomplete", label: t("catalog.tab.incomplete") },
    { href: "/admin/catalog/review", label: t("catalog.review") },
    { href: "/admin/catalog/units", label: t("catalog.units") },
  ];
  return (
    <div>
      <CatalogTabs tabs={tabs} />
      {children}
    </div>
  );
}
