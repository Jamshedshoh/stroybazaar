import type { DeliveryApi, SupplierApi } from "@stroybazaar/api-client";
import { tajikInput } from "@stroybazaar/shared";
import { Alert, Badge, Field, inputClass, LiveRefresh, SubmitButton } from "@stroybazaar/ui";
import { cancelDriverRequest, checkCandidates, dropDriver, rateDriver, requestDriver } from "@/lib/actions";
import { deliveryApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";
import { Candidates } from "./candidates";

type I18n = Awaited<ReturnType<typeof getI18n>>;
type Load = DeliveryApi["SupplierLoad"];
type Order = SupplierApi["Order"];

const TONES = { open: "info", assigned: "info", picked_up: "warning", delivered: "success", cancelled: "neutral", expired: "neutral" } as const;

async function loadDelivery(orderId: string) {
  try {
    const client = await deliveryApi();
    const delivery = await unwrap(client.GET("/supplier/orders/{orderId}/delivery", { params: { path: { orderId } } }));
    const candidates =
      delivery.load?.status === "open"
        ? await unwrap(client.GET("/supplier/loads/{loadId}/candidates", { params: { path: { loadId: delivery.load.id } } }))
        : [];
    return { ...delivery, candidates };
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** An order's delivery by a StroyBazaar driver: asking for one, choosing, following and rating. The order works without it. */
export async function DeliveryCard({ order, supplierId }: { order: Order; supplierId: string }) {
  const [i18n, delivery] = await Promise.all([getI18n(), loadDelivery(order.id)]);
  const { t } = i18n;
  if (!delivery) return <Alert tone="warning">{t("delivery.unavailable")}</Alert>;
  const { load } = delivery;
  const ended = !load || load.status === "cancelled" || load.status === "expired";
  if (ended && !(order.status === "confirmed" && delivery.enabled)) return null;

  return (
    <section className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{t("delivery.title")}</h3>
        {!ended && <Badge tone={TONES[load.status]}>{t(`delivery.status.${load.status}`)}</Badge>}
      </div>
      {ended ? (
        <>
          {load?.status === "expired" && <Alert tone="warning">{t("delivery.expired")}</Alert>}
          <RequestForm order={order} supplierId={supplierId} delivery={delivery} i18n={i18n} />
        </>
      ) : (
        <LoadProgress load={load} candidates={delivery.candidates} remind={delivery.remindToChoose} supplierId={supplierId} i18n={i18n} />
      )}
    </section>
  );
}

function RequestForm({ order, supplierId, delivery, i18n: { t, text, money, number } }: { order: Order; supplierId: string; delivery: DeliveryApi["OrderDelivery"]; i18n: I18n }) {
  const [first] = delivery.offers;
  if (!first) return <p className="text-sm text-stone-600">{t("delivery.noOffers")}</p>;
  return (
    <>
      <p className="text-sm text-stone-600">{t("delivery.choice")}</p>
      <details>
        <summary className="cursor-pointer text-sm font-medium">{t("delivery.request")}</summary>
        <ActionForm action={requestDriver} className="mt-4 space-y-4" successMessage={false} keepInput>
          <input type="hidden" name="orderId" value={order.id} />
          <input type="hidden" name="supplierId" value={supplierId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("delivery.vehicle")} hint={t("delivery.youPay")}>
              <select name="sizeId" required defaultValue={first.size.id} className={inputClass}>
                {delivery.offers.map(({ size, price }) => (
                  <option key={size.id} value={size.id}>
                    {text(size.name)}, {t("delivery.upTo", { kg: number(size.maxKg) })}: {money(price)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("delivery.weightKg")}>
              <input name="weightKg" type="number" inputMode="numeric" min={1} max={100000} required className={inputClass} />
            </Field>
            <Field label={t("delivery.pickupAddress")}>
              <input name="pickupAddress" required maxLength={300} defaultValue={delivery.lastPickup?.address} className={inputClass} />
            </Field>
            <Field label={t("delivery.readyField")}>
              <input name="readyAt" type="datetime-local" required defaultValue={tajikInput(new Date())} className={inputClass} />
            </Field>
            <Field label={t("delivery.pickupArea")} hint={t("delivery.areaHint")}>
              <input name="pickupArea" required maxLength={100} defaultValue={delivery.lastPickup?.area} className={inputClass} />
            </Field>
            <Field label={t("delivery.dropoffArea")}>
              <input name="dropoffArea" required maxLength={100} className={inputClass} />
            </Field>
          </div>
          <Field label={t("delivery.noteField")}>
            <textarea name="note" rows={2} maxLength={500} className={inputClass} />
          </Field>
          {order.paymentMethod === "cod" && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="goodsPaymentAgreed" required className="mt-1" />
              {t("delivery.codAgreed")}
            </label>
          )}
          <SubmitButton size="sm">{t("delivery.send")}</SubmitButton>
        </ActionForm>
      </details>
    </>
  );
}

function LoadProgress({
  load,
  candidates,
  remind,
  supplierId,
  i18n: { t, text, money, number, tajikTime, locale },
}: {
  load: Load;
  candidates: DeliveryApi["LoadCandidate"][];
  remind: boolean;
  supplierId: string;
  i18n: I18n;
}) {
  const ids = (
    <>
      <input type="hidden" name="supplierId" value={supplierId} />
      <input type="hidden" name="loadId" value={load.id} />
    </>
  );
  return (
    <>
      <p className="text-sm text-stone-600">
        {text(load.size.name)} · {t("delivery.kg", { kg: number(load.weightKg) })} · {load.pickupArea} → {load.dropoffArea} · {t("delivery.readyAt")}: {tajikTime(load.readyAt)} · {money(load.price)}
      </p>

      {load.status === "open" && (
        <>
          {remind && <Alert tone="warning">{t("delivery.remind")}</Alert>}
          {candidates.length === 0 ? (
            <p className="text-sm">{t("delivery.nobodyYet")}</p>
          ) : (
            <Candidates
              candidates={candidates}
              texts={Object.fromEntries(
                candidates.map((c) => [c.requestId, { arriveAt: tajikTime(c.arriveAt), vehicle: `${text(c.size.name)}, ${t("delivery.upTo", { kg: number(c.capacityKg) })}` }]),
              )}
              loadId={load.id}
              supplierId={supplierId}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ActionForm action={cancelDriverRequest} successMessage={false}>
              {ids}
              <SubmitButton size="sm" variant="ghost">
                {t("delivery.stop")}
              </SubmitButton>
            </ActionForm>
            <LiveRefresh
              stamp={JSON.stringify(candidates)}
              check={checkCandidates.bind(null, supplierId, load.id)}
              locale={locale}
              labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
            />
          </div>
        </>
      )}

      {load.driver && (
        <div className="text-sm">
          <p className="font-medium">
            {load.driver.name} ·{" "}
            <a href={`tel:${load.driver.phone}`} className="text-brand-700 underline">
              {load.driver.phone}
            </a>
          </p>
          <p className="text-stone-600">
            {text(load.driver.vehicle)} · {load.driver.plate}
          </p>
          {load.status === "assigned" && load.arriveAt && (
            <p>
              {t("delivery.arriveAt")}: {tajikTime(load.arriveAt)}
            </p>
          )}
        </div>
      )}

      {load.status === "assigned" && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <ActionForm action={dropDriver} successMessage={false}>
              {ids}
              <SubmitButton size="sm" variant="secondary">
                {t("delivery.drop")}
              </SubmitButton>
            </ActionForm>
            <ActionForm action={cancelDriverRequest} successMessage={false}>
              {ids}
              <SubmitButton size="sm" variant="ghost">
                {t("delivery.stop")}
              </SubmitButton>
            </ActionForm>
          </div>
          <p className="text-xs text-stone-500">{t("delivery.dropHint")}</p>
        </div>
      )}

      {load.yourRating && <p className="text-sm">{t("delivery.yourRating", { stars: load.yourRating.stars })}</p>}
      {load.canRate && (
        <ActionForm action={rateDriver} className="flex flex-wrap items-end gap-3" successMessage={false} keepInput>
          {ids}
          <Field label={t("delivery.rateDriver")}>
            <select name="stars" defaultValue="5" className={inputClass}>
              {[5, 4, 3, 2, 1].map((stars) => (
                <option key={stars} value={stars}>
                  {"★".repeat(stars)}
                </option>
              ))}
            </select>
          </Field>
          <div className="min-w-48 flex-1">
            <Field label={t("delivery.comment")}>
              <input name="comment" maxLength={1000} className={inputClass} />
            </Field>
          </div>
          <SubmitButton size="sm">{t("delivery.sendRating")}</SubmitButton>
        </ActionForm>
      )}
    </>
  );
}
