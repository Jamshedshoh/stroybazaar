import { PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductForm } from "@/components/product-form";
import { getImageChoices, requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("products.edit") };
}

export default async function EditProductPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  const client = await supplierApi();
  const [{ t, text }, { data: product, response }, units, images] = await Promise.all([
    getI18n(),
    client.GET("/products/{productId}", { params: { path: { productId } } }),
    unwrap(client.GET("/units")),
    getImageChoices(),
  ]);
  if (response.status === 404) notFound();
  if (!product) throw new Error(`supplier-api GET /products/${productId} failed with ${response.status}`);
  const subgroupId = product.subgroupId;
  const subgroup = subgroupId ? await unwrap(client.GET("/catalog/subgroups/{subgroupId}", { params: { path: { subgroupId } } })) : null;

  return (
    <div className="max-w-3xl">
      <Link href="/products" className="text-sm text-stone-600 hover:underline">
        ← {t("products.title")}
      </Link>
      <PageHeader title={text(product.name)} subtitle={t("products.edit")} />
      <ProductForm
        supplierId={(await requireSupplier(`/products/${productId}`)).supplier.id}
        product={product}
        subgroup={subgroup}
        units={units}
        images={images}
      />
    </div>
  );
}
