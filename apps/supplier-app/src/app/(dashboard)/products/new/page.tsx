import { PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ProductForm } from "@/components/product-form";
import { getImageChoices, requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("products.new") };
}

export default async function NewProductPage() {
  const { supplier } = await requireSupplier("/products/new");
  const [{ t }, categories, images] = await Promise.all([
    getI18n(),
    unwrap((await supplierApi()).GET("/categories")),
    getImageChoices(),
  ]);
  return (
    <div className="max-w-3xl">
      <Link href="/products" className="text-sm text-stone-600 hover:underline">
        ← {t("products.title")}
      </Link>
      <PageHeader title={t("products.new")} />
      <ProductForm supplierId={supplier.id} categories={categories} images={images} />
    </div>
  );
}
