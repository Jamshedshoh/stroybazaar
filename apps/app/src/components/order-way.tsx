import type { Api, DeliveryApi } from "@stroybazaar/api-client";
import { Alert, Badge, Card, Field, inputClass, LiveRefresh, SubmitButton } from "@stroybazaar/ui";
import { askDrivers, changeWay, checkArrangement, dropDriver, stopAsking } from "@/lib/actions";
import { deliveryApi, getDeliveryWays, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";
import { Candidates } from "./candidates";
import { DELIVERY_TONES, DriverDetails } from "./delivery-status";
import { DriverRatingForm } from "./order-actions";

type Order = Api["Order"];
type Arrangement = DeliveryApi["Arrangement"];
type I18n = Awaited<ReturnType<typeof getI18n>>;

async function loadArrangement(orderId: string) {
  try {
    return await unwrap((await deliveryApi()).GET("/buyer/orders/{orderId}/arrangement", { params: { path: { orderId } } }));
  } catch (error) {
    // The order page works without it.
    console.error(error);
    return null;
  }
}

const isRunning = (load: Arrangement["load"]) => load !== null && load.status !== "cancelled" && load.status !== "expired";

/** How the order gets to the buyer: who brings it, choosing a driver, or the pickup; and changing it while that is possible. */
export async function OrderWay({ order }: { order: Order }) {
  const i18n = await getI18n();
  const { t, tajikTime } = i18n;
  const early = order.status === "placed" || order.status === "confirmed";
  const arrangement = order.way === "buyer_driver" && order.status !== "placed" ? await loadArrangement(order.id) : null;
  const driverChosen = isRunning(arrangement?.load ?? null) && arrangement?.load?.status !== "open";
  const others = early && !driverChosen ? await otherWays(order) : [];

  return (
    <Card className="space-y-3 p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t(`checkout.way.${order.way}`)}</h2>
        {arrangement?.load && isRunning(arrangement.load) && <Badge tone={DELIVERY_TONES[arrangement.load.status]}>{t(`delivery.status.${arrangement.load.status}`)}</Badge>}
        {order.pickup?.readyAt && order.status === "confirmed" && <Badge tone="success">{t("way.ready")}</Badge>}
      </div>

      {order.ownDriver && (
        <div>
          <p className="text-stone-500">{t("way.ownDriver")}</p>
          <DriverDetails name={order.ownDriver.name} phone={order.ownDriver.phone} vehicle={order.ownDriver.vehicle} plate={order.ownDriver.plate} />
        </div>
      )}
      {order.pickup && (
        <>
          {order.pickup.note && <p>{order.pickup.note}</p>}
          {order.status === "confirmed" && <p>{order.pickup.readyAt ? t("way.readySince", { time: tajikTime(order.pickup.readyAt) }) : t("way.waitReady")}</p>}
        </>
      )}
      {order.way === "buyer_driver" &&
        (order.status === "placed" ? (
          <p className="text-stone-600">{t("way.waitAccept")}</p>
        ) : arrangement ? (
          <ChooseDriver order={order} arrangement={arrangement} i18n={i18n} />
        ) : (
          <Alert tone="warning">{t("delivery.unavailable")}</Alert>
        ))}

      {others.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium text-brand-700">{t("way.change")}</summary>
          <ActionForm key={order.way} action={changeWay} className="mt-3 space-y-3">
            <input type="hidden" name="orderId" value={order.id} />
            {others.map((way, i) => (
              <label key={way} className="flex items-center gap-2">
                <input type="radio" name="way" value={way} defaultChecked={i === 0} className="accent-brand-600" />
                {t(`checkout.way.${way}`)}
              </label>
            ))}
            {order.way === "pickup" && (
              <Field label={t("orders.address")}>
                <input name="deliveryAddress" required maxLength={500} placeholder={t("cart.addressPlaceholder")} className={inputClass} />
              </Field>
            )}
            <SubmitButton size="sm" variant="secondary">
              {t("way.changeSave")}
            </SubmitButton>
          </ActionForm>
        </details>
      )}
    </Card>
  );
}

