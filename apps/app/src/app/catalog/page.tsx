import { Check, ChevronRight, LayoutGrid, SearchX, SlidersHorizontal, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CatalogSort } from "@/components/catalog-sort";
import { CategoryIcon } from "@/components/category-icon";
import { ProductCard } from "@/components/product-card";
import { api, getSupplierNames, unwrap } from "@/lib/api";
import { getCityLabel } from "@/lib/city";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("catalog.title") };
}

type Filters = Partial<Record<"category" | "q" | "stock" | "bulk" | "sort", string>>;

export default async function CatalogPage({ searchParams }: { searchParams: Promise<Filters> }) {
  const [raw, client, { city, label }] = await Promise.all([searchParams, api(), getCityLabel()]);
  const category = typeof raw.category === "string" ? raw.category || undefined : undefined;
  const search = typeof raw.q === "string" ? raw.q.trim() || undefined : undefined;
  const stock = raw.stock === "1";
  const bulk = raw.bulk === "1";
  const [i18n, categories, items, supplierNames] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/categories")),
    unwrap(client.GET("/products", { params: { query: { categoryId: category, search, city } } })),
    getSupplierNames(),
  ]);
  const { t, text } = i18n;
  const icons = new Map(categories.map((c) => [c.id, c.icon]));
  const products = items.filter((p) => (!stock || p.stock > 0) && (!bulk || p.wholesaleTiers.some(
    (tier) => tier.pricePerUnit < p.price && tier.minQty <= p.stock,
  )));
  if (raw.sort === "low") products.sort((a, b) => a.price - b.price);
  if (raw.sort === "high") products.sort((a, b) => b.price - a.price);

  function href(changes: Filters) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...raw, ...changes })) {
      if (typeof value === "string" && value) params.set(key, value);
    }
    return params.size ? "/catalog?" + params : "/catalog";
  }

  const selected = categories.find((c) => c.id === category);
  const filtered = !!(category || search || bulk || stock);
  return (
    <div className="space-y-2 sm:space-y-6">
      <div className="hidden items-center gap-2 text-sm text-stone-600 sm:flex">
        <Link className="hover:underline" href="/">{t("nav.home")}</Link>
        <ChevronRight size={14} /><Link href="/catalog">{t("nav.catalog")}</Link>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight wrap-anywhere sm:text-4xl">
            {search ? "“" + search + "”" : selected ? text(selected.name) : t("catalog.title")}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-stone-600">
            <span>{t("catalog.results", { count: products.length })}</span>
            <span className="flex items-center gap-1.5"><Truck size={16} />{t("home.delivery")} {label}</span>
          </div>
        </div>
        <CatalogSort categories={categories.map((c) => ({ id: c.id, name: text(c.name) }))} />
      </div>
      <div className="grid grid-cols-1 items-start gap-2 lg:grid-cols-[236px_minmax(0,1fr)] lg:gap-7">
        <aside className="min-w-0 lg:rounded-2xl lg:border lg:border-stone-200 lg:bg-white lg:p-4">
          <h2 className="mb-2 hidden px-2 text-lg font-bold lg:block">{t("home.categories")}</h2>
          <nav aria-label={t("home.categories")} className="hidden flex-col gap-1 py-1 lg:flex">
            {[{ id: undefined, icon: "", label: t("catalog.all") }, ...categories.map((c) => ({ id: c.id, icon: c.icon, label: text(c.name) }))].map(
              (item) => (
                <Link key={item.id ?? "all"} href={href({ category: item.id })} scroll={false}
                  aria-current={item.id === category ? "page" : undefined}
                  className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap hover:bg-stone-100 aria-current:bg-amber-100 aria-current:text-amber-950 lg:wrap-anywhere lg:whitespace-normal">
                  {item.icon ? <CategoryIcon name={item.icon} className="size-[18px] shrink-0" /> : <LayoutGrid size={18} />}
                  {item.label}
                </Link>
              ),
            )}
          </nav>
          <div className="flex flex-wrap gap-x-4 border-stone-200 lg:mt-4 lg:border-t lg:flex-col lg:px-2 lg:pt-5">
            <h2 className="mb-2 hidden items-center gap-2 font-bold lg:flex"><SlidersHorizontal size={16} />{t("catalog.filters")}</h2>
            {([["stock", stock, t("catalog.stock")], ["bulk", bulk, t("product.wholesale")]] as const).map(([key, active, label]) => (
              <Link key={key} href={href({ [key]: active ? undefined : "1" })} scroll={false}
                className="flex min-h-11 items-center gap-2 text-sm font-medium hover:text-brand-700">
                <span aria-hidden className={"grid size-5 place-items-center rounded-md border " + (active ? "border-amber-400 bg-amber-400" : "border-stone-300 bg-white")}>
                  {active && <Check size={15} />}
                </span>
                {label}
                {active && <span className="sr-only"> ({t("catalog.clear")})</span>}
              </Link>
            ))}
            {filtered && <Link href="/catalog" className="flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline">{t("catalog.clear")}</Link>}
          </div>
        </aside>
        {products.length ? (
          <div className="grid min-w-0 grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} supplierName={supplierNames.get(product.supplierId)}
                categoryIcon={icons.get(product.categoryId)} i18n={i18n} />
            ))}
          </div>
        ) : (
          <section className="grid justify-items-center gap-4 rounded-2xl border border-stone-200 bg-white px-4 py-14 text-center">
            <SearchX className="text-stone-500" size={32} />
            <h2 className="font-semibold">{filtered ? t("catalog.empty") : t("city.noSuppliers", { city: label })}</h2>
            {filtered && <Link className="shop-button primary" href="/catalog">{t("catalog.clear")}</Link>}
            <Link className="text-sm font-semibold underline" href="/rfqs/new">{t("home.requestQuote")}</Link>
          </section>
        )}
      </div>
    </div>
  );
}
