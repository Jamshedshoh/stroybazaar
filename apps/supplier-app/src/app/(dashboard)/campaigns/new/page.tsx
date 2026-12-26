import type { SupplierApi } from "@stroybazaar/api-client";
import { tajikToday } from "@stroybazaar/shared";
import { Card, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CampaignForm } from "@/components/campaign-form";
import { requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("campaigns.new") };
}

const KIND_OF: Record<string, SupplierApi["CampaignKind"]> = { "deal.percent": "percent", "deal.fixedPrice": "fixedPrice" };

export default async function NewCampaignPage() {
  const { supplier } = await requireSupplier("/campaigns/new");
  const kinds = supplier.features.flatMap((f) => (KIND_OF[f] ? [KIND_OF[f]] : []));
  if (!kinds.length) redirect("/campaigns");
  const [{ t }, products] = await Promise.all([getI18n(), unwrap((await supplierApi()).GET("/products", { params: { query: { active: "true" } } }))]);

  return (
    <>
      <Link href="/campaigns" className="mb-3 inline-block text-sm text-stone-500 hover:text-stone-900">
        ← {t("campaigns.title")}
      </Link>
      <PageHeader title={t("campaigns.new")} subtitle={t("campaigns.newIntro")} />
      <Card className="p-6">
        <CampaignForm
          supplierId={supplier.id}
          kinds={kinds}
          today={tajikToday()}
          products={products.map((p) => ({ id: p.id, name: p.name, price: p.price, unit: p.unit }))}
        />
      </Card>
    </>
  );
}
