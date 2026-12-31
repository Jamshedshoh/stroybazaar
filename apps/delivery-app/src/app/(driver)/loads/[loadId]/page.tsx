import { cityName } from "@stroybazaar/shared";
import { Alert, Card, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Goods, LoadRefresh, LoadStatusBadge } from "@/components/load-ui";
import { checkMyLoad, delivered, giveBack, pickedUp } from "@/lib/actions";
import { delivery, requireDriver, stampOf } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("loads.title") };
}

const Phone = ({ number }: { number: string }) => (
  <a href={`tel:${number.replace(/[^\d+]/g, "")}`} className="block font-medium text-brand-700 underline">
    {number}
  </a>
);

export default async function LoadPage({ params }: { params: Promise<{ loadId: string }> }) {
  const { loadId } = await params;
  await requireDriver(`/loads/${loadId}`);
  const { data: load, response } = await (await delivery()).GET("/my-loads/{loadId}", { params: { path: { loadId } } });
  if (response.status === 404) notFound();
  if (!load) throw new Error(`delivery-api GET /my-loads failed with ${response.status}`);
  const i18n = await getI18n();
  const { t, text, money, number, tajikTime, locale } = i18n;
  const step = load.status === "assigned" ? { action: pickedUp, label: t("load.pickedUp") } : load.status === "picked_up" ? { action: delivered, label: t("load.delivered") } : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/loads" className="text-sm text-stone-600 hover:underline">
          ← {t("loads.title")}
        </Link>
        <LoadRefresh stamp={stampOf(load)} check={checkMyLoad.bind(null, loadId)} i18n={i18n} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">
          {load.pickupArea} → {load.dropoffArea}
        </h1>
        <LoadStatusBadge status={load.status} t={t} />
      </div>
      {load.dontCollect && <Alert tone="warning">{t("load.dontCollect")}</Alert>}

      <Card className="divide-y divide-stone-100 text-sm">
        <section className="space-y-1 p-5">
          <h2 className="text-stone-500">{t("delivery.pickup")}</h2>
          <p className="text-base font-medium break-words">{load.pickupAddress ?? t("load.hidden")}</p>
          <p>
            {t("delivery.readyAt")}: {tajikTime(load.readyAt)}
            {load.arriveAt && ` · ${t("delivery.arriveAt")}: ${tajikTime(load.arriveAt)}`}
          </p>
          <p>
            {t("load.supplier")}: {load.supplier.name}
          </p>
          {load.supplier.phones.map((phone) => (
            <Phone key={phone} number={phone} />
          ))}
          {load.note && <p className="rounded-lg bg-stone-50 p-3 break-words whitespace-pre-line">{load.note}</p>}
        </section>
        <section className="space-y-1 p-5">
          <h2 className="text-stone-500">{t("delivery.dropoff")}</h2>
          <p className="text-base font-medium break-words">{load.deliveryAddress ? `${load.deliveryAddress}, ${cityName(load.city, locale)}` : t("load.hidden")}</p>
          {load.buyer.name && (
            <p>
              {t("load.buyer")}: {load.buyer.name}
            </p>
          )}
          {load.buyer.phone && <Phone number={load.buyer.phone} />}
        </section>
        <section className="space-y-1 p-5">
          <h2 className="text-stone-500">{t("load.goods")}</h2>
          <Goods goods={load.goods} i18n={i18n} />
          <p>
            {t("delivery.kg", { kg: number(load.weightKg) })} · {text(load.size.name)}
          </p>
          <p className="font-medium">
            {money(load.price)}. {t(`delivery.payer.${load.arrangedBy}`)}
          </p>
        </section>
      </Card>

      {step && (
        <ActionForm key={load.status} action={step.action} className="space-y-3">
          <input type="hidden" name="loadId" value={load.id} />
          <SubmitButton className="w-full py-3 text-base">{step.label}</SubmitButton>
        </ActionForm>
      )}
      {load.status === "assigned" && (
        <details className="rounded-xl border border-stone-200 bg-white p-5 text-sm">
          <summary className="cursor-pointer font-medium">{t("load.cancelTitle")}</summary>
          <ActionForm action={giveBack} className="mt-3 space-y-3">
            <p className="text-stone-600">{t("load.cancelBody")}</p>
            <input type="hidden" name="loadId" value={load.id} />
            <SubmitButton variant="danger">{t("load.cancel")}</SubmitButton>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
