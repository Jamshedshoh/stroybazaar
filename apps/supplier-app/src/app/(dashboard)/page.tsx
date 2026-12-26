import { ChartNoAxesCombined, PackageCheck, ClipboardList, Boxes, CircleCheck, Trophy, Star } from "lucide-react";
import { Alert, ButtonLink, Card, PageHeader } from "@stroybazaar/ui";
import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { OrderStatusBadge, Stat } from "@/components/ui";
import { requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { shortId } from "@/lib/format";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("dashboard.title") };
}

const PREVIEW = 5;

export default async function OverviewPage() {
  const client = await supplierApi();
  const [{ t, text, money, number, date }, { supplier }, stats, rfqs, orders] = await Promise.all([
    getI18n(),
    requireSupplier(),
    unwrap(client.GET("/dashboard")),
    unwrap(client.GET("/rfqs", { params: { query: { filter: "open" } } })),
    unwrap(client.GET("/orders")),
  ]);
  const toHandle = orders.filter((order) => order.nextStatus !== null);

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-[#1d2023] p-6 text-white sm:p-8 [&>div]:mb-0">
        <p className="mb-2 text-sm font-semibold text-amber-400">{t("dashboard.title")}</p>
        <PageHeader
          title={supplier.name}
          action={<ButtonLink href="/products/new"><Plus className="h-4 w-4" /> {t("products.new")}</ButtonLink>}
        />
      </section>
      {supplier.status === "pending" && <Alert tone="warning">{t("dashboard.pendingBanner")}</Alert>}
      {supplier.status === "suspended" && <Alert>{t("dashboard.suspendedBanner")}</Alert>}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="col-span-2 [&>div]:h-full"><Stat icon={ChartNoAxesCombined}
          label={`${t("dashboard.sales")} · ${t("dashboard.revenue30")}`}
          value={money(stats.revenue.last30Days)}
          hint={t("dashboard.revenueAll", { total: money(stats.revenue.allTime) })}
        /></div>
        <Stat icon={PackageCheck}
          href="/orders"
          label={t("dashboard.ordersToHandle")}
          value={number(stats.orders.toHandle)}
          hint={t("dashboard.awaitingReceipt", { count: number(stats.orders.awaitingReceipt) })}
        />
        <Stat icon={ClipboardList}
          href="/rfqs?filter=open"
          label={t("dashboard.toQuote")}
          value={number(stats.rfqs.awaitingQuote)}
          hint={t("dashboard.quoted", { count: number(stats.rfqs.quoted) })}
        />
        <Stat icon={Boxes}
          href="/products"
          label={t("dashboard.products")}
          value={number(stats.products.active)}
          hint={t("dashboard.productsHint", {
            hidden: number(stats.products.hidden),
            outOfStock: number(stats.products.outOfStock),
          })}
        />
        <Stat icon={CircleCheck} label={t("dashboard.completed")} value={number(stats.orders.completed)} />
        <Stat icon={Trophy} href="/rfqs?filter=won" label={t("dashboard.won")} value={number(stats.rfqs.won)} />
        <Stat icon={Star}
          label={t("dashboard.rating")}
          value={supplier.reviewCount > 0 ? `${supplier.rating.toFixed(1)} ★` : "—"}
          hint={supplier.reviewCount > 0 ? t("dashboard.reviews", { count: supplier.reviewCount }) : t("dashboard.noReviews")}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={t("dashboard.newOrders")} href="/orders" more={t("common.viewAll")}>
          {toHandle.length === 0 ? (
            <li className="px-5 py-6 text-sm text-stone-600">{t("common.empty")}</li>
          ) : (
            toHandle.slice(0, PREVIEW).map((order) => (
              <li key={order.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="font-mono font-medium">#{shortId(order.id)}</span>
                <OrderStatusBadge status={order.status} t={t} />
                <span className="truncate text-stone-500">{order.lines.map((l) => text(l.productName)).join(", ")}</span>
                <span className="ml-auto font-medium whitespace-nowrap">{money(order.total)}</span>
              </li>
            ))
          )}
        </Section>
        <Section title={t("dashboard.newRfqs")} href="/rfqs?filter=open" more={t("common.viewAll")}>
          {rfqs.length === 0 ? (
            <li className="px-5 py-6 text-sm text-stone-600">{t("common.empty")}</li>
          ) : (
            rfqs.slice(0, PREVIEW).map((rfq) => (
              <li key={rfq.id}>
                <Link href={`/rfqs/${rfq.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm hover:bg-stone-50">
                  <span className="truncate font-medium">{rfq.items.map((item) => text(item.productName)).join(", ")}</span>
                  <span className="ml-auto whitespace-nowrap text-stone-500">
                    {t("field.neededBy")}: {date(rfq.neededBy)}
                  </span>
                </Link>
              </li>
            ))
          )}
        </Section>
      </div>
    </div>
  );
}

function Section({ title, href, more, children }: { title: string; href: string; more: string; children: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3">
        <h2 className="font-semibold">{title}</h2>
        <Link href={href} className="text-sm text-brand-700 hover:underline">
          {more}
        </Link>
      </div>
      <ul className="divide-y divide-stone-100">{children}</ul>
    </Card>
  );
}
