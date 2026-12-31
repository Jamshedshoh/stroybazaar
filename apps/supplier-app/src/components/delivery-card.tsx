import type { DeliveryApi, SupplierApi } from "@stroybazaar/api-client";
import { tajikInput } from "@stroybazaar/shared";
import { Alert, Badge, Field, inputClass, LiveRefresh, SubmitButton } from "@stroybazaar/ui";
import { cancelDriverRequest, checkDelivery, dropDriver, markReady, rateDriver, requestDriver, sendHandover, sendOwnDriver, takeOver } from "@/lib/actions";
import Link from "next/link";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";
import { Candidates } from "./candidates";

type I18n = Awaited<ReturnType<typeof getI18n>>;
type Delivery = DeliveryApi["OrderDeliveryItem"];
type Order = SupplierApi["Order"];
type OwnDrivers = DeliveryApi["SavedOwnDriver"][];

const TONES = { open: "info", assigned: "info", picked_up: "warning", delivered: "success", cancelled: "neutral", expired: "neutral" } as const;

/** How an order gets to its buyer: who brings it, a StroyBazaar driver's progress, or the pickup. The order works without it: `delivery` is left out when delivery-api can't say. */
export async function DeliveryCard({ order, delivery, ownDrivers, supplierId }: { order: Order; delivery: Delivery | undefined; ownDrivers: OwnDrivers; supplierId: string }) {
  const i18n = await getI18n();
  const { t } = i18n;
  if (!delivery) return <Alert tone="warning">{t("delivery.unavailable")}</Alert>;
  const { load } = delivery;
  const running = load && load.status !== "cancelled" && load.status !== "expired" ? load : null;
  const props = { order, delivery, supplierId, i18n };

  return (
    <section className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{t("delivery.title")}</h3>
        {running && <Badge tone={TONES[running.status]}>{t(`delivery.status.${running.status}`)}</Badge>}
      </div>
      {order.way === "pickup" && <Pickup {...props} />}
      {order.way === "buyer_driver" && <BuyersDriver {...props} />}
      {running && <LoadProgress load={running} delivery={delivery} supplierId={supplierId} i18n={i18n} />}
      {order.way === "supplier" && !running && (
        <>
          <OwnDriver {...props} ownDrivers={ownDrivers} />
          {load?.status === "expired" && <Alert tone="warning">{t("delivery.expired")}</Alert>}
          {order.status === "confirmed" && delivery.enabled && <RequestForm {...props} />}
        </>
      )}
      {order.canTakeOver && <TakeOver {...props} />}
    </section>
  );
}

type Part = { order: Order; delivery: Delivery; supplierId: string; i18n: I18n };

const Ids = ({ order, supplierId }: { order: Order; supplierId: string }) => (
  <>
    <input type="hidden" name="orderId" value={order.id} />
    <input type="hidden" name="supplierId" value={supplierId} />
  </>
);

function OwnDriver({ order, supplierId, ownDrivers, i18n: { t } }: Part & { ownDrivers: OwnDrivers }) {
  const sent = order.ownDriver;
  // The order keeps a copy; its driver in the list is the one with the same details.
  const current = ownDrivers.find((d) => sent && d.name === sent.name && d.phone === sent.phone && d.vehicle === sent.vehicle && d.plate === sent.plate)?.id ?? "";
  return (
    <div className="space-y-2">
      {sent && (
        <p className="text-sm">
          {t("ownDrivers.sent")}: <span className="font-medium">{sent.name}</span> · {sent.phone} · {sent.vehicle} · {sent.plate}
        </p>
      )}
      {ownDrivers.length > 0 && (
        <ActionForm key={current} action={sendOwnDriver} className="flex flex-wrap items-end gap-3" successMessage={false} keepInput>
          <Ids order={order} supplierId={supplierId} />
          <Field label={t("ownDrivers.send")}>
            <select name="ownDriverId" defaultValue={current} className={inputClass}>
              <option value="">{t("ownDrivers.nobody")}</option>
              {ownDrivers.map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.name}, {driver.vehicle}
                </option>
              ))}
            </select>
          </Field>
          <SubmitButton size="sm" variant="secondary">
            {t("ownDrivers.save")}
          </SubmitButton>
        </ActionForm>
      )}
      <Link href="/delivery" className="inline-block text-sm text-brand-700 underline">
        {t("ownDrivers.add")}
      </Link>
    </div>
  );
}

function Pickup({ order, supplierId, i18n: { t, tajikTime } }: Part) {
  if (order.pickup?.readyAt) return <p className="text-sm">{t("way.readySince", { time: tajikTime(order.pickup.readyAt) })}</p>;
  if (order.status !== "confirmed") return null;
  return (
    <ActionForm action={markReady} className="space-y-1" successMessage={false}>
      <Ids order={order} supplierId={supplierId} />
      <SubmitButton size="sm">{t("pickup.ready")}</SubmitButton>
      <p className="text-xs text-stone-500">{t("pickup.readyHint")}</p>
    </ActionForm>
  );
}

