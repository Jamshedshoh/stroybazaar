import { byLetter, readCatalogQuery, readLetter } from "@stroybazaar/shared";
import { Search } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LetterRow } from "@/components/letter-row";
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

/** The categories, or a search or a letter across the whole catalog. Old `?category=` links go to that node. */
export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ category?: string; q?: string; letter?: string }> }) {
  const { category, ...params } = await searchParams;
  if (category) redirect(`/catalog/${encodeURIComponent(category)}`);
  const { q: search, letter: wanted } = readCatalogQuery({ q: params.q, letter: params.letter });
  const [client, city] = await Promise.all([api(), getCity()]);
  const [i18n, categories, found, supplierNames] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/catalog/nodes", { params: { query: { city } } })),
    // Loaded without a search too: the letter row greys out the letters no product starts with.
    unwrap(client.GET("/products", { params: { query: { search, city } } })),
    search || wanted ? getSupplierNames() : Promise.resolve(new Map<string, string>()),
  ]);
  const { t, text, locale } = i18n;
  const letter = readLetter(wanted, locale);
  const products = search || letter ? byLetter(found, (product) => text(product.name), letter, locale) : null;
  const icons = iconMap(categories);

  return (
    <div className="space-y-8">
      <PageHeader title={t("catalog.title")} subtitle={products ? t("catalog.results", { count: products.length }) : t("catalog.categoriesHint")} />
      <form className="flex gap-2" action="/catalog">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input name="q" defaultValue={search} placeholder={t("catalog.search")} className={`${inputClass} pl-9`} />
        </div>
        {letter && <input type="hidden" name="letter" value={letter} />}
        <button className={buttonClass("secondary")}>{t("catalog.searchButton")}</button>
      </form>
      <LetterRow names={found.map((product) => text(product.name))} query={{ q: search, letter }} i18n={i18n} />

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
      ) : categories.length === 0 ? (
        <EmptyState>{t("catalog.empty")}</EmptyState>
      ) : (
        <NodeCards nodes={categories} i18n={i18n} large />
      )}
    </div>
  );
}
