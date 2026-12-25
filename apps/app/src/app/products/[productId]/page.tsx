import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/add-to-cart";
import { CityNotice } from "@/components/city-notice";
import { ProductImage } from "@/components/product-card";
import { SupplierBadge } from "@/components/supplier";
import { ChevronRight, ClipboardList, Store, Truck } from "lucide-react";
import { api } from "@/lib/api";
import { getCityLabel } from "@/lib/city";
import { getI18n } from "@/lib/i18n";

async function loadProduct(productId: string) {
  const { data } = await (await api()).GET("/products/{productId}", { params: { path: { productId } } });
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ productId: string }> }): Promise<Metadata> {
  const [product, { text }] = await Promise.all([loadProduct((await params).productId), getI18n()]);
  return { title: product ? text(product.name) : undefined };
}

export default async function ProductPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  const product = await loadProduct(productId);
  if (!product) notFound();

  const client = await api();
  const [i18n, supplier, categories, { city, label: cityLabel }] = await Promise.all([
    getI18n(),
    client.GET("/suppliers/{supplierId}", { params: { path: { supplierId: product.supplierId } } }),
    client.GET("/categories"),
    getCityLabel(),
  ]);
  const servesCity = supplier.data?.cities.includes(city) ?? false;
  const { t, text } = i18n;
  const category = categories.data?.find((c) => c.id === product.categoryId);

  return (
    <div className="space-y-5 sm:space-y-7">
      <nav className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
        <Link className="hover:underline" href="/">{t("nav.home")}</Link>
        <ChevronRight size={14} />
        <Link className="hover:underline" href="/catalog">{t("nav.catalog")}</Link>
        {category && <>
          <ChevronRight size={14} />
          <Link href={"/catalog?category=" + encodeURIComponent(category.id)} className="hover:underline">{text(category.name)}</Link>
        </>}
      </nav>
      <div className="grid items-start gap-6 md:grid-cols-2 lg:gap-12">
        <figure>
          <ProductImage product={product} icon={category?.icon} alt={text(product.imageCaption)}
            placeholder={t("catalog.illustration")}
            className="aspect-[3/2] rounded-2xl border border-stone-200 md:aspect-square" />
          {product.image && product.imageCaption && <figcaption className="mt-2 text-center text-sm text-stone-600">{text(product.imageCaption)}</figcaption>}
        </figure>
        <div className="min-w-0 space-y-5 wrap-anywhere">
          <div>
            <h1 className="text-2xl leading-tight font-bold tracking-tight text-balance lg:text-4xl">{text(product.name)}</h1>
            <p className="mt-2 text-stone-600">{text(product.attributes)}</p>
          </div>
          <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 sm:p-6">
            <AddToCart key={product.id} product={product} servesCity={servesCity} />
            {servesCity ? <>
              <Link href={"/rfqs/new?product=" + product.id} className="shop-button secondary w-full">
                <ClipboardList size={18} />{t("home.requestQuote")}
              </Link>
              <p className="flex items-center gap-2 text-sm text-stone-600"><Truck size={18} />{t("home.delivery")} {cityLabel}</p>
            </> : <CityNotice>{t("city.notServed", { city: cityLabel })}</CityNotice>}
          </div>
          {supplier.data && (
            <Link href={"/suppliers/" + supplier.data.id} className="shop-tile flex items-center gap-3 p-4 sm:p-5">
              <Store className="hidden size-11 shrink-0 rounded-xl bg-amber-100 p-2.5 text-amber-900 sm:block" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-stone-600">{t("product.soldBy")}</p>
                <h2 className="my-1 font-bold">{supplier.data.name}</h2>
                <SupplierBadge supplier={supplier.data} i18n={i18n} />
              </div>
              <ChevronRight size={19} className="shrink-0" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
