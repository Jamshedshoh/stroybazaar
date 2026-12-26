import { Store, Clock3, ClipboardList, Timer, PackageCheck, BadgeCheck, Repeat2, Coins } from "lucide-react";
import { PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ButtonLink } from "@stroybazaar/ui";
import { Stat } from "@/components/console-ui";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("nav.dashboard") };
}

export default async function AdminDashboard() {
  const [{ t, money, number }, stats] = await Promise.all([getI18n(), unwrap((await admin()).GET("/stats"))]);
  const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);

  return (
    <>
      <div className="mb-6 rounded-2xl bg-[#1d2023] p-6 text-white sm:p-8 [&>div]:mb-0">
        <p className="mb-2 text-sm font-semibold text-amber-400">{t("app.title")}</p>
        <PageHeader title={t("stats.title")} action={
          <ButtonLink href="/admin/suppliers?status=pending"><Clock3 size={18} />{t("stats.pendingSuppliers")} · {stats.pendingSuppliers}</ButtonLink>
        } />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat icon={Store} href="/admin/suppliers?status=verified" label={t("stats.activeSuppliers")} value={number(stats.activeSuppliers)} />
        <Stat icon={Clock3} href="/admin/suppliers?status=pending" label={t("stats.pendingSuppliers")} value={number(stats.pendingSuppliers)} />
        <Stat icon={ClipboardList} label={t("stats.rfqsPosted")} value={number(stats.rfqsPosted)} />
        <Stat icon={Timer}
          label={t("stats.responseTime")}
          value={stats.averageQuoteResponseHours === null ? "—" : t("stats.hours", { hours: number(Math.round(stats.averageQuoteResponseHours * 10) / 10) })}
        />
        <Stat icon={PackageCheck} href="/admin/orders?status=confirmed_receipt" label={t("stats.ordersCompleted")} value={number(stats.ordersCompleted)} />
        <Stat icon={BadgeCheck} label={t("stats.confirmedShare")} value={percent(stats.confirmedInAppShare)} />
        <Stat icon={Repeat2} label={t("stats.repeatBuyers")} value={percent(stats.repeatBuyerRate)} />
        <Stat icon={Coins} href="/admin/commissions" label={t("stats.commissionTotal")} value={money(stats.commissionTotal)} />
      </div>
    </>
  );
}
