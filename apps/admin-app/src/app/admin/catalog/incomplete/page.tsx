import { PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyRow, FilterBar, FilterSelect, Table, Td } from "@/components/console-ui";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("catalog.tab.incomplete") };
}

export default async function IncompletePage({ searchParams }: { searchParams: Promise<{ supplierId?: string }> }) {
  const supplierId = (await searchParams).supplierId || undefined;
  const client = await admin();
  const [{ t, text }, items, labels, suppliers] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/catalog/incomplete", { params: { query: supplierId ? { supplierId } : {} } })),
    unwrap(client.GET("/catalog/labels")),
    unwrap(client.GET("/suppliers", { params: { query: { pageSize: 100 } } })),
  ]);
  const labelName = new Map(labels.map((label) => [label.id, text(label.name)]));

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={t("catalog.tab.incomplete")} subtitle={t("incomplete.intro")} />

      <FilterBar t={t}>
        <FilterSelect
          label={t("incomplete.supplier")}
          name="supplierId"
          value={supplierId}
          allLabel={t("incomplete.allSuppliers")}
          options={suppliers.items.map((s) => ({ value: s.id, label: s.name }))}
        />
      </FilterBar>

      <Table head={[t("incomplete.product"), t("incomplete.supplier"), t("incomplete.type"), t("incomplete.missing")]}>
        {items.length === 0 && <EmptyRow colSpan={4} t={t} />}
        {items.map(({ product, supplier, missing }) => (
          <tr key={product.id}>
            <Td className="font-medium">{text(product.name)}</Td>
            <Td>
              <Link href={`/admin/suppliers/${supplier.id}`} className="hover:underline">
                {supplier.name}
              </Link>
            </Td>
            <Td>
              {product.productTypeId && (
                <Link href={`/admin/catalog/${product.productTypeId}/labels`} className="text-stone-600 hover:underline">
                  {product.productTypeId}
                </Link>
              )}
            </Td>
            <Td className="text-amber-800">{missing.map((id) => labelName.get(id) ?? id).join(", ")}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
