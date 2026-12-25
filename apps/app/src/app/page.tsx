import { ArrowRight, ClipboardList, ShieldCheck, Truck } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { MaterialArt, ProductCard } from "@/components/product-card";
import { api, getSupplierNames, unwrap } from "@/lib/api";
import { getCityLabel } from "@/lib/city";
import { getI18n } from "@/lib/i18n";

export default async function HomePage() {
  const [client, { city, label }] = await Promise.all([api(), getCityLabel()]);
  const [i18n, categories, products, supplierNames] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/categories")),
    unwrap(client.GET("/products", { params: { query: { city } } })),
    getSupplierNames(),
  ]);
  const { t, text } = i18n;
  const icons = new Map(categories.map((c) => [c.id, c.icon]));

  return (
    <div className="space-y-8 sm:space-y-10">
      <section className="store-hero">
        <Image src="/store/site.webp" alt="" width={1536} height={1024} preload unoptimized />
        <div className="relative max-w-[41rem] p-5 sm:p-8 lg:px-12 lg:py-10">
          <p className="flex items-center gap-2 text-sm font-medium text-stone-100">
            <Truck className="text-amber-400" size={19} />{t("home.delivery")} {label}
          </p>
          <h1 className="mt-4 text-[clamp(1.45rem,6.5vw,2.5rem)] leading-[1.09] font-bold tracking-[-.045em] sm:text-[clamp(1.85rem,4vw,3.25rem)]">
            {t("home.title")} <span className="block text-amber-400">{t("home.highlight")}</span>
          </h1>
          <p className="mt-4 max-w-[29rem] text-sm leading-relaxed text-stone-100 sm:w-4/5 sm:text-base">{t("home.subtitle")}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link className="shop-button primary" href="/catalog">{t("home.browse")}<ArrowRight size={18} /></Link>
            <Link className="shop-button ghost" href="/rfqs/new">{t("home.requestQuote")}</Link>
          </div>
        </div>
      </section>
      <section>
        <div className="section-heading">
          <h2>{t("home.categories")}</h2>
          <Link href="/catalog">{t("catalog.all")}<ArrowRight size={16} /></Link>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3 lg:grid-cols-9">
          {categories.map((c) => (
            <Link key={c.id} href={"/catalog?category=" + encodeURIComponent(c.id)}
              className="shop-tile group flex flex-col items-center gap-2 px-1 py-3 text-center text-xs leading-tight font-semibold tracking-tight hyphens-auto wrap-anywhere sm:py-4 xl:text-[13px]">
              <MaterialArt category={c.id} icon={c.icon} className="w-14 sm:w-[64%] sm:max-w-20" />
              {text(c.name)}
            </Link>
          ))}
        </div>
      </section>
      <section>
        <div className="section-heading">
          <h2>{t("home.latest")}</h2>
          <Link href="/catalog">{t("home.viewAll")}<ArrowRight size={16} /></Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4">
          {products.slice(0, 8).map((product) => (
            <ProductCard key={product.id} product={product} supplierName={supplierNames.get(product.supplierId)}
              categoryIcon={icons.get(product.categoryId)} i18n={i18n} />
          ))}
          {!products.length && <p className="col-span-full rounded-xl bg-stone-100 p-5">{t("city.noSuppliers", { city: label })}</p>}
          <div className={"flex flex-col items-start justify-center rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-7 " +
            (products.length === 1 ? "col-span-full md:col-span-3" : products.length === 2 ? "col-span-full md:col-span-2" : "col-span-full")}>
            <h2 className="text-xl font-bold tracking-tight">{t("home.how.title")}</h2>
            <ol className={"my-6 grid gap-5 text-sm " + (products.length === 2 ? "" : "lg:grid-cols-3")}>
              {([[ClipboardList, "home.how.step1"], [ShieldCheck, "home.how.step2"], [Truck, "home.how.step3"]] as const).map(([Icon, step]) => (
                <li key={step} className="flex items-start gap-3">
                  <Icon className="shrink-0 text-brand-700" size={22} />
                  {t(step)}
                </li>
              ))}
            </ol>
            <Link href="/rfqs/new" className="shop-button dark">{t("home.requestQuote")}<ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>
    </div>
  );
}
