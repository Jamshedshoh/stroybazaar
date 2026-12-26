import type { SupplierApi } from "@stroybazaar/api-client";
import { Alert, Badge, ButtonLink, Card, EmptyState, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { stopCampaign } from "@/lib/actions";
import { requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("campaigns.title") };
}

const STATE_TONES: Record<SupplierApi["CampaignState"], "warning" | "info" | "success" | "neutral" | "danger"> = {
  pending: "warning",
  scheduled: "info",
  running: "success",
  paused: "warning",
  ended: "neutral",
  rejected: "danger",
  cancelled: "neutral",
};

const withPercent = (price: number, percent: number) => Math.round(price * (100 - percent)) / 100;

export default async function CampaignsPage() {
  const { supplier } = await requireSupplier("/campaigns");
  const { t, text, money, day } = await getI18n();
  const switchedOn = supplier.features.includes("campaigns");
  // Switched off with campaigns still open: list them, so the supplier can end them and free their prices.
  if (!switchedOn && !supplier.hasOpenCampaigns) {
    return (
      <>
        <PageHeader title={t("campaigns.title")} />
        <EmptyState>{t("campaigns.off")}</EmptyState>
      </>
    );
  }
  const campaigns = await unwrap((await supplierApi()).GET("/campaigns"));
  const canCreate = supplier.features.some((f) => f.startsWith("deal."));

  return (
    <>
      <PageHeader
        title={t("campaigns.title")}
        subtitle={t("campaigns.intro")}
        action={canCreate && <ButtonLink href="/campaigns/new">{t("campaigns.new")}</ButtonLink>}
      />
      {!switchedOn && (
        <div className="mb-4">
          <Alert tone="warning">{t("campaigns.offOpen")}</Alert>
        </div>
      )}
      {campaigns.length === 0 ? (
        <EmptyState>{t("campaigns.empty")}</EmptyState>
      ) : (
        <div className="space-y-4">
          {campaigns.map((c) => {
            const stop = c.state === "pending" || c.state === "scheduled" ? "cancel" : c.state === "running" || c.state === "paused" ? "end" : null;
            return (
              <Card key={c.id} className="space-y-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold">{text(c.title)}</h2>
                    <p className="text-sm text-stone-600">
                      {c.kind === "percent" ? t("campaigns.percentRule", { percent: c.percent ?? 0 }) : t("campaigns.fixedRule")}
                      {" · "}
                      {t("campaigns.dates", { from: day(c.startsOn), to: day(c.endsOn) })}
                    </p>
                  </div>
                  <Badge tone={STATE_TONES[c.state]}>{t(`campaignState.${c.state}`)}</Badge>
                </div>
                {c.state === "paused" && <p className="text-sm text-stone-600">{t("campaigns.pausedHint")}</p>}
                {c.state === "rejected" && c.reviewNote && <p className="text-sm text-red-700">{t("campaigns.rejectedNote", { note: c.reviewNote })}</p>}
                <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm">
                  {c.products.map((p) => {
                    const sale = c.kind === "percent" ? withPercent(p.price, c.percent ?? 0) : p.salePrice;
                    return (
                      <li key={p.productId} className="flex justify-between gap-3 px-3 py-2">
                        <span>{text(p.name)}</span>
                        <span className="whitespace-nowrap">
                          <span className="text-stone-500 line-through">{money(p.price)}</span>{" "}
                          <span className="font-medium">{sale === null ? "—" : money(sale)}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {stop && (
                  <ActionForm action={stopCampaign} successMessage={false}>
                    <input type="hidden" name="supplierId" value={supplier.id} />
                    <input type="hidden" name="campaignId" value={c.id} />
                    <input type="hidden" name="intent" value={stop} />
                    <SubmitButton size="sm" variant={stop === "end" ? "danger" : "secondary"}>
                      {t(stop === "end" ? "campaigns.end" : "campaigns.cancel")}
                    </SubmitButton>
                  </ActionForm>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
