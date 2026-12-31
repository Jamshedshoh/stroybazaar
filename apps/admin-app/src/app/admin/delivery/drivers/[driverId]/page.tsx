import { cityName, DRIVER_PHOTOS, tajikToday } from "@stroybazaar/shared";
import { Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Detail, DriverRecord, DriverStatusBadge, VehicleTestBadge } from "@/components/delivery-ui";
import { setDriverStatus, setVehicleTest } from "@/lib/actions";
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
  const { t, text, number, date, day, locale } = await getI18n();
  const { vehicle } = driver;
  // What the forms decide on: refused if the driver has changed their details since this page was opened.
  const decidedOn = (
    <>
      <input type="hidden" name="driverId" value={driver.id} />
      <input type="hidden" name="seen" value={driver.updatedAt} />
    </>
  );
  // Waiting: approve or reject. Approved: suspend. Rejected or suspended: approve after all.
  const refusal = driver.status === "pending" ? ("rejected" as const) : driver.status === "approved" ? ("suspended" as const) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/delivery/drivers" className="text-sm text-stone-600 hover:underline">
        ← {t("delivery.tab.drivers")}
      </Link>
      <PageHeader title={driver.name} subtitle={`${driver.phone} · ${date(driver.createdAt)}`} />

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
        {DRIVER_PHOTOS.map(({ field, label }) => {
          const id = driver[field];
          return (
            <Card key={field} className="space-y-2 p-4">
              <h2 className="text-sm font-semibold">{t(label)}</h2>
              {id ? (
                <a href={`/admin/delivery/photos/${id}`} target="_blank" rel="noreferrer">
                  {/* Private photo, served by the route beside this page: next/image would cache it. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/admin/delivery/photos/${id}`} alt={t(label)} className="max-h-80 w-full rounded-lg bg-stone-100 object-contain" />
                </a>
              ) : (
                <p className="text-sm text-stone-600">{t("delivery.noPhoto")}</p>
              )}
            </Card>
          );
        })}
      </div>

      <Card className="space-y-6 p-6">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{t("delivery.driverCheck")}</h2>
            <DriverStatusBadge status={driver.status} t={t} />
          </div>
          {driver.statusReason && <p className="text-sm">{t("delivery.currentReason", { reason: driver.statusReason })}</p>}
        </div>
        {driver.status !== "approved" && (
          <ActionForm action={setDriverStatus} className="space-y-2">
            {decidedOn}
            <input type="hidden" name="status" value="approved" />
            <SubmitButton>{t("delivery.approve")}</SubmitButton>
          </ActionForm>
        )}
        {refusal && (
          <ActionForm action={setDriverStatus} className="space-y-3">
            {decidedOn}
            <input type="hidden" name="status" value={refusal} />
            <Field label={t("delivery.reason")} hint={refusal === "suspended" ? t("delivery.suspendHint") : undefined}>
              <textarea name="reason" required maxLength={500} rows={2} className={inputClass} />
            </Field>
            <SubmitButton variant="danger">{t(refusal === "rejected" ? "delivery.reject" : "delivery.suspend")}</SubmitButton>
          </ActionForm>
        )}
      </Card>

      <Card className="space-y-6 p-6">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{t("delivery.vehicleTest")}</h2>
            <VehicleTestBadge vehicle={vehicle} t={t} />
          </div>
          <p className="text-sm text-stone-600">{t("delivery.testHint")}</p>
          {vehicle.note && <p className="text-sm break-words">{t(vehicle.status === "pending" ? "delivery.bring" : "delivery.currentNote", { note: vehicle.note })}</p>}
          {vehicle.testedAt && <p className="text-sm">{t(vehicle.inPerson ? "delivery.testedInPerson" : "delivery.testedAt", { date: date(vehicle.testedAt) })}</p>}
          {vehicle.validUntil && <p className="text-sm">{t("delivery.validUntil", { day: day(vehicle.validUntil) })}</p>}
        </div>
        {vehicle.status !== "passed" && (
          <ActionForm action={setVehicleTest} className="space-y-3">
            {decidedOn}
            <input type="hidden" name="result" value="passed" />
            <Field label={t("delivery.validUntilField")}>
              <input type="date" name="validUntil" required min={tajikToday()} className={inputClass} />
            </Field>
            <SubmitButton>{t("delivery.pass")}</SubmitButton>
          </ActionForm>
        )}
        <ActionForm action={setVehicleTest} className="space-y-3 border-t border-stone-200 pt-6">
          {decidedOn}
          <input type="hidden" name="result" value="in_person" />
          <Field label={t("delivery.callInNote")} hint={t("delivery.callInHint")}>
            <textarea name="note" required maxLength={500} rows={2} className={inputClass} />
          </Field>
          <SubmitButton variant="secondary">{t("delivery.callIn")}</SubmitButton>
        </ActionForm>
        {vehicle.status !== "failed" && (
          <ActionForm action={setVehicleTest} className="space-y-3 border-t border-stone-200 pt-6">
            {decidedOn}
            <input type="hidden" name="result" value="failed" />
            <Field label={t("delivery.reason")}>
              <textarea name="note" required maxLength={500} rows={2} className={inputClass} />
            </Field>
            <SubmitButton variant="danger">{t("delivery.fail")}</SubmitButton>
          </ActionForm>
        )}
      </Card>
    </div>
  );
}
