import { HELP_TOPICS } from "@stroybazaar/shared";
import { Card, NewRequestForm, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { shortId } from "@/lib/format";
import { getI18n } from "@/lib/i18n";
import { createRequest } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("requests.new") };
}

/** Topic, one of the supplier's recent orders if it's about one, and the message. */
export default async function NewRequestPage() {
  const { supplier } = await requireSupplier("/help/requests/new");
  const [{ t, date, money }, orders] = await Promise.all([getI18n(), unwrap((await supplierApi()).GET("/orders"))]);
  const recent = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20);
  return (
    <div className="max-w-2xl">
      <Link href="/help/requests" className="text-sm text-stone-500 hover:text-stone-900">
        ← {t("requests.back")}
      </Link>
      <PageHeader title={t("requests.new")} subtitle={t("requests.newIntro")} />
      <Card className="p-5">
        <NewRequestForm
          action={createRequest}
          hidden={{ supplierId: supplier.id }}
          topics={HELP_TOPICS.map((topic) => ({ value: topic, label: t(`requests.topic.${topic}`) }))}
          orders={recent.map((o) => ({
            value: o.id,
            label: [t("requests.order", { id: shortId(o.id) }), money(o.total), date(o.createdAt)].join(" · "),
          }))}
          labels={{
            topic: t("requests.topic"),
            order: t("requests.orderField"),
            noOrder: t("requests.noOrder"),
            text: t("requests.text"),
            textHint: t("requests.textHint"),
            send: t("requests.send"),
          }}
        />
      </Card>
    </div>
  );
}
