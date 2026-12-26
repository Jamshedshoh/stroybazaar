import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/add-to-cart";
import { CityNotice } from "@/components/city-notice";
import { DealBadge, ProductImage } from "@/components/product-card";
import { SpecList } from "@/components/spec-list";
import { SupplierBadge } from "@/components/supplier";
import { ButtonLink, Card } from "@stroybazaar/ui";
import { api } from "@/lib/api";
import { catalogHref } from "@/lib/catalog";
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
  const [i18n, supplier, subgroup, { city, label: cityLabel }] = await Promise.all([
    getI18n(),
    client.GET("/suppliers/{supplierId}", { params: { path: { supplierId: product.supplierId } } }),
    // The subgroup's card, for its icon (its own or the nearest above it).
    product.subgroupId ? client.GET("/catalog/nodes/{nodeId}", { params: { path: { nodeId: product.subgroupId } } }) : null,
    getCityLabel(),
  ]);
  const servesCity = supplier.data?.cities.includes(city) ?? false;
  const { t, text, money, number, day } = i18n;
  const unit = text(product.unit);

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="space-y-2">
        <ProductImage
          product={product}
          icon={subgroup?.data?.node.icon}
          alt={product.imageCaption ? text(product.imageCaption) : ""}
          className="aspect-square rounded-2xl"
        />
        {product.imageCaption && <p className="text-center text-sm text-stone-500">{text(product.imageCaption)}</p>}
      </div>

      <div className="space-y-6">
        <div className="space-y-2">
          {product.subgroupPath.length > 0 && (
            <nav aria-label={t("catalog.breadcrumb")} className="flex flex-wrap items-center gap-1 text-sm text-stone-500">
              {product.subgroupPath.map((node, index) => (
                <span key={node.id} className="flex items-center gap-1">
                  {index > 0 && <span aria-hidden>›</span>}
                  <Link href={catalogHref(node.id)} className="text-brand-700 hover:underline">
                    {text(node.name)}
                  </Link>
                </span>
              ))}
            </nav>
          )}
          <h1 className="text-2xl font-semibold tracking-tight">{text(product.name)}</h1>
        </div>

        <div>
          {product.deal && product.dealPrice !== null ? (
            <div className="space-y-1">
              <p className="flex flex-wrap items-baseline gap-2">
                <span className="text-3xl font-semibold text-red-700">{money(product.dealPrice)}</span>
                <span className="text-lg text-stone-500 line-through">{money(product.price)}</span>
                <span className="text-stone-500">{t("product.perUnit", { unit })}</span>
                <DealBadge product={product} i18n={i18n} />
              </p>
              <p className="text-sm text-stone-600">
                {t("deal.until", { date: day(product.deal.endsOn) })} ·{" "}
                <Link href={`/deals/${product.deal.campaignId}`} className="text-brand-700 hover:underline">
                  {t("deal.seeAll", { title: text(product.deal.title) })}
                </Link>
              </p>
              {product.wholesaleTiers.length > 0 && <p className="text-xs text-stone-500">{t("deal.withTiers")}</p>}
            </div>
          ) : (
            <p>
              <span className="text-3xl font-semibold">{money(product.price)}</span>{" "}
              <span className="text-stone-500">{t("product.perUnit", { unit })}</span>
            </p>
          )}
          <p className={`mt-1 text-sm ${product.stock > 0 ? "text-emerald-700" : "text-red-700"}`}>
            {product.stock > 0
              ? t("product.inStock", { count: `${number(product.stock)} ${unit}` })
              : t("product.outOfStock")}
          </p>
        </div>

        {product.wholesaleTiers.length > 0 && (
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-semibold">{t("product.wholesale")}</h2>
            <ul className="divide-y divide-stone-100 text-sm">
              {product.wholesaleTiers.map((tier) => (
                <li key={tier.minQty} className="flex justify-between py-1.5">
                  <span>{t("product.fromQty", { qty: number(tier.minQty), unit })}</span>
                  <span className="font-medium">{money(tier.pricePerUnit)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {servesCity ? (
          <>
            {product.stock > 0 && <AddToCart product={product} />}
            <ButtonLink href={`/rfqs/new?product=${product.id}`} variant="secondary">
              {t("home.requestQuote")}
            </ButtonLink>
          </>
        ) : (
          <CityNotice>{t("city.notServed", { city: cityLabel })}</CityNotice>
        )}

        <section className="space-y-1">
          <h2 className="text-lg font-semibold">{t("product.description")}</h2>
          <p className="whitespace-pre-line text-stone-600">{text(product.attributes)}</p>
        </section>

        <SpecList specs={product.specs} i18n={i18n} />

        {supplier.data && (
          <Card className="p-4">
            <p className="mb-1 text-xs tracking-wide text-stone-500 uppercase">{t("product.soldBy")}</p>
            <Link href={`/suppliers/${supplier.data.id}`} className="font-medium hover:text-brand-700">
              {supplier.data.name}
            </Link>
            <div className="mt-1">
              <SupplierBadge supplier={supplier.data} i18n={i18n} />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
