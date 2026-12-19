import type { Metadata } from "next";
import { CartView } from "@/components/cart-view";
import { PageHeader } from "@stroybazaar/ui";
import { api, getSupplierNames, getViewer, unwrap } from "@/lib/api";
import { getCityLabel } from "@/lib/city";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("cart.title") };
}

export default async function CartPage() {
  const { city, label } = await getCityLabel();
  const [{ t }, viewer, supplierNames, serving] = await Promise.all([
    getI18n(),
    getViewer(),
    getSupplierNames(),
    unwrap((await api()).GET("/suppliers", { params: { query: { city } } })),
  ]);
  return (
    <>
      <PageHeader title={t("cart.title")} />
      <CartView
        signedIn={Boolean(viewer)}
        supplierNames={Object.fromEntries(supplierNames)}
        servingSupplierIds={serving.map((s) => s.id)}
        cityLabel={label}
      />
    </>
  );
}