function BuyersDriver({ order, delivery, supplierId, i18n }: Part) {
  const { t, number, tajikTime } = i18n;
  const { handover, load } = delivery;
  if (load && load.status !== "cancelled" && load.status !== "expired") return load.driver && load.status !== "delivered" ? <p className="text-sm">{t("handover.driver")}</p> : null;
  if (order.status !== "confirmed") return null;
  const form = <HandoverForm order={order} delivery={delivery} supplierId={supplierId} i18n={i18n} />;
  if (!handover) {
    return (
      <>
        <Alert tone="warning">{t("handover.hint")}</Alert>
        {form}
      </>
    );
  }
  return (
    <>
      <p className="text-sm text-stone-600">
        {t("handover.sent")} {t("delivery.kg", { kg: number(handover.weightKg) })} · {handover.pickupAddress} · {t("delivery.readyAt")}: {tajikTime(handover.readyAt)}
      </p>
      <details>
        <summary className="cursor-pointer text-sm font-medium">{t("handover.change")}</summary>
        <div className="mt-3">{form}</div>
      </details>
    </>
  );
}

function HandoverForm({ order, delivery: { handover, lastPickup }, supplierId, i18n: { t } }: Part) {
  return (
    <ActionForm key={JSON.stringify(handover)} action={sendHandover} className="space-y-4" successMessage={false} keepInput>
      <Ids order={order} supplierId={supplierId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("delivery.weightKg")}>
          <input name="weightKg" type="number" inputMode="numeric" min={1} max={100000} required defaultValue={handover?.weightKg} className={inputClass} />
        </Field>
        <Field label={t("delivery.readyField")}>
          <input name="readyAt" type="datetime-local" required defaultValue={tajikInput(handover ? new Date(handover.readyAt) : new Date())} className={inputClass} />
        </Field>
        <Field label={t("delivery.pickupAddress")}>
          <input name="pickupAddress" required maxLength={300} defaultValue={handover?.pickupAddress ?? lastPickup?.address} className={inputClass} />
        </Field>
        <Field label={t("delivery.pickupArea")} hint={t("delivery.areaHint")}>
          <input name="pickupArea" required maxLength={100} defaultValue={handover?.pickupArea ?? lastPickup?.area} className={inputClass} />
        </Field>
      </div>
      <Field label={t("delivery.noteField")}>
        <textarea name="note" rows={2} maxLength={500} defaultValue={handover?.note ?? ""} className={inputClass} />
      </Field>
      {order.paymentMethod === "cod" && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="goodsPaymentAgreed" required defaultChecked={handover !== null} className="mt-1" />
          {t("delivery.codAgreed")}
        </label>
      )}
      <SubmitButton size="sm">{t("handover.save")}</SubmitButton>
    </ActionForm>
  );
}

function TakeOver({ order, supplierId, i18n: { t } }: Part) {
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium">{t("takeOver.open")}</summary>
      <ActionForm action={takeOver} className="mt-3 space-y-3" successMessage={false} keepInput>
        <Ids order={order} supplierId={supplierId} />
        <p className="text-sm text-stone-600">{t("takeOver.hint")}</p>
        {!order.deliveryAddress && (
          <Field label={t("field.address")}>
            <input name="deliveryAddress" required maxLength={500} className={inputClass} />
          </Field>
        )}
        <SubmitButton size="sm" variant="secondary">
          {t("takeOver.open")}
        </SubmitButton>
      </ActionForm>
    </details>
  );
}

function RequestForm({ order, supplierId, delivery, i18n: { t, text, money, number } }: { order: Order; supplierId: string; delivery: Delivery; i18n: I18n }) {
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
  delivery,
  supplierId,
  i18n: { t, text, money, number, tajikTime, locale },
}: {
  load: NonNullable<Delivery["load"]>;
  delivery: Delivery;
  supplierId: string;
  i18n: I18n;
}) {
  const { candidates } = delivery;
  // The buyer's own load is theirs to manage; the supplier only sees who comes.
  const mine = load.arrangedBy === "supplier";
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

      {load.status === "open" && !mine && <p className="text-sm">{t("handover.sent")}</p>}
      {load.status === "open" && mine && (
        <>
          {delivery.remindToChoose && <Alert tone="warning">{t("delivery.remind")}</Alert>}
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
          <ActionForm action={cancelDriverRequest} successMessage={false}>
            {ids}
            <SubmitButton size="sm" variant="ghost">
              {t("delivery.stop")}
            </SubmitButton>
          </ActionForm>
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

      {load.status === "assigned" && mine && (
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

      {(load.status === "open" || load.status === "assigned" || load.status === "picked_up") && (
        <LiveRefresh
          stamp={JSON.stringify(delivery)}
          check={checkDelivery.bind(null, supplierId, load.orderId)}
          locale={locale}
          labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
        />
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
