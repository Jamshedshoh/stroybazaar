import { cityName } from "@stroybazaar/shared";
import { Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Detail, LoadStatusBadge } from "@/components/delivery-ui";
import { correctLoad } from "@/lib/actions";
import { delivery } from "@/lib/api";
import { shortId } from "@/lib/format";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("delivery.load") };
}

export default async function LoadPage({ params }: { params: Promise<{ loadId: string }> }) {
  const { loadId } = await params;
  const { data: load, response } = await (await delivery()).GET("/admin/loads/{id}", { params: { path: { id: loadId } } });
  if (response.status === 404) notFound();
  if (!load) throw new Error(`delivery-api GET /admin/loads failed with ${response.status}`);
  const { t, text, money, number, tajikTime, locale } = await getI18n();
  const running = ["open", "assigned", "picked_up"].includes(load.status);

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/delivery" className="text-sm text-stone-600 hover:underline">
        ← {t("delivery.tab.loads")}
      </Link>
      <PageHeader title={t("delivery.loadTitle", { id: shortId(load.orderId) })} subtitle={load.supplierName} action={<LoadStatusBadge status={load.status} t={t} />} />

      <Card className="p-6">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <Detail label={t("delivery.pickup")}>
            {load.pickupAddress} ({load.pickupArea})
          </Detail>
          <Detail label={t("delivery.dropoff")}>
            {load.deliveryAddress}, {cityName(load.city, locale)} ({load.dropoffArea})
          </Detail>
          <Detail label={t("delivery.goods")}>
            {load.goods.map((g, i) => (
              <span key={i} className="block">
                {text(g.name)} · {number(g.quantity)} {text(g.unit)}
              </span>
            ))}
          </Detail>
          <Detail label={t("delivery.vehicle")}>
            {text(load.size.name)} · {t("delivery.kg", { kg: number(load.weightKg) })}
          </Detail>
          <Detail label={t("delivery.readyAt")}>{tajikTime(load.readyAt)}</Detail>
          <Detail label={t("delivery.price")}>
            {money(load.price)} · {t(`way.payer.${load.arrangedBy}`)}
          </Detail>
          {load.driver && (
            <Detail label={t("delivery.driver")}>
              <Link href={`/admin/delivery/drivers/${load.driver.id}`} className="text-amber-700 hover:underline">
                {load.driver.name}
              </Link>{" "}
              · {load.driver.phone} · {load.driver.plate}
            </Detail>
          )}
          {load.arriveAt && <Detail label={t("delivery.arriveAt")}>{tajikTime(load.arriveAt)}</Detail>}
          {load.note && <Detail label={t("delivery.note")}>{load.note}</Detail>}
        </dl>
      </Card>

      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t("delivery.steps")}</h2>
        <ol className="divide-y divide-stone-100 text-sm">
          {load.events.map((event, i) => (
            <li key={i} className="py-2">
              <span className="font-medium">
                {t(`delivery.event.${event.kind}`)}
                {event.late && ` (${t("delivery.late")})`}
              </span>
              <span className="block text-stone-500">{[tajikTime(event.at), event.driverName, event.actorName !== event.driverName && event.actorName].filter(Boolean).join(" · ")}</span>
              {event.note && <span className="block">{event.note}</span>}
            </li>
          ))}
        </ol>
      </Card>

      {running && (
        <Card className="space-y-3 p-6">
          <h2 className="font-semibold">{t("delivery.correct")}</h2>
          <p className="text-sm text-stone-600">{t("delivery.correctHint")}</p>
          <ActionForm action={correctLoad} className="space-y-3">
            <input type="hidden" name="loadId" value={load.id} />
            <Field label={t("delivery.correctTo")}>
              <select name="status" className={inputClass} defaultValue="cancelled">
                <option value="cancelled">{t("delivery.status.cancelled")}</option>
                {load.driver && <option value="delivered">{t("delivery.status.delivered")}</option>}
              </select>
            </Field>
            <Field label={t("delivery.correctReason")}>
              <textarea name="reason" required maxLength={500} rows={2} className={inputClass} />
            </Field>
            <SubmitButton variant="danger">{t("delivery.end")}</SubmitButton>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