/** What the order can still be changed to: anything offered until it is accepted, then only what the buyer arranges. */
async function otherWays(order: Order) {
  if (order.status === "confirmed" && order.way === "supplier") return [];
  const [offered] = (await getDeliveryWays([order.supplierId], order.city)) ?? [];
  return (offered?.ways ?? []).filter((way) => way !== order.way && (order.status === "placed" || way !== "supplier"));
}

function ChooseDriver({ order, arrangement, i18n }: { order: Order; arrangement: Arrangement; i18n: I18n }) {
  const { t, text, money, number, tajikTime, locale } = i18n;
  const { handover, offers, load, candidates } = arrangement;
  const ids = (
    <>
      <input type="hidden" name="orderId" value={order.id} />
      <input type="hidden" name="loadId" value={load?.id ?? ""} />
    </>
  );
  const refresh = order.status !== "delivered" && order.status !== "confirmed_receipt" && (
    <LiveRefresh
      stamp={JSON.stringify(arrangement)}
      check={checkArrangement.bind(null, order.id)}
      locale={locale}
      labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
    />
  );

  if (!load || !isRunning(load)) {
    if (order.status !== "confirmed") return null;
    if (!handover) {
      return (
        <>
          <p>{t("way.waitDetails")}</p>
          {refresh}
        </>
      );
    }
    const first = offers.find((offer) => offer.fits);
    return (
      <>
        {load?.status === "expired" && <Alert tone="warning">{t("delivery.expired")}</Alert>}
        <p className="text-stone-600">
          {t("delivery.weight")}: {t("delivery.kg", { kg: number(handover.weightKg) })} · {t("delivery.readyAt")}: {tajikTime(handover.readyAt)}
          <br />
          {t("delivery.pickup")}: {handover.pickupAddress}
        </p>
        <ActionForm action={askDrivers} className="space-y-3">
          {ids}
          <Field label={t("way.chooseVehicle")} hint={t("way.youPay")}>
            <select name="sizeId" required defaultValue={first?.size.id} className={inputClass}>
              {offers.map(({ size, price, fits }) => (
                <option key={size.id} value={size.id} disabled={!fits}>
                  {text(size.name)}: {fits ? money(price) : t("way.tooSmall")}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("delivery.dropoffArea")} hint={t("delivery.areaHint")}>
            <input name="dropoffArea" required maxLength={100} className={inputClass} />
          </Field>
          <SubmitButton className="w-full">{t("way.askDrivers")}</SubmitButton>
        </ActionForm>
      </>
    );
  }

  return (
    <>
      <p className="text-stone-600">
        {text(load.size.name)} · {money(load.price)}. {load.status !== "delivered" && t("way.youPay")}
      </p>
      {load.status === "open" && (
        <>
          {arrangement.remindToChoose && <Alert tone="warning">{t("way.remind")}</Alert>}
          {candidates.length === 0 ? (
            <p>{t("delivery.nobodyYet")}</p>
          ) : (
            <Candidates
              candidates={candidates}
              texts={Object.fromEntries(
                candidates.map((c) => [c.requestId, { arriveAt: tajikTime(c.arriveAt), vehicle: `${text(c.size.name)}, ${t("delivery.upTo", { kg: number(c.capacityKg) })}` }]),
              )}
              orderId={order.id}
              loadId={load.id}
            />
          )}
        </>
      )}
      {load.driver && <DriverDetails {...load.driver} vehicle={text(load.driver.vehicle)} />}
      {load.status === "assigned" && (
        <>
          {load.arriveAt && (
            <p>
              {t("delivery.arriveAt")}: {tajikTime(load.arriveAt)}
            </p>
          )}
          <ActionForm action={dropDriver}>
            {ids}
            <SubmitButton size="sm" variant="secondary">
              {t("delivery.drop")}
            </SubmitButton>
          </ActionForm>
          <p className="text-xs text-stone-500">{t("delivery.dropHint")}</p>
        </>
      )}
      {(load.status === "open" || load.status === "assigned") && (
        <ActionForm action={stopAsking}>
          {ids}
          <SubmitButton size="sm" variant="ghost">
            {t("delivery.stop")}
          </SubmitButton>
        </ActionForm>
      )}
      {refresh}
      {load.yourRating && <p>{t("delivery.yourRating", { stars: load.yourRating.stars })}</p>}
      {load.canRate && <DriverRatingForm orderId={order.id} />}
    </>
  );
}
