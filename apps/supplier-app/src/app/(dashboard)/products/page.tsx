import { Badge, ButtonLink, EmptyState, PageHeader } from "@stroybazaar/ui";
import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FilterTabs, Table, Td } from "@/components/ui";
import { supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("products.title") };
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ active?: string }> }) {
  const { active: activeParam } = await searchParams;
  const active = activeParam === "true" || activeParam === "false" ? activeParam : undefined;
  const client = await supplierApi();
  const [{ t, text, money, number }, products, categories] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/products", { params: { query: { active } } })),
    unwrap(client.GET("/categories")),
  ]);
  const categoryName = new Map(categories.map((c) => [c.id, text(c.name)]));
  const addButton = (
    <ButtonLink href="/products/new">
      <Plus className="h-4 w-4" /> {t("products.new")}
    </ButtonLink>
  );

  return (
    <>
      <PageHeader title={t("products.title")} action={addButton} />
      <FilterTabs
        path="/products"
        param="active"
        value={active}
        options={[
          { label: t("common.all") },
          { value: "true", label: t("products.visible") },
          { value: "false", label: t("products.hidden") },
        ]}
      />
      {products.length === 0 ? (
        <EmptyState action={active ? undefined : addButton}>{active ? t("common.empty") : t("products.empty")}</EmptyState>
      ) : (
        <Table head={[t("field.name"), t("field.category"), t("field.price"), t("field.tiers"), t("field.stock"), ""]}>
          {products.map((product) => (
            <tr key={product.id} className={product.active ? "" : "text-stone-400"}>
              <Td>
                <Link href={`/products/${product.id}`} className="font-medium hover:text-brand-700">
                  {text(product.name)}
                </Link>
              </Td>
              <Td>{(product.categoryId && categoryName.get(product.categoryId)) ?? product.categoryId}</Td>
              <Td className="whitespace-nowrap">
                {money(product.price)} / {text(product.unit)}
              </Td>
              <Td className="text-xs">
                {product.wholesaleTiers.map((tier) => `≥${number(tier.minQty)}: ${money(tier.pricePerUnit)}`).join(" · ") || "—"}
              </Td>
              <Td>{number(product.stock)}</Td>
              <Td className="space-x-1 whitespace-nowrap">
                {!product.active && <Badge>{t("products.hidden")}</Badge>}
                {product.active && product.stock === 0 && <Badge tone="warning">{t("products.outOfStock")}</Badge>}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
