import { ArrowRight, Check, SearchX, Truck } from "lucide-react";
import Link from "next/link";
import { CatalogSort } from "@/components/catalog-sort";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NodeCards } from "@/components/node-cards";
import { ProductCard } from "@/components/product-card";
import { api, getSupplierNames, unwrap } from "@/lib/api";
import { iconMap, iconOf } from "@/lib/catalog";
import { getCityLabel } from "@/lib/city";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("catalog.title") };
}

type Filters = Partial<Record<"category" | "q" | "stock" | "bulk" | "sort", string>>;

export default async function CatalogPage({ searchParams }: { searchParams: Promise<Filters> }) {
  const [raw, client, { city, label }] = await Promise.all([searchParams, api(), getCityLabel()]);
  if (typeof raw.category === "string" && raw.category) redirect("/catalog/" + encodeURIComponent(raw.category));
  const search = typeof raw.q === "string" ? raw.q.trim() || undefined : undefined;
  const stock = raw.stock === "1";
  const bulk = raw.bulk === "1";
  const [i18n, categories, items, supplierNames] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/catalog/nodes", { params: { query: { city } } })),
    unwrap(client.GET("/products", { params: { query: { search, city } } })),
    getSupplierNames(),
  ]);
  const { t } = i18n;
  const icons = iconMap(categories);
  const products = items.filter((p) => (!stock || p.stock > 0) && (!bulk || p.wholesaleTiers.some(
    (tier) => tier.pricePerUnit < p.price && tier.minQty <= p.stock,
  )));
  if (raw.sort === "low") products.sort((a, b) => (a.dealPrice ?? a.price) - (b.dealPrice ?? b.price));
  if (raw.sort === "high") products.sort((a, b) => (b.dealPrice ?? b.price) - (a.dealPrice ?? a.price));

  function href(changes: Filters) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ q: search, sort: raw.sort, stock: raw.stock, bulk: raw.bulk, ...changes })) {
      if (typeof value === "string" && value) params.set(key, value);
    }
    return params.size ? "/catalog?" + params : "/catalog";
  }

  const filtered = !!(search || bulk || stock);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-3xl font-bold tracking-tight">{search ? "“" + search + "”" : t("catalog.title")}</h1>
        <p className="flex items-center gap-2 text-sm text-stone-600"><Truck size={18}/>{t("home.delivery")} {label}</p>
      </div>
      {!search && <NodeCards nodes={categories} i18n={i18n} large />}
      {search && <Link className="inline-flex items-center gap-2 font-semibold text-brand-700" href="/catalog">{t("home.categories")}<ArrowRight size={16}/></Link>}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 border-y border-stone-200 py-3 text-sm">
          <p className="font-semibold">{t("catalog.results", { count: products.length })}</p>
          <div className="flex flex-wrap gap-x-4 items-center">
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
          <CatalogSort />
        </div>
        {products.length ? (
          <div className="grid min-w-0 grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} supplierName={supplierNames.get(product.supplierId)}
                icon={iconOf(product, icons)} i18n={i18n} />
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
