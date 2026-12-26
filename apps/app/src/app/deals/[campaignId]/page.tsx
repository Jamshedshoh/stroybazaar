import { Badge, EmptyState } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { api, unwrap } from "@/lib/api";
import { iconMap, iconOf } from "@/lib/catalog";
import { getCity } from "@/lib/city";
import { getI18n } from "@/lib/i18n";

/** The campaign while it runs; null once it doesn't (before, after, paused) or never existed. */
async function loadCampaign(campaignId: string) {
  const { data } = await (await api()).GET("/campaigns/{campaignId}", {
    params: { path: { campaignId }, query: { city: await getCity() } },
  });
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ campaignId: string }> }): Promise<Metadata> {
  const campaign = await loadCampaign((await params).campaignId);
  return { title: campaign ? (await getI18n()).text(campaign.title) : undefined };
}

export default async function DealPage({ params }: { params: Promise<{ campaignId: string }> }) {
  const campaign = await loadCampaign((await params).campaignId);
  if (!campaign) notFound();
  const [i18n, categories] = await Promise.all([getI18n(), unwrap((await api()).GET("/catalog/nodes"))]);
  const { t, text, day } = i18n;
  const icons = iconMap(categories);

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Badge tone="danger">
          {campaign.kind === "percent" ? t("deal.badge", { percent: campaign.percent ?? 0 }) : t("deal.salePrices")}
        </Badge>
        <h1 className="text-2xl font-semibold tracking-tight">{text(campaign.title)}</h1>
        <p className="text-stone-600">
          <Link href={`/suppliers/${campaign.supplier.id}`} className="text-brand-700 hover:underline">
            {campaign.supplier.name}
          </Link>
          {" · "}
          {t("deal.dates", { from: day(campaign.startsOn), to: day(campaign.endsOn) })}
        </p>
      </header>
      {campaign.products.length === 0 ? (
        <EmptyState>{t("deal.noneInCity")}</EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {campaign.products.map((product) => (
            <ProductCard key={product.id} product={product} icon={iconOf(product, icons)} i18n={i18n} />
          ))}
        </div>
      )}
    </div>
  );
}
