import { Search } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NodeCards } from "@/components/node-cards";
import { ProductCard } from "@/components/product-card";
import { buttonClass, EmptyState, inputClass, PageHeader } from "@stroybazaar/ui";
import { api, getSupplierNames, unwrap } from "@/lib/api";
import { iconMap, iconOf } from "@/lib/catalog";
import { getCity } from "@/lib/city";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("catalog.title") };
}

/** The departments, or a search across the whole catalog. Old `?category=` links go to that node. */
export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ category?: string; q?: string }> }) {
  const { category, q } = await searchParams;
  if (category) redirect(`/catalog/${encodeURIComponent(category)}`);
  const search = q?.trim() || undefined;
  const [client, city] = await Promise.all([api(), getCity()]);
  const [i18n, departments, products, supplierNames] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/catalog/nodes", { params: { query: { city } } })),
    search ? unwrap(client.GET("/products", { params: { query: { search, city } } })) : Promise.resolve(null),
    search ? getSupplierNames() : Promise.resolve(new Map<string, string>()),
  ]);
  const { t } = i18n;
  const icons = iconMap(departments);

  return (
    <div className="space-y-8">
      <PageHeader title={t("catalog.title")} subtitle={products ? t("catalog.results", { count: products.length }) : t("catalog.departmentsHint")} />
      <form className="flex gap-2" action="/catalog">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input name="q" defaultValue={search} placeholder={t("catalog.search")} className={`${inputClass} pl-9`} />
        </div>
        <button className={buttonClass("secondary")}>{t("catalog.searchButton")}</button>
      </form>

      {products ? (
        products.length === 0 ? (
          <EmptyState>{t("catalog.empty")}</EmptyState>
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} supplierName={supplierNames.get(product.supplierId)} icon={iconOf(product, icons)} i18n={i18n} />
            ))}
          </div>
        )
      ) : departments.length === 0 ? (
        <EmptyState>{t("catalog.empty")}</EmptyState>
      ) : (
        <NodeCards nodes={departments} i18n={i18n} large />
      )}
    </div>
  );
}
