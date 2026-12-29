import type { Metadata } from "next";
import { RfqBuilder } from "@/components/rfq-builder";
import type { City } from "@stroybazaar/shared";
import { PageHeader } from "@stroybazaar/ui";
import { api, requireViewer } from "@/lib/api";
import { getCityLabel } from "@/lib/city";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("rfq.form.title") };
}

export default async function NewRfqPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  const { product } = await searchParams;
  await requireViewer("/rfqs/new");
  const [{ city, label: cityLabel }, { t }] = await Promise.all([getCityLabel(), getI18n()]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("rfq.form.title")} subtitle={t("rfq.subtitle")} />
      <RfqBuilder initialProduct={product ? await productFor(product, city) : undefined} cityLabel={cityLabel} />
    </div>
  );
}

/** The product a "request a quote" link names; none when it is gone or its supplier doesn't deliver to the city. */
async function productFor(productId: string, city: City) {
  const client = await api();
  const { data: product } = await client.GET("/products/{productId}", { params: { path: { productId } } });
  if (!product) return undefined;
  const { data: supplier } = await client.GET("/suppliers/{supplierId}", { params: { path: { supplierId: product.supplierId } } });
  if (!supplier?.cities.includes(city)) return undefined;
  return { id: product.id, name: product.name, unit: product.unit, supplierName: supplier.name };
}
