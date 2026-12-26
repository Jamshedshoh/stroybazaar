import type { Admin } from "@stroybazaar/api-client";
import { Badge, Card, cx, EmptyState, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { FilterBar, FilterSelect } from "@/components/console-ui";
import { approveCampaign, rejectCampaign } from "@/lib/actions";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { CAMPAIGN_STATES } from "@/lib/promotion";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("campaigns.title") };
}

type Query = { tab?: string; status?: string; supplierId?: string };

const STATE_TONES = {
  pending: "warning",
  scheduled: "info",
  running: "success",
  paused: "warning",
  ended: "neutral",
  rejected: "danger",
  cancelled: "neutral",
} as const;

const salePrice = (price: number, percent: number) => Math.round(price * (100 - percent)) / 100;

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const all = query.tab === "all";
  const state = CAMPAIGN_STATES.includes(query.status as Admin["CampaignState"]) ? (query.status as Admin["CampaignState"]) : undefined;
  const filters = all ? { status: state, supplierId: query.supplierId || undefined } : { status: "pending" as const };
  const client = await admin();
  const [{ t, text, money, day }, campaigns, suppliers] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/campaigns", { params: { query: filters } })),
    all ? unwrap(client.GET("/suppliers", { params: { query: { pageSize: 100 } } })) : null,
  ]);

  return (
    <>
      <PageHeader title={t("campaigns.title")} subtitle={t("campaigns.intro")} />
      <nav className="mb-6 flex gap-1 border-b border-stone-200">
        {[
          { href: "/admin/campaigns", label: t("campaigns.pending"), active: !all },
          { href: "/admin/campaigns?tab=all", label: t("common.all"), active: all },
        ].map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.active ? "page" : undefined}
            className={cx(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
              tab.active ? "border-brand-500 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-900",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {all && suppliers && (
        <FilterBar t={t}>
          <input type="hidden" name="tab" value="all" />
          <FilterSelect
            label={t("field.supplier")}
            name="supplierId"
            value={filters.supplierId}
            allLabel={t("common.all")}
            options={suppliers.items.map((s) => ({ value: s.id, label: s.name }))}
          />
          <FilterSelect
            label={t("field.status")}
            name="status"
            value={state}
            allLabel={t("common.all")}
            options={CAMPAIGN_STATES.map((s) => ({ value: s, label: t(`campaignState.${s}`) }))}
          />
        </FilterBar>
      )}
      {campaigns.length === 0 && <EmptyState>{all ? t("campaigns.none") : t("campaigns.nonePending")}</EmptyState>}
      <div className="space-y-4">
        {campaigns.map((c) => (
          <Card key={c.id} className="space-y-3 p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-semibold">{text(c.title)}</h2>
                <p className="text-sm text-stone-600">
                  <Link href={`/admin/suppliers/${c.supplier.id}`} className="underline-offset-2 hover:underline">
                    {c.supplier.name}
                  </Link>
                  {" · "}
                  {c.kind === "percent" ? t("campaigns.percentRule", { percent: c.percent ?? 0 }) : t("campaigns.fixedRule")}
                  {" · "}
                  {t("campaigns.dates", { from: day(c.startsOn), to: day(c.endsOn) })}
                </p>
              </div>
              <Badge tone={STATE_TONES[c.state]}>{t(`campaignState.${c.state}`)}</Badge>
            </div>
            <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm">
              {c.products.map((p) => {
                const sale = c.kind === "percent" ? salePrice(p.price, c.percent ?? 0) : p.salePrice;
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
            {c.reviewNote && <p className="text-sm text-stone-700">{t("campaigns.note", { note: c.reviewNote })}</p>}
            {c.state === "pending" && (
              <div className="flex flex-wrap items-start gap-4 border-t border-stone-200 pt-3">
                <ActionForm action={approveCampaign}>
                  <input type="hidden" name="campaignId" value={c.id} />
                  <SubmitButton size="sm">{t("campaigns.approve")}</SubmitButton>
                </ActionForm>
                <ActionForm action={rejectCampaign} className="flex min-w-64 flex-1 flex-wrap items-start gap-2">
                  <input type="hidden" name="campaignId" value={c.id} />
                  <textarea
                    name="note"
                    required
                    maxLength={500}
                    rows={1}
                    placeholder={t("campaigns.rejectNote")}
                    aria-label={t("campaigns.rejectNote")}
                    className={`${inputClass} min-w-48 flex-1`}
                  />
                  <SubmitButton size="sm" variant="danger">
                    {t("campaigns.reject")}
                  </SubmitButton>
                </ActionForm>
              </div>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
