import { cityName } from "@stroybazaar/shared";
import { Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Detail, DriverRecord, DriverStatusBadge } from "@/components/delivery-ui";
import { setDriverStatus } from "@/lib/actions";
import { delivery } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("delivery.driver") };
}

export default async function DriverPage({ params }: { params: Promise<{ driverId: string }> }) {
  const { driverId } = await params;
  const { data: driver, response } = await (await delivery()).GET("/admin/drivers/{id}", { params: { path: { id: driverId } } });
  if (response.status === 404) notFound();
  if (!driver) throw new Error(`delivery-api GET /admin/drivers failed with ${response.status}`);
  const { t, text, number, date, locale } = await getI18n();
  const photos = [
    { id: driver.licencePhotoId, label: t("delivery.licence") },
    { id: driver.vehiclePhotoId, label: t("delivery.vehiclePhoto") },
  ];
  // Waiting: approve or reject. Approved: suspend. Rejected or suspended: approve after all.
  const refusal = driver.status === "pending" ? ("rejected" as const) : driver.status === "approved" ? ("suspended" as const) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/delivery/drivers" className="text-sm text-stone-600 hover:underline">
        ← {t("delivery.tab.drivers")}
      </Link>
      <PageHeader title={driver.name} subtitle={`${driver.phone} · ${date(driver.createdAt)}`} action={<DriverStatusBadge status={driver.status} t={t} />} />
      {driver.statusReason && <p className="text-sm">{t("delivery.currentReason", { reason: driver.statusReason })}</p>}

      <Card className="p-6">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <Detail label={t("delivery.vehicle")}>
            {text(driver.size.name)} ({t("delivery.upTo", { kg: number(driver.size.maxKg) })})
          </Detail>
          <Detail label={t("delivery.capacity")}>{t("delivery.kg", { kg: number(driver.capacityKg) })}</Detail>
          <Detail label={t("delivery.plate")}>{driver.plate}</Detail>
          <Detail label={t("delivery.cities")}>{driver.cities.map((city) => cityName(city, locale)).join(", ")}</Detail>
          <Detail label={t("delivery.record")}>
            <DriverRecord driver={driver} t={t} />
          </Detail>
        </dl>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        {photos.map((photo) => (
          <Card key={photo.label} className="space-y-2 p-4">
            <h2 className="text-sm font-semibold">{photo.label}</h2>
            <a href={`/admin/delivery/photos/${photo.id}`} target="_blank" rel="noreferrer">
              {/* Private photo, served by the route beside this page: next/image would cache it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/admin/delivery/photos/${photo.id}`} alt={photo.label} className="max-h-80 w-full rounded-lg bg-stone-100 object-contain" />
            </a>
          </Card>
        ))}
      </div>

      <Card className="space-y-6 p-6">
        {driver.status !== "approved" && (
          <ActionForm action={setDriverStatus} className="space-y-2">
            <input type="hidden" name="driverId" value={driver.id} />
            <input type="hidden" name="status" value="approved" />
            <SubmitButton>{t("delivery.approve")}</SubmitButton>
          </ActionForm>
        )}
        {refusal && (
          <ActionForm action={setDriverStatus} className="space-y-3">
            <input type="hidden" name="driverId" value={driver.id} />
            <input type="hidden" name="status" value={refusal} />
            <Field label={t("delivery.reason")} hint={refusal === "suspended" ? t("delivery.suspendHint") : undefined}>
              <textarea name="reason" required maxLength={500} rows={2} className={inputClass} />
            </Field>
            <SubmitButton variant="danger">{t(refusal === "rejected" ? "delivery.reject" : "delivery.suspend")}</SubmitButton>
          </ActionForm>
        )}
      </Card>
    </div>
  );
}
